import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import {
  isValidNationalId,
  normalizeNationalId,
  toEnDigits,
} from "@/lib/national-id";
import {
  PARTICIPANT_DUPLICATE_OTHER_MESSAGE,
  PARTICIPANT_DUPLICATE_SELF_MESSAGE,
  participantDuplicateWhere,
} from "@/lib/enrollment-duplicates";
import {
  clientIpOf,
  hitRate,
  rateLimitedResponse,
  rateStorageError,
  RATE_LIMITS,
} from "@/lib/rate-limit";

/**
 * POST /api/enroll/participant-check — پیش‌بررسی «هر شخص در هر دوره فقط
 * یک بار» برای فرم ثبت‌نام (مرحله‌ی «تایید ثبت‌نام»):
 *
 * body: {
 *   course: string,              // عنوان دوره
 *   registrantType: "self" | "other",
 *   attendeePhone?: string,      // شماره تماس فرد ثبت‌نام‌شونده — الزامی با other
 *   attendeeNationalId?: string, // کد ملی فرد ثبت‌نام‌شونده — الزامی با other
 * }
 *
 * قبل از گذر به مرحله‌ی بعد، تطابق کد ملی/شماره تماس نام‌نویس‌شونده با
 * ثبت‌نام‌های فعال همان دوره در سرور بررسی می‌شود تا کادر قرمز زیر سوال
 * «چه کسی را ثبت نام می‌کنید؟» نمایش داده شود و دکمه‌ی ادامه قفل بماند.
 * پیش‌ثبت‌نامِ پرداخت‌نشده‌ی خودِ کاربر «تکراری» نیست (ویرایش همان رکورد
 * است)؛ اعمال نهایی همیشه در POST /api/enroll رخ می‌دهد.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json(
        {
          error: "ابتدا مرحله‌ی ثبت‌نام و تایید شماره موبایل را کامل کنید.",
          needLogin: true,
        },
        { status: 401 }
      );
    }

    // — محدودیت نرخ به‌ازای IP (بررسیِ سبکِ فقط‌خواندنی) —
    const byIp = await hitRate(
      `participant-check:ip:${clientIpOf(req)}`,
      RATE_LIMITS.participantCheckIp
    );
    if (byIp.storageError) return rateStorageError();
    if (byIp.exceeded)
      return rateLimitedResponse(
        `تلاش‌های ناموفق زیاد بوده است؛ حدود ${byIp.retryAfterSec} ثانیه دیگر دوباره تلاش کنید.`,
        { retryAfterSec: byIp.retryAfterSec }
      );

    const body = await req.json().catch(() => null);
    const course =
      typeof body?.course === "string" ? body.course.trim() : "";
    const registrantType =
      body?.registrantType === "other"
        ? "other"
        : body?.registrantType === "self"
          ? "self"
          : null;
    if (registrantType === null) {
      return NextResponse.json(
        { error: "نوع ثبت‌نام (خودم / شخص دیگر) مشخص نیست." },
        { status: 400 }
      );
    }
    if (course.length < 3 || course.length > 120) {
      return NextResponse.json(
        { error: "دوره انتخاب‌شده معتبر نیست." },
        { status: 400 }
      );
    }

    // — شماره تماس و کد ملی فرد ثبت‌نام‌شونده (شخص دیگر — الزامی) —
    const attendeePhone = toEnDigits(
      typeof body?.attendeePhone === "string" ? body.attendeePhone : ""
    ).replace(/[\s-]/g, "");
    const attendeeNationalId = normalizeNationalId(
      typeof body?.attendeeNationalId === "string"
        ? body.attendeeNationalId
        : ""
    );
    if (registrantType === "other") {
      if (!/^09\d{9}$/.test(attendeePhone)) {
        return NextResponse.json(
          {
            error:
              "شماره تماس فرد ثبت‌نام‌شونده را وارد کنید (مثال: ۰۹۱۲۳۴۵۶۷۸۹).",
          },
          { status: 400 }
        );
      }
      if (!isValidNationalId(attendeeNationalId)) {
        return NextResponse.json(
          {
            error:
              "کد ملی فرد ثبت‌نام‌شونده معتبر نیست. کد ملی باید ۱۰ رقم و طبق الگوی رسمی کد ملی ایران باشد.",
          },
          { status: 400 }
        );
      }

      // — قاعده‌ی «هر کد ملی فقط یک بار در سیستم» — جفت (شماره تماس،
      //   کد ملی) باید با یک حساب واحد بخواند؛ «شخص دیگر» به‌عنوان کاربر
      //   واقعی با همین هویت ثبت می‌شود و با همان شماره وارد سایت می‌شود.
      const byPhone = await db.user.findUnique({
        where: { phone: attendeePhone },
        select: { id: true, nationalId: true },
      });
      const byNid = await db.user.findUnique({
        where: { nationalId: attendeeNationalId },
        select: { id: true, phone: true },
      });
      const pairError = (
        byPhone &&
        byNid &&
        byPhone.id !== byNid.id
      )
        ? "این شماره تماس و کد ملی به حساب‌های متفاوتی تعلق دارند؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود."
        : byNid && !byPhone
          ? "این کد ملی در سیستم با شماره تماس دیگری ثبت شده است؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود."
          : byPhone && byPhone.nationalId && byPhone.nationalId !== attendeeNationalId
            ? "این شماره تماس در سیستم با کد ملی دیگری ثبت شده است؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود."
            : byPhone?.id === user.id || byNid?.id === user.id
              ? "این شماره تماس/کد ملی متعلق به حساب خود شماست؛ برای ثبت‌نام خودتان از گزینه‌ی «خودم» استفاده کنید."
              : null;
      if (pairError) {
        return NextResponse.json(
          { duplicate: true, error: pairError },
          { status: 409 }
        );
      }
    }

    // — دوره‌ی منتشر و فعال (مثل POST /api/enroll) —
    const courseRecord = await db.course.findFirst({
      where: { title: course, published: true, finished: false },
      select: { id: true },
    });
    if (!courseRecord) {
      return NextResponse.json(
        { error: "دوره‌ی انتخاب‌شده در سیستم یافت نشد." },
        { status: 404 }
      );
    }

    // — «خودم» → رکورد پرداخت‌شده/فراگیرِ خودِ کاربر هم «قبلاً ثبت‌نام»
    //   است (پیش‌ثبت‌نامِ پرداخت‌نشده قابل ویرایش است و مسدود نمی‌شود) —
    if (registrantType === "self") {
      const ownPaid = await db.enrollment.findFirst({
        where: {
          course,
          userId: user.id,
          status: { not: "archived" },
          OR: [{ learnerList: true }, { paymentStatus: "paid" }],
        },
        select: { id: true },
      });
      if (ownPaid) {
        return NextResponse.json(
          {
            duplicate: true,
            error:
              "ثبت‌نام این دوره قبلاً برای شما ثبت شده است؛ هر شخص فقط یک بار در هر دوره می‌تواند ثبت‌نام کند.",
          },
          { status: 409 }
        );
      }
    }

    // — تطابق هویت نام‌نویس‌شونده با ثبت‌نام‌های فعال همین دوره —
    const userRecord = await db.user.findUnique({
      where: { id: user.id },
      select: { phone: true, nationalId: true },
    });
    const identity =
      registrantType === "other"
        ? {
            registrantType: "other" as const,
            phone: attendeePhone,
            nationalId: attendeeNationalId || null,
          }
        : {
            registrantType: "self" as const,
            phone: userRecord?.phone ?? user.phone,
            nationalId: userRecord?.nationalId ?? null,
          };

    const duplicate = await db.enrollment.findFirst({
      where: participantDuplicateWhere(identity, {
        course,
        excludeUserId: user.id,
      }),
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          duplicate: true,
          error:
            registrantType === "other"
              ? PARTICIPANT_DUPLICATE_OTHER_MESSAGE
              : PARTICIPANT_DUPLICATE_SELF_MESSAGE,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("participant-check error:", error);
    return NextResponse.json(
      { error: "خطای داخلی سرور. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
