import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  verifyPassword,
  createSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { verifyOtpOnly } from "@/lib/user-auth";
import {
  clientIpOf,
  checkRate,
  hitRate,
  rateLimitedResponse,
  rateStorageError,
  RATE_LIMITS,
} from "@/lib/rate-limit";
import {
  otpRawGate,
  otpVerifyGate,
  otpGateResponse,
} from "@/lib/otp-gate";

/**
 * POST /api/auth/login/verify — مرحله‌ی دوم ورود مدیر: تایید کد پیامکی.
 *
 * پیش‌نیاز: اعتبارنامه (نام کاربری + رمز) باید همین مرحله‌ی اول تایید
 * شده باشد؛ برای جلوگیری از دورزدن مرحله‌ی اول، رمز عبور نیز همراه کد
 * دریافت می‌شود و دوباره صحت‌سنجی می‌گردد. پس از تایید کد (مصرفِ اتمیک)،
 * نشست ساخته و کوکی ست می‌شود.
 *
 * شکست رمز/کد در همان شمارنده‌های پایدارِ «ورود مدیر» (به‌ازای حساب و
 * IP — ثابت و غیرقابل تنظیم) ثبت می‌شود تا brute-force روی هر دو مرحله
 * با هم محدود بماند. تلاش‌های تایید کد علاوه بر آن از دروازه‌ی یکپارچه‌ی
 * OTP (شماره ۲۰ / IP ۳۰۰ در ۱۵ دقیقه + محدودکننده‌ی خام) می‌گذرند.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const username =
      typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";

    if (!username || !password || !code) {
      return NextResponse.json(
        {
          error: "نام کاربری، رمز عبور و کد تایید را وارد کنید.",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — محدودیت پایدارِ شکست‌های ورود مدیر (همان کلیدهای مرحله‌ی اول) —
    const ip = clientIpOf(req);
    const keyUser = `admin-login:u:${username.toLowerCase()}`;
    const keyIp = `admin-login:ip:${ip}`;
    const uLim = await checkRate(keyUser, RATE_LIMITS.adminLoginUser);
    const ipLim = await checkRate(keyIp, RATE_LIMITS.adminLoginIp);
    if (uLim.storageError || ipLim.storageError) {
      // محدودکننده نتوانست شمارش را ذخیره/بخواند — بی‌صدا رها نمی‌شود
      return rateStorageError();
    }
    if (uLim.exceeded || ipLim.exceeded) {
      const r = uLim.exceeded ? uLim : ipLim;
      return rateLimitedResponse(
        `تلاش‌های ناموفق ورود زیاد بوده است؛ حدود ${r.retryAfterSec} ثانیه دیگر دوباره تلاش کنید.`,
        { retryAfterSec: r.retryAfterSec, errorKind: "rate-limited" }
      );
    }

    // — دروازه‌ی خام تایید (پیش از هر کار؛ همه‌ی درخواست‌ها را می‌شمارد) —
    const raw = await otpRawGate("verify", ip);
    if (raw) return otpGateResponse(raw);

    const admin = await db.adminUser.findUnique({ where: { username } });
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      // شکست اعتبارنامه — شمارنده‌های پایدارِ ورود مدیر؛ خطای ذخیره‌سازی
      // بی‌صدا نادیده گرفته نمی‌شود (پاسخ موقت ۵۰۳ قابل‌تلاش‌مجدد).
      const uHit = await hitRate(keyUser, RATE_LIMITS.adminLoginUser);
      const iHit = await hitRate(keyIp, RATE_LIMITS.adminLoginIp);
      if (uHit.storageError || iHit.storageError) {
        return rateStorageError();
      }
      return NextResponse.json(
        {
          error: "اعتبارنامه معتبر نیست؛ دوباره از مرحله‌ی اول وارد شوید.",
          errorKind: "credentials",
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (!admin.twoFactorEnabled || !admin.phone.trim()) {
      return NextResponse.json(
        {
          error:
            "تایید دومرحله‌ای برای این حساب فعال نیست؛ از مرحله‌ی اول (نام کاربری و رمز) وارد شوید.",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — دروازه‌ی یکپارچه‌ی تلاش تایید: سهمیه‌ی شماره + IP (اتمیک) —
    const gate = await otpVerifyGate(admin.phone, "admin_2fa", ip);
    if (gate) return otpGateResponse(gate);

    // کد دومرحله‌ای مدیر — هدف‌مند (admin_2fa)؛ مصرف اتمیک داخل تابع
    const verified = await verifyOtpOnly(admin.phone, code, "admin_2fa");
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error, errorKind: "otp" },
        { status: verified.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    // کد درست (مصرف‌شده) — نشست ساخته می‌شود
    const { token, maxAge } = await createSession(admin.id);

    const res = NextResponse.json({ ok: true, username: admin.username });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(req, maxAge));
    return res;
  } catch (error) {
    console.error("login verify error:", error);
    return NextResponse.json(
      {
        error: "خطای داخلی سرور. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
