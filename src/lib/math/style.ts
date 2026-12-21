/**
 * تنظیمات نمایش اختصاصی هر فرمول — نوع فونت و اندازه (پیکسل).
 *
 *  • فونت‌ها از میان خانواده‌های «سازگار با نمایش ریاضی» انتخاب می‌شوند
 *    (خانواده‌های محلی KaTeX که در سایت بارگذاری شده‌اند).
 *  • اندازه برحسب پیکسل روی پوشنده‌ی فرمول اعمال می‌شود و مستقل از
 *    متن اطراف است (پیش‌فرض = توارث از متن اطراف).
 *  • در فیلدهای متنی ساده (قالب $…$) تنظیمات به‌صورت «نشانه‌ی کامنت
 *    KaTeX» در انتهای LaTeX ذخیره می‌شوند و پیش از رندر جدا می‌شوند؛
 *    داده‌های قبلی بدون نشانه کاملاً معتبرند (سازگاری غیرخرابنده).
 *  • در HTML غنی تنظیمات به‌صورت ویژگی data-font / data-size روی
 *    برگه‌ی فرمول ذخیره می‌شوند.
 */

/** کلیدهای فونت‌های سازگار با ریاضی (خانواده‌های KaTeX محلی) */
export type MathFontKey = "sans" | "mono" | "bold";

export interface MathStyle {
  /** کلید فونت — null یعنی پیش‌فرض (سریف ریاضی KaTeX) */
  font?: MathFontKey | null;
  /** اندازه برحسب پیکسل — null یعنی هم‌اندازه‌ی متن اطراف */
  size?: number | null;
}

export interface MathFontOption {
  key: MathFontKey;
  label: string;
  hint: string;
}

/** فهرست فونت‌های سازگار با نمایش ریاضی (همه محلی و آفلاین) */
export const MATH_FONT_OPTIONS: readonly MathFontOption[] = [
  {
    key: "sans",
    label: "بدون‌سرِیف",
    hint: "ظاهر تمیز و مدرن — مناسب فرمول‌های عددی و درصدها",
  },
  {
    key: "mono",
    label: "ماشین‌نویس (مونو)",
    hint: "ظاهر کدنویسی — مناسب نمایش محاسبات و عبارت‌های خطی",
  },
  {
    key: "bold",
    label: "ضخیم",
    hint: "پررنگ و پرتوجه — مناسب نتیجه‌ی نهایی و تأکید",
  },
] as const;

export const MATH_FONT_LABELS: Record<MathFontKey, string> = {
  sans: "بدون‌سرِیف",
  mono: "ماشین‌نویس",
  bold: "ضخیم",
};

/** محدوده‌ی مجاز اندازه (پیکسل) */
export const MATH_SIZE_MIN = 8;
export const MATH_SIZE_MAX = 96;
/** اندازه‌های پیشنهادی برای دکمه‌های سریع */
export const MATH_SIZE_PRESETS: readonly number[] = [14, 18, 20, 24, 32] as const;

/** اعتبارسنجی کلید فونت — فقط مقادیر لیست‌سفید */
export function normalizeMathFont(v: unknown): MathFontKey | null {
  return v === "sans" || v === "mono" || v === "bold" ? v : null;
}

/** اعتبارسنجی اندازه — عدد صحیح در بازه‌ی مجاز */
export function normalizeMathSize(v: unknown): number | null {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string" && v.trim() !== ""
        ? Number(v)
        : NaN;
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r < MATH_SIZE_MIN || r > MATH_SIZE_MAX) return null;
  return r;
}

export function isEmptyMathStyle(s: MathStyle | null | undefined): boolean {
  return !s || (!s.font && !s.size);
}

/** کلاس‌های CSS پوشنده‌ی فرمول بر اساس تنظیمات (بدون اندازه) */
export function mathStyleClass(s: MathStyle | null | undefined): string {
  const font = normalizeMathFont(s?.font);
  const size = normalizeMathSize(s?.size);
  return [
    font ? `math-font-${font}` : "",
    size ? "math-sized" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/* ————————————————— نشانه‌ی ذخیره‌سازی در متن ساده ————————————————— */

/**
 * نشانه‌ی تنظیمات در انتهای LaTeX — قالب کامنت KaTeX:
 *   x^2 %mf:sans:20   → فونت بدون‌سرِیف + اندازه ۲۰
 *   x^2 %mf:sans      → فقط فونت
 *   x^2 %mf::20       → فقط اندازه
 * کامنت بودن نشانه باعث می‌شود حتی اگر جایی بدون جدا شدن به KaTeX برسد،
 * به‌صورت کامنت نادیده گرفته شود و رندر خراب نشود.
 */
const MARKER_RE = /\s*%mf:([a-z]*)(?::(\d*))?\s*$/;

/** جدا کردن نشانه‌ی تنظیمات از LaTeX خام — همیشه LaTeX تمیز برمی‌گرداند */
export function splitMathStyle(latex: string): {
  latex: string;
  style: MathStyle;
} {
  const src = latex ?? "";
  const m = src.match(MARKER_RE);
  if (!m) return { latex: src, style: {} };
  const font = normalizeMathFont(m[1] || null);
  const size = normalizeMathSize(m[2] || null);
  return {
    latex: src.slice(0, m.index).trimEnd(),
    style: { font, size },
  };
}

/** افزودن/به‌روزرسانی نشانه‌ی تنظیمات به انتهای LaTeX (نشانه‌ی قبلی حذف می‌شود) */
export function applyMathStyleMarker(
  latex: string,
  s: MathStyle | null | undefined,
): string {
  const base = splitMathStyle(latex ?? "").latex;
  const font = normalizeMathFont(s?.font);
  const size = normalizeMathSize(s?.size);
  if (!font && !size) return base;
  const marker = `%mf:${font ?? ""}:${size ?? ""}`.replace(/:$/, "");
  return base ? `${base} ${marker}` : base;
}

/** برچسب فارسی تنظیمات فعلی — برای نمایش در رابط کاربری */
export function describeMathStyle(s: MathStyle | null | undefined): string {
  const font = normalizeMathFont(s?.font);
  const size = normalizeMathSize(s?.size);
  if (!font && !size) return "پیش‌فرض (هم‌اندازه‌ی متن اطراف)";
  const parts: string[] = [];
  if (font) parts.push(`فونت: ${MATH_FONT_LABELS[font]}`);
  if (size) parts.push(`اندازه: ${size} پیکسل`);
  return parts.join(" · ");
}
