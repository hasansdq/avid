/**
 * لایه‌ی رندر فرمول — KaTeX (آفلاین/محلی) + تبدیل ارقام به فارسی فقط در لایه‌ی نمایش.
 *
 *  - LaTeX ذخیره‌شده هرگز تغییر نمی‌کند (ارقام لاتین)؛
 *  - خروجی HTML رندرشده است و ارقام متنِ خروجی به فارسی تبدیل می‌شود؛
 *  - trust:false → اجرای دستورات خطرناک (\href و…) غیرفعال؛
 *  - خروجی روی سرور و کلاینت یکسان است (بدون خطای Hydration).
 */

import katex from "katex";
import { latinToFaDigits } from "./persian";
import { splitMathStyle } from "./style";

/** حافظه‌ی محلی برای رندرهای تکراری (فهرست‌های طولانی) */
const cache = new Map<string, string>();
const CACHE_LIMIT = 800;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** تبدیل ارقام فقط در گره‌های متنی خروجی KaTeX (نه در تگ‌ها/ویژگی‌ها) */
function persianDigitsInOutput(html: string): string {
  if (!/\d/.test(html)) return html;
  return html
    .split(/(<[^>]*>)/g)
    .map((part) => (part.startsWith("<") ? part : latinToFaDigits(part)))
    .join("");
}

/** رندر LaTeX به HTML با ارقام فارسی — سازگار با SSR و CSR */
export function latexToHtml(latex: string, displayMode = false): string {
  // نشانه‌ی تنظیمات نمایش (%mf:…) هرگز نباید به KaTeX برسد — ایمنی مضاعف
  const src = splitMathStyle((latex ?? "").trim()).latex;
  if (!src) return "";
  const key = (displayMode ? "D" : "I") + src;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let html: string;
  try {
    html = katex.renderToString(src, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      errorColor: "#cc0000",
    });
  } catch {
    html = `<span class="math-error" dir="ltr">${escapeHtml(src)}</span>`;
  }
  const out = persianDigitsInOutput(html);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, out);
  return out;
}

/** رندر یک LaTeX خام برای پیش‌نمایش (بدون جداکننده) */
export function renderPreviewHtml(latex: string, displayMode = false): string {
  return latexToHtml(latex, displayMode);
}
