/**
 * به‌هم‌ریختن قطعی (deterministic) ترتیب سوالات/گزینه‌های آزمون — سمت سرور.
 *
 * چرا «قطعی»؟ ترتیب باید برای هر کاربر تصادفی اما در طول یک پاسخ‌برگه
 * ثابت بماند (رفرش/ادامه‌ی آزمون همان ترتیب را نشان دهد) و در لحظه‌ی ثبت
 * پاسخ‌ها همان نگاشتِ نمایش ↔ اصلی قابل بازسازی باشد.
 *
 * بذر (seed) = شناسه‌ی پاسخ‌برگه (± شناسه‌ی سوال) — بدون ذخیره‌ی اضافه در
 * دیتابیس؛ همان محاسبه در start و submit تکرار می‌شود.
 */

/** درهم‌سازی پایدار رشته → عدد ۳۲ بیتی بدون علامت (FNV-1a) */
function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * جایگشت تصادفیِ قطعیِ [0..length-1] بر اساس بذر.
 * خروجی: perm — perm[k] = اندیس اصلی‌ای که در جایگاه kام نمایش داده می‌شود.
 */
export function seededPermutation(length: number, seed: string): number[] {
  const idx = Array.from({ length }, (_, i) => i);
  if (length <= 1) return idx;
  let h = hashSeed(seed) || 1;
  for (let i = length - 1; i > 0; i--) {
    // LCG قطعی — همان الگوریتم سمت کلاینت (سوال مرتب‌کردنی)
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = h % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

/** بذر ترتیب سوالات — به ازای هر پاسخ‌برگه ثابت است */
export const questionOrderSeed = (attemptId: string): string =>
  `q:${attemptId}`;

/** بذر ترتیب گزینه‌های یک سوال — به ازای هر پاسخ‌برگه + سوال ثابت است */
export const optionOrderSeed = (attemptId: string, questionId: string): string =>
  `o:${attemptId}:${questionId}`;

/**
 * ترتیب نمایش سوالات — اگر shuffle فعال باشد جایگشت قطعی اعمال می‌شود.
 * ورودی باید به ترتیب اصلی (order asc) مرتب باشد.
 */
export function orderQuestionsForAttempt<T extends { id: string }>(
  questions: T[],
  attemptId: string,
  shuffle: boolean
): T[] {
  if (!shuffle || questions.length <= 1) return questions;
  const perm = seededPermutation(questions.length, questionOrderSeed(attemptId));
  return perm.map((originalIndex) => questions[originalIndex]);
}

/**
 * نگاشت گزینه‌های یک سوال چهارگزینه‌ای به ترتیب نمایش کاربر.
 * خروجی: perm — perm[k] = اندیس اصلی گزینه‌ای که در جایگاه kام دیده می‌شود.
 * اگر shuffle خاموش باشد جایگشت همانی است (بدون تغییر).
 */
export function optionPermutationForAttempt(
  optionCount: number,
  attemptId: string,
  questionId: string,
  shuffle: boolean
): number[] {
  if (!shuffle || optionCount <= 1) {
    return Array.from({ length: optionCount }, (_, i) => i);
  }
  return seededPermutation(optionCount, optionOrderSeed(attemptId, questionId));
}

/**
 * تبدیل پاسخ کاربر (اندیس در ترتیب «نمایش») به اندیس «اصلی» برای تصحیح/ذخیره.
 * فقط برای سوالات چندگزینه‌ای معنا دارد؛ سایر انواع دست‌نخورده برمی‌گردند.
 */
export function mapDisplayedAnswerToOriginal(
  answer: unknown,
  perm: number[]
): unknown {
  if (typeof answer !== "number" || !Number.isInteger(answer)) return answer;
  if (answer < 0 || answer >= perm.length) return answer;
  return perm[answer];
}

/**
 * وارونِ نگاشت بالا — پاسخ ذخیره‌شده (اندیس «اصلی») به اندیس «نمایش».
 * برای بازیابی پاسخ‌های ذخیره‌شده‌ی خودکار هنگام ادامه‌ی آزمون، وقتی
 * گزینه‌ها برای این کاربر به‌هم‌ریخته دیده می‌شوند.
 */
export function mapOriginalAnswerToDisplayed(
  answer: unknown,
  perm: number[]
): unknown {
  if (typeof answer !== "number" || !Number.isInteger(answer)) return answer;
  const displayed = perm.indexOf(answer);
  return displayed >= 0 ? displayed : answer;
}
