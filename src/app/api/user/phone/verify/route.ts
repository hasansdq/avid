import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  createUserSession,
  verifyPhone,
  withUserCookie,
  type SessionUser,
} from "@/lib/user-auth";
import { requestSecure } from "@/lib/http";
import { clientIpOf } from "@/lib/rate-limit";
import {
  otpRawGate,
  otpVerifyGate,
  otpGateResponse,
} from "@/lib/otp-gate";

/**
 * POST /api/user/phone/verify — مرحله‌ی تایید شماره موبایل فرم یکپارچه‌ی
 * «ورود/ثبت‌نام» (و فرم ۵-مرحله‌ای پیش‌ثبت‌نام دوره‌ها).
 *
 * body: { phone, code }
 *
 * با تایید موفق (کد مصرف می‌شود):
 *  • شماره از قبل ثبت شده → ورود مستقیم: نشست ست و کاربر برگردانده می‌شود
 *    { ok, isNew: false, user }
 *  • شماره ثبت نشده → توکن «ثبت‌نام نیمه‌کاره» صادر می‌شود تا مرحله‌ی
 *    ثبت‌نام (نام، نام خانوادگی، کد ملی اختیاری) بدون کد دوباره تکمیل شود
 *    { ok, isNew: true, pendingToken }
 *
 * محدودیت تلاش تایید (یکپارچه — otp-gate.ts): هر تلاش واقعی (کدِ فعال
 * موجود) به‌صورت اتمیک در شمارنده‌ی شماره (۲۰ در ۱۵ دقیقه) و IP (۳۰۰ در
 * ۱۵ دقیقه) ثبت می‌شود؛ درخواست‌های بدون کد فعال سهمیه مصرف نمی‌کنند و
 * محدودکننده‌ی خام هر IP (۶۰۰/ساعت) همه‌ی درخواست‌ها را می‌شمارد.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const phone =
      typeof body?.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";
    const code =
      typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
    const firstName =
      typeof body?.firstName === "string" ? body.firstName.trim() : "";
    const lastName =
      typeof body?.lastName === "string" ? body.lastName.trim() : "";
    const nationalIdRaw =
      typeof body?.nationalId === "string" ? body.nationalId.trim() : "";
    const nationalId = nationalIdRaw === "" ? undefined : nationalIdRaw;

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
    const gate = await otpVerifyGate(phone, "user_auth", ip);
    if (gate) return otpGateResponse(gate);

    const result = await verifyPhone(phone, code, {
      // مشخصات فقط وقتی ارسال شده‌اند به ساخت حساب مستقیم می‌انجامند
      ...(firstName || lastName
        ? { firstName, lastName, ...(nationalId ? { nationalId } : {}) }
        : {}),
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, errorKind: "otp" },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    // — شماره ثبت‌نشده و بدون مشخصات → توکن نیمه‌کاره؛ نشست هنوز نه —
    if ("pendingToken" in result) {
      return NextResponse.json(
        {
          ok: true,
          isNew: true,
          pendingToken: result.pendingToken,
          phone,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // — کاربر مسدود نمی‌تواند وارد شود (کد در verifyPhone مصرف شده است) —
    const fresh = await db.user.findUnique({
      where: { id: result.user.id },
      select: { status: true },
    });
    if (fresh?.status === "blocked") {
      return NextResponse.json(
        {
          error:
            "حساب شما توسط مدیر مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.",
          errorKind: "blocked",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const user: SessionUser = result.user;
    const session = await createUserSession(user.id);
    return withUserCookie(
      NextResponse.json(
        { ok: true, isNew: result.isNew, user },
        { headers: { "Cache-Control": "no-store" } }
      ),
      session.token,
      session.maxAge,
      requestSecure(req)
    );
  } catch (error) {
    console.error("phone verify error:", error);
    return NextResponse.json(
      {
        error: "خطا در تایید کد. لطفاً دوباره تلاش کنید.",
        errorKind: "server",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
