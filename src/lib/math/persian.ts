/**
 * تبدیل ارقام — لایه‌ی مشترک ورودی/نمایش فرمول‌های ریاضی.
 *
 * قاعده‌ی کلی پروژه:
 *  - ذخیره‌سازی LaTeX همیشه با ارقام لاتین (قطعی و پایدار برای تصحیح و مقایسه)
 *  - نمایش فرمول با ارقام فارسی (فقط در لایه‌ی رندر KaTeX)
 *  - ورودی کاربر با هر سه دسته ارقام فارسی/عربی/لاتین پذیرفته و نرمال می‌شود
 */

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** ارقام لاتین → فارسی (فقط نمایش) */
export function latinToFaDigits(input: string): string {
  if (!input) return input;
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    out += c >= 48 && c <= 57 ? FA_DIGITS[c - 48] : input[i];
  }
  return out;
}

/** ارقام فارسی و عربی → لاتین (نرمال‌سازی ورودی/ذخیره) */
export function faToLatinDigits(input: string): string {
  if (!input) return input;
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const f = FA_DIGITS.indexOf(ch);
    if (f >= 0) {
      out += String(f);
      continue;
    }
    const a = AR_DIGITS.indexOf(ch);
    out += a >= 0 ? String(a) : ch;
  }
  return out;
}

/** آیا نویسه یک رقم فارسی یا عربی است؟ */
export function isFaArabicDigit(ch: string): boolean {
  return FA_DIGITS.includes(ch) || AR_DIGITS.includes(ch);
}
