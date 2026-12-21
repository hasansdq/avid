/**
 * پارسر متن ترکیبی «متن + فرمول» — قالب ذخیره‌سازی ساختاریافته‌ی پروژه.
 *
 * فرمت ذخیره‌سازی همه‌ی فیلدهای محتوایی:
 *   - فرمول درون‌متنی (Inline):      $...$
 *   - فرمول مستقل در خط جداگانه:     $$...$$
 *   - خواننده‌ی ساده‌گیر:            \( ... \) و \[ ... \] هم به رسمیت شناخته می‌شود
 *   - دلار متنی واقعی:               \$ (escape)
 *
 * متن و فرمول‌ها به‌صورت ساختاریافته و قابل تفکیک نگه داشته می‌شوند؛
 * داده‌های قبلی (بدون $) بدون تغییر همان متن ساده باقی می‌مانند.
 */

import {
  applyMathStyleMarker,
  splitMathStyle,
  type MathFontKey,
  type MathStyle,
} from "./style";

export type MathSegment =
  | { type: "text"; value: string }
  | {
      type: "inline" | "display";
      latex: string;
      /** فونت اختصاصی این فرمول (null = پیش‌فرض) */
      font: MathFontKey | null;
      /** اندازه‌ی اختصاصی برحسب پیکسل (null = توارث از متن) */
      size: number | null;
    };

/** یک فرمول درون متن به‌همراه بازه‌ی کاراکتری آن */
export interface MathSpan {
  /** شماره‌ی ترتیبی (صفر مبنا) برای ویرایش/حذف */
  index: number;
  /** ابتدای بازه در متن خام (شامل جداکننده‌ها) */
  start: number;
  /** انتهای بازه (ختام جداکننده‌ی پایانی) */
  end: number;
  /** LaTeX تمیز (بدون نشانه‌ی تنظیمات نمایش) */
  latex: string;
  display: boolean;
  /** فونت اختصاصی این فرمول (null = پیش‌فرض) */
  font: MathFontKey | null;
  /** اندازه‌ی اختصاصی برحسب پیکسل (null = توارث از متن) */
  size: number | null;
}

/** یافتن پایان $ درون‌متنی — محتوا باید نامزد، بدون خط جدید و بدون فاصله در دو لبه باشد */
function findInlineClose(value: string, from: number): number {
  for (let i = from; i < value.length; i++) {
    if (value[i] === "\\") {
      i++; // عبور از نویسه‌ی escape شده
      continue;
    }
    if (value[i] === "$") {
      const content = value.slice(from, i);
      if (content.length === 0) return -1;
      if (content.includes("\n")) return -1;
      if (/^\s|\s$/.test(content)) return -1;
      return i;
    }
  }
  return -1;
}

/** ساخت بازه‌ی فرمول با جدا کردن نشانه‌ی تنظیمات نمایش از LaTeX */
function pushSpan(
  spans: MathSpan[],
  start: number,
  end: number,
  rawLatex: string,
  display: boolean,
): void {
  const { latex, style } = splitMathStyle(rawLatex);
  spans.push({
    index: spans.length,
    start,
    end,
    latex,
    display,
    font: style.font ?? null,
    size: style.size ?? null,
  });
}

/** اسکن کامل متن و استخراج بازه‌های فرمول (نامتوازی و مرتب) */
export function scanMath(value: string): MathSpan[] {
  const spans: MathSpan[] = [];
  const n = value.length;
  let i = 0;
  while (i < n) {
    const ch = value[i];
    if (ch === "\\") {
      const next = value[i + 1];
      if (next === "(" || next === "[") {
        const close = next === "(" ? "\\)" : "\\]";
        const end = value.indexOf(close, i + 2);
        if (end > i + 1) {
          pushSpan(spans, i, end + 2, value.slice(i + 2, end), next === "[");
          i = end + 2;
          continue;
        }
        i += 2;
        continue;
      }
      // \$ یا \\ و… — عبور؛ در متن خام باقی می‌مانند
      i += next === undefined ? 1 : 2;
      continue;
    }
    if (ch === "$") {
      if (value[i + 1] === "$") {
        const end = value.indexOf("$$", i + 2);
        if (end > i + 2) {
          pushSpan(spans, i, end + 2, value.slice(i + 2, end), true);
          i = end + 2;
          continue;
        }
        i += 2;
        continue;
      }
      const end = findInlineClose(value, i + 1);
      if (end > i + 1) {
        pushSpan(spans, i, end + 1, value.slice(i + 1, end), false);
        i = end + 1;
        continue;
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  return spans;
}

/** تجزیه به قطعات متن/فرمول — پایه‌ی نمایش (MathText) */
export function parseMathSegments(value: string): MathSegment[] {
  const spans = scanMath(value);
  const segs: MathSegment[] = [];
  let pos = 0;
  for (const s of spans) {
    if (s.start > pos) segs.push({ type: "text", value: value.slice(pos, s.start) });
    segs.push({
      type: s.display ? "display" : "inline",
      latex: s.latex.trim(),
      font: s.font,
      size: s.size,
    });
    pos = s.end;
  }
  if (pos < value.length) segs.push({ type: "text", value: value.slice(pos) });
  return segs;
}

export function hasMath(value: string): boolean {
  return value.includes("$") || value.includes("\\(") || value.includes("\\[")
    ? scanMath(value).length > 0
    : false;
}

/** جایگزینی فرمول n-ام با LaTeX جدید (به‌همراه تنظیمات نمایش اختصاصی) */
export function replaceMathSpan(
  value: string,
  spanIndex: number,
  latex: string,
  display: boolean,
  style?: MathStyle | null,
): string {
  const spans = scanMath(value);
  const s = spans[spanIndex];
  if (!s) return value;
  const body = applyMathStyleMarker(latex, style);
  const wrap = display ? `$$${body}$$` : `$${body}$`;
  return value.slice(0, s.start) + wrap + value.slice(s.end);
}

/** حذف کامل فرمول n-ام */
export function removeMathSpan(value: string, spanIndex: number): string {
  const spans = scanMath(value);
  const s = spans[spanIndex];
  if (!s) return value;
  return value.slice(0, s.start) + value.slice(s.end);
}

export interface InsertResult {
  value: string;
  caret: number;
}

/** درج فرمول جدید در محل مکان‌نما (به‌همراه تنظیمات نمایش اختصاصی) */
export function insertMathAt(
  value: string,
  caret: number,
  latex: string,
  display: boolean,
  style?: MathStyle | null,
): InsertResult {
  const body = applyMathStyleMarker(latex, style);
  const wrap = display ? `$$${body}$$` : `$${body}$`;
  const c = Math.max(0, Math.min(caret, value.length));
  return { value: value.slice(0, c) + wrap + value.slice(c), caret: c + wrap.length };
}

/** فرمولی که مکان‌نما درون بازه‌ی آن قرار دارد (برای ویرایش با کلیک مجدد) */
export function spanAtCaret(value: string, caret: number): MathSpan | null {
  for (const s of scanMath(value)) {
    if (caret >= s.start && caret <= s.end) return s;
  }
  return null;
}

/**
 * نرمال‌سازی ورودی LaTeX ویرایشگر:
 *  - ارقام فارسی/عربی → لاتین
 *  - حذف جداکننده‌های $...$ / \(...\) / $$...$$ / \[...\] دور‌دار (اگر کاربر خودش چسبانده باشد)
 *  - حذف نشانه‌ی تنظیمات نمایش (%mf:…) اگر به‌صورت دستی چسبانده شده باشد
 *  - حذف فاصله‌های ابتدا/انتها
 */
export function normalizeLatexInput(input: string): string {
  let s = splitMathStyle((input ?? "").trim()).latex;
  if (!s) return "";
  // تبدیل ارقام — از ماژول persian (import چرخه‌ای ندارد)
  s = faToLatin(s);
  // $$...$$ یا \[...\]
  if (s.startsWith("$$") && s.endsWith("$$") && s.length > 4) s = s.slice(2, -2);
  else if (s.startsWith("\\(") && s.endsWith("\\)") && s.length > 4) s = s.slice(2, -2);
  else if (s.startsWith("\\[") && s.endsWith("\\]") && s.length > 4) s = s.slice(2, -2);
  else if (
    s.length > 2 &&
    s.startsWith("$") &&
    s.endsWith("$") &&
    !s.slice(1, -1).includes("$")
  ) {
    s = s.slice(1, -1);
  }
  return s.trim();
}

function faToLatin(input: string): string {
  let out = "";
  for (const ch of input) {
    const f = "۰۱۲۳۴۵۶۷۸۹".indexOf(ch);
    if (f >= 0) {
      out += String(f);
      continue;
    }
    const a = "٠١٢٣٤٥٦٧٨٩".indexOf(ch);
    out += a >= 0 ? String(a) : ch;
  }
  return out;
}
