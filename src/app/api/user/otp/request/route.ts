import { NextRequest, NextResponse } from "next/server";
import { issueOtp, deleteActiveOtp } from "@/lib/user-auth";
import { sendOtpSms } from "@/lib/sms";
import {
  otpSendFlow,
  otpSendCommit,
  otpGateResponse,
  smsOutcomeOf,
} from "@/lib/otp-gate";

/**
 * POST /api/user/otp/request — مرحله‌ی اول فرم پیش‌ثبت‌نام:
 * نام، نام خانوادگی و شماره موبایل → ارسال کد تایید پیامکی (۶ رقم).
 *
 * body: { firstName, lastName, phone }
 *
 * محدودیت‌ها یکپارچه با همه‌ی مسیرهای OTP است (otp-gate.ts):
 *  • محدودکننده‌ی خام هر IP (۶۰۰/ساعت پیش‌فرض) — همه‌ی درخواست‌ها حتی
 *    ردشده را می‌شمارد اما سهمیه‌ی پیامک را مصرف نمی‌کند؛
 *  • سهمیه‌ی ارسال هر شماره (۱۰/ساعت) و هر IP (۲۰۰/ساعت) — فقط با تحویل
 *    واقعی پیامک مصرف می‌شود؛ درخواست زودهنگام/تکراری/ردشده و شکست تحویل
 *    سهمیه نمی‌سوزانند؛
 *  • فاصله‌ی ارسال مجدد (۶۰ ثانیه) با قفل اتمیک — دو درخواست همزمان فقط
 *    یک پیامک؛ زمان انتظار (resendInSec/retryAfterSec) از سرور برمی‌گردد.
 *
 * اگر سرویس پیامکی متصل نباشد (حالت نمایشی)، کد در پاسخ برگردانده
 * می‌شود تا جریان قابل تست باشد: { demo: true, devCode: "123456" }.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const firstName =
      typeof body?.firstName === "string" ? body.firstName.trim() : "";
    const lastName =
      typeof body?.lastName === "string" ? body.lastName.trim() : "";
    const phone =
      typeof body?.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";

    if (firstName.length < 2 || firstName.length > 40) {
      return NextResponse.json(
        { error: "نام معتبر وارد کنید (۲ تا ۴۰ نویسه).", errorKind: "validation" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (lastName.length < 2 || lastName.length > 40) {
      return NextResponse.json(
        {
          error: "نام خانوادگی معتبر وارد کنید (۲ تا ۴۰ نویسه).",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (!/^09\d{9}$/.test(phone)) {
      return NextResponse.json(
        {
          error: "شماره موبایل معتبر نیست (مثال: 09123456789).",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — دروازه‌ی یکپارچه‌ی ارسال: خام + سهمیه + قفل فاصله‌ی ارسال مجدد —
    const flow = await otpSendFlow(req, phone);
    if (!flow.ok) return otpGateResponse(flow.rejection);

    const { code } = await issueOtp(phone, "user_auth");
    const sms = await sendOtpSms(phone, code);

    const outcome = smsOutcomeOf(sms);
    if (outcome === "failed") {
      // کد صادرشده بی‌استفاده است — حذف و رفع قفل برای تلاش مجدد فوری
      await deleteActiveOtp(phone);
    }
    await otpSendCommit(phone, flow.ip, outcome);

    if (outcome === "failed") {
      const reason =
        sms.provider === "none"
          ? "سرویس پیامک سایت تنظیم نشده است؛ لطفاً با پشتیبانی تماس بگیرید."
          : sms.error || "تحویل پیامک به مخابرات ناموفق بود.";
      return NextResponse.json(
        {
          error: `ارسال کد پیامکی ناموفق بود — ${reason}`,
          errorKind: "sms-failed",
          smsFailed: true,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json({
      ok: true,
      demo: outcome === "demo",
      ...(outcome === "demo" ? { devCode: code } : {}),
      resendInSec: flow.resendInSec,
      expiresInSec: flow.expiresInSec,
    });
  } catch (error) {
    console.error("otp request error:", error);
    return NextResponse.json(
      {
        error: "خطا در ارسال کد تایید. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
