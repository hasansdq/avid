import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issueOtp, deleteActiveOtp } from "@/lib/user-auth";
import { sendOtpSms } from "@/lib/sms";
import {
  otpSendFlow,
  otpSendCommit,
  otpGateResponse,
  smsOutcomeOf,
} from "@/lib/otp-gate";

/**
 * POST /api/panel/otp/request — درخواست کد ورود به پنل کاربر.
 *
 * body: { phone }
 *
 * برخلاف ثبت‌نام، حساب باید از قبل وجود داشته باشد؛ کاربران مسدود
 * نمی‌توانند کد دریافت کنند. در حالت نمایشی (سرویس پیامکی متصل نیست)
 * کد در پاسخ برگردانده می‌شود: { demo: true, devCode }.
 *
 * محدودیت‌ها یکپارچه با همه‌ی مسیرهای OTP (otp-gate.ts): محدودکننده‌ی خام
 * هر IP، سهمیه‌ی ارسال هر شماره/IP که فقط با تحویل واقعی مصرف می‌شود، و
 * قفل اتمیک فاصله‌ی ارسال مجدد با زمان انتظار از سرور.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const phone =
      typeof body?.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";

    if (!/^09\d{9}$/.test(phone)) {
      return NextResponse.json(
        {
          error: "شماره موبایل معتبر نیست (مثال: 09123456789).",
          errorKind: "validation",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — حساب باید از قبل (از طریق فرم ثبت‌نام دوره) وجود داشته باشد —
    const user = await db.user.findUnique({ where: { phone } });
    if (!user) {
      return NextResponse.json(
        {
          error:
            "حسابی با این شماره یافت نشد. ابتدا از طریق فرم ثبت‌نام دوره، حساب بسازید.",
          errorKind: "not-found",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (user.status === "blocked") {
      return NextResponse.json(
        {
          error:
            "حساب شما توسط مدیر مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.",
          errorKind: "blocked",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — دروازه‌ی یکپارچه‌ی ارسال: خام + سهمیه + قفل فاصله‌ی ارسال مجدد —
    const flow = await otpSendFlow(req, phone);
    if (!flow.ok) return otpGateResponse(flow.rejection);

    const { code } = await issueOtp(phone, "panel_login");
    const sms = await sendOtpSms(phone, code);

    const outcome = smsOutcomeOf(sms);
    if (outcome === "failed") {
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
    console.error("panel otp request error:", error);
    return NextResponse.json(
      {
        error: "خطا در ارسال کد تایید. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
