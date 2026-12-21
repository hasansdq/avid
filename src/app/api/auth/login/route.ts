import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  verifyPassword,
  createSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { issueOtp, deleteActiveOtp } from "@/lib/user-auth";
import { sendOtpSms } from "@/lib/sms";
import {
  clientIpOf,
  checkRate,
  hitRate,
  rateLimitedResponse,
  rateStorageError,
  RATE_LIMITS,
} from "@/lib/rate-limit";
import {
  otpSendFlow,
  otpSendCommit,
  otpGateResponse,
  smsOutcomeOf,
} from "@/lib/otp-gate";

/**
 * POST /api/auth/login — مرحله‌ی اول ورود مدیر: نام کاربری + رمز عبور.
 *
 *  • تایید دومرحله‌ای «غیرفعال» (پیش‌فرض): پس از تایید اعتبارنامه، نشست
 *    ساخته و کوکی ست می‌شود — همان رفتار پیشین.
 *  • تایید دومرحله‌ای «فعال»: اعتبارنامه تایید می‌شود اما نشست ساخته
 *    نمی‌شود؛ کد ۶ رقمی به شماره‌ی موبایل مدیر پیامک می‌شود و پاسخ
 *    { ok: true, twoFactor: true, resendInSec } برمی‌گردد تا فرم به مرحله‌ی
 *    دوم برود. در حالت نمایشی (بدون سرویس پیامکی و خارج از production) کد
 *    در devCode برگردانده می‌شود.
 *
 * امنیت مدیر (دست‌نخورده): شمارنده‌های پایدارِ شکستِ ورود — به‌ازای حساب
 * (۸ در ۱۵ دقیقه) و به‌ازای IP (۲۰ در ۱۵ دقیقه) — فقط «شکست» را می‌شمارند
 * و از پنل مدیر قابل تغییر نیستند. سهمیه‌ی پیامک دومرحله‌ای از همان دروازه‌ی
 * یکپارچه‌ی OTP می‌گذرد (سهمیه‌ی شماره/IP + قفل فاصله‌ی ارسال مجدد) —
 * یعنی محدودکننده‌ی مدیر نه‌تنها تضعیف نشده، لایه‌ی پیامکی نیز سهمیه‌دار است.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const username =
      typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!username || !password) {
      return NextResponse.json(
        { error: "نام کاربری و رمز عبور را وارد کنید.", errorKind: "validation" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — محدودیت پایدارِ شکست‌های ورود مدیر (امنیت — ثابت و غیرقابل تنظیم) —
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

    const admin = await db.adminUser.findUnique({ where: { username } });
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      // شکست اعتبارنامه — در هر دو شمارنده‌ی مدیر ثبت می‌شود؛ خطای ذخیره‌سازی
      // بی‌صدا نادیده گرفته نمی‌شود (پاسخ موقت ۵۰۳ قابل‌تلاش‌مجدد).
      const uHit = await hitRate(keyUser, RATE_LIMITS.adminLoginUser);
      const iHit = await hitRate(keyIp, RATE_LIMITS.adminLoginIp);
      if (uHit.storageError || iHit.storageError) {
        return rateStorageError();
      }
      return NextResponse.json(
        { error: "نام کاربری یا رمز عبور اشتباه است.", errorKind: "credentials" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — تایید دومرحله‌ای غیرفعال → ورود مستقیم با رمز —
    if (!admin.twoFactorEnabled || !admin.phone.trim()) {
      const { token, maxAge } = await createSession(admin.id);
      const res = NextResponse.json({ ok: true, username: admin.username });
      res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(req, maxAge));
      return res;
    }

    // — تایید دومرحله‌ای فعال → صدور کد پیامکی (بدون ساخت نشست) —

    // دروازه‌ی یکپارچه‌ی OTP: محدودکننده‌ی خام + سهمیه + قفل ارسال مجدد
    // (همان سیاست همه‌ی مسیرهای OTP — سهمیه‌ی ارسال فقط با تحویل واقعی
    // پیامک مصرف می‌شود و فاصله‌ی ارسال مجدد به‌صورت قفل اتمیک اعمال می‌شود)
    const flow = await otpSendFlow(req, admin.phone);
    if (!flow.ok) return otpGateResponse(flow.rejection);

    const { code } = await issueOtp(admin.phone, "admin_2fa");
    const sms = await sendOtpSms(admin.phone, code);

    const outcome = smsOutcomeOf(sms);
    if (outcome === "failed") {
      // کد هرگز به دست مدیر نرسیده — حذف و رفع قفل برای تلاش مجدد فوری
      await deleteActiveOtp(admin.phone);
    }
    await otpSendCommit(admin.phone, flow.ip, outcome);

    if (outcome === "demo") {
      return NextResponse.json({
        ok: true,
        twoFactor: true,
        username: admin.username,
        demo: true,
        devCode: code,
        resendInSec: flow.resendInSec,
      });
    }

    if (outcome === "failed") {
      const message =
        sms.provider === "none"
          ? "سرویس پیامکی تنظیم نشده است؛ ابتدا از ماژول «پنل پیامکی» سرویس را پیکربندی کنید یا تایید دومرحله‌ای را غیرفعال کنید."
          : sms.error ?? "ارسال کد پیامکی ناموفق بود؛ لطفاً دوباره تلاش کنید.";
      return NextResponse.json(
        { error: message, errorKind: "sms-failed" },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json({
      ok: true,
      twoFactor: true,
      username: admin.username,
      resendInSec: flow.resendInSec,
    });
  } catch (error) {
    console.error("login error:", error);
    return NextResponse.json(
      {
        error: "خطای داخلی سرور. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
