import type { Prisma } from "@prisma/client";

/**
 * قاعده‌ی «هر شخص در هر دوره فقط یک بار» — منطق مشترک سرور.
 *
 * فرم ثبت‌نام دو حالت دارد: «خودم» (خودِ صاحب حساب در کلاس حاضر می‌شود)
 * و «شخص دیگر» (مثلاً فرزند). هویت نام‌نویس‌شونده:
 *
 *  • خودم (self)      → شماره موبایل حساب (+ کد ملی حساب اگر ثبت شده باشد)
 *  • شخص دیگر (other) → شماره تماس و کد ملی الزامیِ واردشده در فرم
 *
 * تطابق تکراری در «همان دوره» بین رکوردهای بایگانی‌نشده بررسی می‌شود:
 *
 *  ۱) شخص دیگرِ تکراری → همان کد ملی روی رکورد «شخص دیگر»ی دیگری از
 *     همین دوره (هر حسابی — مثلاً پدر و مادر هر دو یک فرزند را ثبت کنند)
 *  ۲) شخص دیگر که خودش با حساب خودش «خودم» ثبت‌نام کرده → شماره تماس یا
 *     کد ملی واردشده با حسابِ آن رکورد بخواند
 *  ۳) خودم → شماره موبایل/کد ملی حساب من روی رکورد «شخص دیگر»ی دیگری
 *     از همین دوره باشد (یعنی کسی من را از قبل ثبت کرده است)
 *
 * رکوردهای خودِ کاربرِ درخواست‌کننده (userId) کنار گذاشته می‌شوند —
 * جریان ویرایش پیش‌ثبت‌نامِ پرداخت‌نشده همان رکورد را به‌روزرسانی
 * می‌کند و «تکراری» نیست. رکوردهای قدیمیِ بدون userId همیشه بررسی
 * می‌شوند.
 */

export interface ParticipantIdentity {
  registrantType: "self" | "other";
  /** شماره تماس نام‌نویس‌شونده — self: شماره موبایل حساب؛ other: شماره فرم */
  phone: string;
  /** کد ملی نام‌نویس‌شونده — self: کد ملی حساب (اگر ثبت شده)؛ other: کد ملی فرم */
  nationalId: string | null;
}

/** پیام یکسان «تکراری بودن شخص در دوره» — فرم (کادر قرمز) و خطاهای سرور */
export const PARTICIPANT_DUPLICATE_OTHER_MESSAGE =
  "این شخص (بر اساس کد ملی یا شماره تماس) قبلاً در این دوره ثبت‌نام شده است؛ هر شخص فقط یک بار در هر دوره می‌تواند ثبت‌نام کند.";

/** پیام تکراری برای حالت «خودم» — حساب کاربر یا هویتش قبلاً ثبت شده */
export const PARTICIPANT_DUPLICATE_SELF_MESSAGE =
  "شما (بر اساس شماره موبایل یا کد ملی) قبلاً در این دوره ثبت‌نام شده‌اید؛ هر شخص فقط یک بار در هر دوره می‌تواند ثبت‌نام کند.";

/** پیام تکراری در لحظه‌ی پرداخت — همان شخص فراگیرِ همین دوره شده است */
export const PARTICIPANT_DUPLICATE_PAYMENT_MESSAGE =
  "این شخص قبلاً فراگیر همین دوره شده است؛ هر شخص فقط یک بار در هر دوره می‌تواند ثبت‌نام کند.";

/**
 * شرط Prisma برای یافتن ثبت‌نام تکراریِ همان شخص در همان دوره.
 *
 * @param identity هویت نام‌نویس‌شونده (خودم / شخص دیگر)
 * @param opts.course عنوان دوره (تطبیق رکوردها با عنوان دوره)
 * @param opts.excludeUserId رکوردهای این حساب کنار گذاشته می‌شوند (ویرایش خودی)
 */
export function participantDuplicateWhere(
  identity: ParticipantIdentity,
  opts: { course: string; excludeUserId?: string }
): Prisma.EnrollmentWhereInput {
  // رکوردهای خودِ کاربر از شمارش کنار گذاشته می‌شوند (ویرایشِ پیش‌ثبت‌نامِ
  // پرداخت‌نشده همان رکورد را به‌روزرسانی می‌کند و «تکراری» نیست)؛ اما
  // رکورد خودیِ «فراگیر/پرداخت‌شده» قابل ویرایش نیست — همان شخصِ حاضر در
  // کلاس است و تکراری واقعی محسوب می‌شود. رکوردهای قدیمیِ بدون userId همیشه
  // شمرده می‌شوند.
  const notOwnRecords: Prisma.EnrollmentWhereInput[] = [];
  if (opts.excludeUserId) {
    notOwnRecords.push({
      OR: [
        { userId: null },
        { userId: { not: opts.excludeUserId } },
        {
          AND: [
            { userId: opts.excludeUserId },
            { OR: [{ learnerList: true }, { paymentStatus: "paid" }] },
          ],
        },
      ],
    });
  }

  const matches: Prisma.EnrollmentWhereInput[] = [];
  if (identity.registrantType === "other") {
    matches.push({ attendeePhone: identity.phone });
    // ۱) همان کد ملی روی «شخص دیگر»ی دیگر از همین دوره
    if (identity.nationalId) {
      matches.push({ attendeeNationalId: identity.nationalId });
    }
    // ۲) شخصِ واردشده خودش قبلاً با حساب خودش «خودم» ثبت‌نام کرده —
    //    phone رکورد «خودم» = شماره موبایل همان حساب است.
    matches.push({ registrantType: "self", phone: identity.phone });
    if (identity.nationalId) {
      matches.push({
        registrantType: "self",
        user: { nationalId: identity.nationalId },
      });
    }
  } else {
    // ۳) خودم → کسی قبلاً من را به‌عنوان «شخص دیگر» در همین دوره ثبت کرده
    matches.push({ attendeePhone: identity.phone });
    if (identity.nationalId) {
      matches.push({ attendeeNationalId: identity.nationalId });
    }
  }

  return {
    course: opts.course,
    status: { not: "archived" },
    AND: [...notOwnRecords, { OR: matches }],
  };
}
