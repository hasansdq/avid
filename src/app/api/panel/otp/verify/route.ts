import { NextRequest, NextResponse } from "next/server";
import {
  createUserSession,
  verifyOtpLogin,
  withUserCookie,
} from "@/lib/user-auth";
import { requestSecure } from "@/lib/http";
import { clientIpOf } from "@/lib/rate-limit";
import {
  otpRawGate,
  otpVerifyGate,
  otpGateResponse,
} from "@/lib/otp-gate";

/**
 * POST /api/panel/otp/verify — تایید کد و ورود به پنل کاربر.
 *
 * body: { phone, code }
 *
 * حساب باید از قبل وجود داشته باشد (ایجاد حساب فقط از مسیر ثبت‌نام
 * دوره انجام می‌شود). کاربر مسدود پس از مصرف کد، ۴۰۳ می‌گیرد.
 * با موفقیت، نشست در کوکی avid_user ست می‌شود (مثل مسیر ثبت‌نام).
 *
 * محدودیت تلاش تایید (یکپارچه — otp-gate.ts): هر تلاش واقعی به‌صورت
 * اتمیک در شمارنده‌ی شماره (۲۰ در ۱۵ دقیقه) و IP (۳۰۰ در ۱۵ دقیقه)
 * ثبت می‌شود؛ درخواست‌های بدون کد فعال سهمیه مصرف نمی‌کنند.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const phone =
      typeof body?.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";
    const code =
      typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";

    if (!/^09\d{9}$/.test(phone)) {
      return NextResponse.json(
        { error: "شماره موبایل معتبر نیست.", errorKind: "validation" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (code.length !== 6) {
      return NextResponse.json(
        {
          error: "کد تایید ۶ رقمی را کامل وارد کنید.",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — دروازه‌ی یکپارچه‌ی تایید: خام + سهمیه‌ی تلاش (شماره + IP) —
    const ip = clientIpOf(req);
    const raw = await otpRawGate("verify", ip);
    if (raw) return otpGateResponse(raw);
    const gate = await otpVerifyGate(phone, "panel_login", ip);
    if (gate) return otpGateResponse(gate);

    const result = await verifyOtpLogin(phone, code, "panel_login");
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, errorKind: "otp" },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — کاربر مسدود پس از مصرف کد وارد نمی‌شود —
    if (result.user.status === "blocked") {
      return NextResponse.json(
        {
          error:
            "حساب شما توسط مدیر مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.",
          errorKind: "blocked",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const user = result.user;
    const session = await createUserSession(user.id);
    return withUserCookie(
      NextResponse.json(
        {
          ok: true,
          user: {
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
          },
        },
        { headers: { "Cache-Control": "no-store" } }
      ),
      session.token,
      session.maxAge,
      requestSecure(req)
    );
  } catch (error) {
    console.error("panel otp verify error:", error);
    return NextResponse.json(
      {
        error: "خطا در تایید کد. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
