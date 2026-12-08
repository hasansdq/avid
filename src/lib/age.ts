/**
 * ابزارهای سن و تاریخ تولد — مشترک بین سرور و کلاینت.
 *
 * تاریخ تولد همه‌جا به‌صورت رشته‌ی «YYYY-MM-DD» میلادی (نیمه‌شب محلی)
 * ذخیره و ردوبدل می‌شود — همان قالب سیمیِ JalaliDateField؛ انتخاب از
 * تقویم جلالی فقط رابط کاربری است.
 */

import { faDigits } from "@/lib/fa";

/** حداکثر سن قابل قبول برای یک انسان (سال) */
export const MAX_AGE_YEARS = 120;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** رشته‌ی YYYY-MM-DD → Date نیمه‌شب محلی (null برای خالی/نامعتبر) */
export function parseBirthDate(value: unknown): Date | null {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d);
  if (
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return null;
  }
  return date;
}

/** Date → رشته‌ی YYYY-MM-DD محلی (نیمه‌شب) */
export function toBirthDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * سن دقیق (سالِ کامل‌شده) از تاریخ تولد — بر پایه‌ی «امروزِ» دستگاه.
 * مثال: تولد ۱۳۸۵/۰۵/۱۰ و امروز ۱۴۰۴/۰۵/۰۹ → ۱۸ سال (تولد نرسیده)،
 * امروز ۱۴۰۴/۰۵/۱۰ → ۱۹ سال.
 * null یعنی تاریخ نامعتبر است.
 */
export function ageFromBirthDate(
  value: unknown,
  now: Date = new Date()
): number | null {
  const birth = parseBirthDate(value);
  if (!birth) return null;
  let age = now.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    now.getMonth() < birth.getMonth() ||
    (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  if (age < 0 || age > MAX_AGE_YEARS) return null;
  return age;
}

/**
 * اعتبار تاریخ تولد: قالب درست، نه در آینده و نه کهن‌تر از ۱۲۰ سال.
 * پیام خطای فارسی برای نمایش به کاربر برمی‌گرداند یا null اگر معتبر است.
 */
export function birthDateError(value: unknown): string | null {
  const birth = parseBirthDate(value);
  if (!birth) return "تاریخ تولد را از تقویم انتخاب کنید.";
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (birth.getTime() > today.getTime()) {
    return "تاریخ تولد نمی‌تواند در آینده باشد.";
  }
  if (ageFromBirthDate(value) === null) {
    return `تاریخ تولد معتبر نیست (حداکثر ${MAX_AGE_YEARS} سال پیش).`;
  }
  return null;
}

/**
 * آیا سن داخل بازه‌ی مجاز دوره است؟
 * حدِ null یعنی «بدون محدودیت» از آن سمت.
 */
export function isAgeInRange(
  age: number | null,
  min: number | null,
  max: number | null
): boolean {
  if (min == null && max == null) return true; // دوره بدون محدودیت سنی
  if (age == null) return false; // سن نامشخص → نمی‌توان تایید کرد
  if (min != null && age < min) return false;
  if (max != null && age > max) return false;
  return true;
}

/** متن بازه‌ی سنی برای نمایش — «۱۳ تا ۱۸ سال» / «۱۳ سال به بالا» / «زیر ۱۸ سال»؛ خالی = بدون محدودیت */
export function ageRangeLabel(
  min: number | null | undefined,
  max: number | null | undefined
): string {
  const lo = typeof min === "number" && Number.isFinite(min) && min > 0 ? min : null;
  const hi = typeof max === "number" && Number.isFinite(max) && max > 0 ? max : null;
  // ارقام فارسی — همان قالب بقیه‌ی اعداد نمایشی سایت
  const fa = (n: number) => faDigits(n);
  if (lo != null && hi != null) {
    return lo === hi ? `${fa(lo)} سال` : `${fa(lo)} تا ${fa(hi)} سال`;
  }
  if (lo != null) return `${fa(lo)} سال به بالا`;
  if (hi != null) return `زیر ${fa(hi)} سال`;
  return "";
}
