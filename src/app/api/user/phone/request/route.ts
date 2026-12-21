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
 * POST /api/user/phone/request — مرحله‌ی اول فرم یکپارچه‌ی «ورود/ثبت‌نام»:
 * فقط شماره موبایل → ارسال کد تایید پیامکی (۶ رقم).
 *
 * body: { phone }
 *
 * برخلاف مسیرهای قدیمی، شماره‌ی ثبت‌نشده هم کد می‌گیرد (مسیر ثبت‌نام در
 * مرحله‌ی تایید کد تفکیک می‌شود). پاسخ شامل `exists` است تا فرم بتواند
 * راهنمای مناسب («ورود» یا «ثبت‌نام») را پیش از واردکردن کد نشان دهد.
 * کاربر مسدود کد دریافت نمی‌کند (۴۰۳).
 *
 * محدودیت‌ها (یکپارچه در همه‌ی مسیرهای OTP — otp-gate.ts):
 *  • محدودکننده‌ی خام هر IP (پیش‌فرض ۶۰۰/ساعت) — همه‌ی درخواست‌ها را
 *    می‌شمارد، حتی ردشده‌ها؛ سهمیه‌ی پیامک را مصرف نمی‌کند؛
 *  • سهمیه‌ی ارسال هر شماره (۱۰/ساعت) و هر IP (۲۰۰/ساعت) — فقط با تحویل
 *    واقعی پیامک مصرف می‌شود؛ درخواست‌های زودهنگام/تکراری/ردشده و شکست
 *    تحویل سهمیه نمی‌سوزانند؛
 *  • فاصله‌ی ارسال مجدد (۶۰ ثانیه) به‌صورت قفل اتمیک — دو درخواست همزمان
 *    فقط یک پیامک می‌شود و زمان انتظار از سرور در پاسخ برمی‌گردد.
 *
 * خطاها با errorKind تفکیک می‌شوند: rate-limited | too-early | raw-limited |
 * storage | sms-failed | server — فرم‌ها بر اساس همان پیام فارسی و شمارش
 * معکوس نمایش می‌دهند.
 *
 * اگر سرویس پیامکی متصل نباشد (حالت نمایشی)، کد در پاسخ برگردانده
 * می‌شود تا جریان قابل تست باشد: { demo: true, devCode: "123456" }.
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

    // حساب مسدود نمی‌تواند کد بگیرد (نه ورود، نه ثبت‌نام مجدد همان شماره)
    const user = await db.user.findUnique({ where: { phone } });
    if (user?.status === "blocked") {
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

    const { code } = await issueOtp(phone, "user_auth");
    const sms = await sendOtpSms(phone, code);

    const outcome = smsOutcomeOf(sms);
    if (outcome === "failed") {
      // کد صادرشده بی‌استفاده است — حذف می‌شود و قفل رفع می‌شود تا
      // کاربر بدون انتظارِ فاصله‌ی ارسال مجدد بتواند دوباره تلاش کند.
      await deleteActiveOtp(phone);
    }
    await otpSendCommit(phone, flow.ip, outcome);

    if (outcome === "failed") {
      // سرویس واقعی تحویل نداد — خطای سرویس پیامک (سهمیه و قفل مصرف نشده)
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

    // delivered یا demo — پاسخ موفق با زمان انتظار ارسال مجدد از سرور
    return NextResponse.json({
      ok: true,
      exists: !!user,
      demo: outcome === "demo",
      ...(outcome === "demo" ? { devCode: code } : {}),
      resendInSec: flow.resendInSec,
      expiresInSec: flow.expiresInSec,
    });
  } catch (error) {
    console.error("phone otp request error:", error);
    return NextResponse.json(
      {
        error: "خطا در ارسال کد تایید. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
