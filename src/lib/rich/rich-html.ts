/**
 * لایه‌ی بنیادی «متن غنی» (Rich Text) — اشتراکی بین سرور و کلاینت.
 *
 * ساختار ذخیره‌سازی محتوای غنی در دیتابیس: HTML با پاک‌سازی امن.
 *  • فرمول‌های ریاضی درون HTML به‌صورت برگه‌ی متنِ امن نگه داشته می‌شوند:
 *      <span data-math="1" data-display="0">x^2</span>   (درون‌متنی)
 *      <span data-math="1" data-display="1">…</span>      (مستقل/سطر جدا)
 *    متن LaTeX به‌صورت escape شده ذخیره می‌شود (بدون اجرای هیچ کدی).
 *  • داده‌های قدیمی (متن ساده با جداکننده‌های $…$ / $$…$$) بدون تغییر
 *    معتبرند و در نمایش/ویرایش به‌صورت خودکار پشتیبانی می‌شوند.
 *
 * امنیت:
 *  • sanitizeRichHtml فقط با لیست‌سفید تگ/ویژگی/استایل مجاز، خروجی می‌دهد؛
 *    <script>، on*، javascript: و استایل‌های غیرمجاز حذف می‌شوند.
 *  • renderRichHtml برای نمایش، فرمول‌ها را با KaTeX (trust:false) رندر
 *    می‌کند؛ خروجی KaTeX امن است.
 *  • متن‌های بدون تگ HTML هرگز دستکاری نمی‌شوند (سازگاری کامل با داده‌های
 *    قبلی — بدون escape دوباره یا تغییر ناخواسته).
 */

import sanitizeHtml from "sanitize-html";
import { Parser } from "htmlparser2";
import { parseMathSegments } from "@/lib/math/segments";
import { latexToHtml } from "@/lib/math/render";
import {
  applyMathStyleMarker,
  normalizeMathFont,
  normalizeMathSize,
  splitMathStyle,
  type MathStyle,
} from "@/lib/math/style";
import { faDigits } from "@/lib/fa";

/* ————————————————————————— ریجکس‌ها و ابزارهای متن ————————————————————————— */

/** آیا مقدار «شبیه HTML» است؟ (حتی یک تگ باز/بسته) */
export function looksLikeRichHtml(value: string | null | undefined): boolean {
  return /<\/?[a-zA-Z][^>]*>/.test(value ?? "");
}

export function escapeHtmlText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** بازیابی متن از HTML escape شده (مجموعه‌ی متداول) */
export function decodeBasicEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** طول رشته بر پایه‌ی «کدپوینت یونیکد» (نه واحد UTF-16) — پشتیبانی کامل
 *  UTF-8: نویسه‌های چندواحدی (ایموجی، نمادهای خاص، فرم‌های فارسی) هرکدام
 *  دقیقاً یک نویسه شمرده می‌شوند — همان شمارش کاربر در ویرایشگر. */
export function codePointLength(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    // نیمه‌ی دوم جفت‌های جانشینی (ایموجی و…) شمرده نمی‌شود
    const code = s.charCodeAt(i);
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    n += 1;
  }
  return n;
}

/* ————————————————————————— برگه‌ی فرمول ریاضی ————————————————————————— */

/**
 * برگه‌ی فرمول با تنظیمات نمایش اختصاصی:
 *   <span data-math="1" data-display="0" data-font="sans" data-size="20">x^2</span>
 * ویژگی‌های data-font/data-size فقط در صورت تنظیم صریح نوشته می‌شوند
 * (داده‌های قبلی بدون آن‌ها کاملاً معتبرند).
 */
export function mathSpanHtml(
  latex: string,
  display: boolean,
  style?: MathStyle | null,
): string {
  const font = normalizeMathFont(style?.font);
  const size = normalizeMathSize(style?.size);
  const attrs = [
    `data-math="1"`,
    `data-display="${display ? "1" : "0"}"`,
    font ? `data-font="${font}"` : "",
    size ? `data-size="${size}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `<span ${attrs}>${escapeHtmlText(latex)}</span>`;
}

/** پوشنده‌ی رندر فرمول — کلاس/استایل تنظیمات اختصاصی روی همان المان */
function mathWrapOpen(display: boolean, style?: MathStyle | null): string {
  const font = normalizeMathFont(style?.font);
  const size = normalizeMathSize(style?.size);
  const cls = [
    display ? "math-display-wrap" : "math-inline",
    font ? `math-font-${font}` : "",
    size ? "math-sized" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const css = size ? ` style="font-size:${size}px"` : "";
  return `<span dir="ltr" class="${cls}"${css}>`;
}

/* ————————————————————————— پاک‌سازی امن HTML غنی ————————————————————————— */

const RICH_ALLOWED_TAGS = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
  "blockquote", "ul", "ol", "li",
  "b", "strong", "i", "em", "u", "s", "strike", "del",
  "sub", "sup", "code", "a", "span", "div", "font", "img",
  "table", "thead", "tbody", "tfoot", "tr", "td", "th",
  "colgroup", "col",
];

const RICH_ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions["allowedAttributes"] = {
  "*": ["dir", "lang", "style", "data-indent"],
  a: ["href", "title", "target", "rel"],
  img: ["src", "alt", "title", "width", "height", "loading"],
  font: ["color", "size", "face"],
  span: ["data-math", "data-display", "data-font", "data-size"],
  td: ["colspan", "rowspan", "colwidth"],
  th: ["colspan", "rowspan", "colwidth"],
  col: ["span"],
  colgroup: ["span"],
};

/** استایل‌های خطی مجاز (فقط این ویژگی‌های CSS از استایل‌های درون‌خطی باقی می‌مانند) */
const safeColor = /^(?:#[0-9a-f]{3,8}|[a-z]{1,24}|(?:rgb|rgba|hsl|hsla)\([\d.,%\s+-]+\))$/i;
const safeSpacing = /^(?:0|(?:[0-9]|[1-9][0-9])(?:\.\d{1,2})?(?:px|pt)|(?:[0-9]|1[0-2])(?:\.\d{1,2})?(?:em|rem))$/i;
const safeWidth = /^(?:auto|0|(?:[1-9][0-9]{0,2}|1000)px|(?:[1-9]?[0-9]|100)%)$/i;
const RICH_ALLOWED_STYLES: sanitizeHtml.IOptions["allowedStyles"] = {
  "*": {
    color: [safeColor], "background-color": [safeColor], background: [safeColor],
    "text-align": [/^(?:left|right|center|justify|start|end)$/],
    "font-size": [/^(?:[89]|[1-5][0-9]|60)(?:\.\d{1,2})?(?:px|pt)$/],
    "font-family": [/^[\p{L}\p{N}\s'",_-]{1,180}$/u],
    "font-weight": [/^(?:normal|bold|[1-9]00)$/],
    "font-style": [/^(?:normal|italic|oblique)$/],
    "text-decoration": [/^(?:none|underline|line-through|underline line-through|line-through underline)$/],
    "text-decoration-line": [/^(?:none|underline|line-through|underline line-through|line-through underline)$/],
    "vertical-align": [/^(?:baseline|super|sub|middle|top|bottom)$/],
    "line-height": [/^(?:normal|[1-3](?:\.\d{1,2})?|(?:[1-5][0-9]|60)px)$/],
    "padding-left": [safeSpacing], "padding-right": [safeSpacing],
    "padding-inline-start": [safeSpacing], "padding-inline-end": [safeSpacing],
    "margin-left": [safeSpacing], "margin-right": [safeSpacing],
    "margin-inline-start": [safeSpacing], "margin-inline-end": [safeSpacing],
    "text-indent": [safeSpacing], "min-width": [safeWidth], width: [safeWidth], "max-width": [safeWidth],
    "border-collapse": [/^(?:collapse|separate)$/],
  },
};

/** لینک‌ها همیشه با rel امن؛ لینک‌های بیرونی در تب جدید باز می‌شوند */
function transformLink(tagName: string, attribs: Record<string, string>) {
  void tagName;
  const href = attribs.href ?? "";
  const next: Record<string, string> = { ...attribs, rel: "noopener noreferrer nofollow" };
  if (/^https?:\/\//i.test(href)) next.target = "_blank";
  return { tagName: "a", attribs: next };
}

/** حافظه‌ی محلی (فهرست‌های طولانی و رندرهای تکراری) */
const sanitizeCache = new Map<string, string>();
const CACHE_LIMIT = 400;

/**
 * پاک‌سازی HTML غنی — لیست‌سفید کامل تگ/ویژگی/استایل.
 *  • <script>، <iframe>، on*، javascript: و URLهای غیرHTTPS حذف می‌شوند.
 *  • تصاویر فقط با آدرس محلی یا http(s) مجازند (data: برای جلوگیری از
 *    بزرگ‌شدن دیتابیس پذیرفته نمی‌شود).
 */
export function sanitizeRichHtml(html: string): string {
  if (!html) return "";
  const hit = sanitizeCache.get(html);
  if (hit !== undefined) return hit;
  const cleaned = sanitizeHtml(html, {
    allowedTags: RICH_ALLOWED_TAGS,
    allowedAttributes: RICH_ALLOWED_ATTRIBUTES,
    allowedStyles: RICH_ALLOWED_STYLES,
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: { a: transformLink },
  });
  if (sanitizeCache.size >= CACHE_LIMIT) sanitizeCache.clear();
  sanitizeCache.set(html, cleaned);
  return cleaned;
}

/* ————————————————————————— رندر فرمول درون HTML ————————————————————————— */

/**
 * جایگزینی برگه‌های فرمول با خروجی KaTeX (ارقام فارسی، trust:false).
 * ورودی باید قبلاً پاک‌سازی شده باشد (خروجی sanitizeRichHtml).
 */
function replaceMathSpans(cleanHtml: string): string {
  let out = "";
  let formula: {
    depth: number;
    latex: string;
    display: boolean;
    style: MathStyle;
  } | null = null;
  let codeDepth = 0;
  const voidTags = new Set(["br", "hr", "img", "col"]);
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (formula) { if (!voidTags.has(tag)) formula.depth++; return; }
      if (tag === "span" && attrs["data-math"] === "1") {
        formula = {
          depth: 1,
          latex: "",
          display: attrs["data-display"] === "1",
          style: {
            font: normalizeMathFont(attrs["data-font"]),
            size: normalizeMathSize(attrs["data-size"]),
          },
        };
        return;
      }
      if (tag === "code") codeDepth++;
      out += `<${tag}${Object.entries(attrs).map(([k,v]) => ` ${k}="${escapeHtmlText(v)}"`).join("")}>`;
    },
    ontext(value) {
      if (formula) { formula.latex += value; return; }
      if (codeDepth) { out += escapeHtmlText(value); return; }
      for (const part of parseMathSegments(value)) {
        if (part.type === "text") out += escapeHtmlText(part.value);
        else {
          out +=
            mathWrapOpen(part.type === "display", {
              font: part.font,
              size: part.size,
            }) +
            latexToHtml(part.latex, part.type === "display", part.font) +
            "</span>";
        }
      }
    },
    onclosetag(tag) {
      if (voidTags.has(tag)) return;
      if (formula) {
        if (--formula.depth === 0) {
          const parsed = splitMathStyle(formula.latex.trim());
          const style = { font: formula.style.font ?? parsed.style.font, size: formula.style.size ?? parsed.style.size };
          out +=
            mathWrapOpen(formula.display, style) +
            latexToHtml(parsed.latex, formula.display, style.font) +
            "</span>";
          formula = null;
        }
        return;
      }
      if (tag === "code") codeDepth = Math.max(0, codeDepth - 1);
      out += `</${tag}>`;
    },
  }, { decodeEntities: true });
  parser.end(cleanHtml);
  return out;
}

const renderCache = new Map<string, string>();

/**
 * آماده‌سازی HTML غنی برای نمایش: پاک‌سازی + رندر فرمول‌ها با KaTeX.
 * خروجی نهایی برای dangerouslySetInnerHTML امن است.
 */
export function renderRichHtml(html: string): string {
  if (!html) return "";
  const hit = renderCache.get(html);
  if (hit !== undefined) return hit;
  const out = replaceMathSpans(sanitizeRichHtml(html));
  if (renderCache.size >= CACHE_LIMIT) renderCache.clear();
  renderCache.set(html, out);
  return out;
}

/* ————————————————————————— تبدیل HTML → متن ساده ————————————————————————— */

const PLAIN_BLOCK_TAGS = new Set([
  "p", "div", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6",
  "blockquote", "tr", "table", "hr", "br",
]);

/**
 * استخراج متن ساده از HTML غنی — با پارسر واقعی (نه ریجکس).
 *  • keepMath=true  → فرمول‌ها به شکل $…$ / $$…$$ بازمی‌گردند (سازگار با
 *    متن ساده‌ی قدیمی؛ مناسب فیلدهای ساده‌مانده مثل جای‌خالی و متادیتا)
 *  • keepMath=false → فقط متن LaTeX داخل فرمول برمی‌گردد
 */
export function richHtmlToPlainText(
  html: string,
  keepMath = true,
): string {
  if (!html) return "";
  let out = "";
  let skipDepth = 0;
  let inMath = false;
  let mathDisplay = false;
  let mathStyle: MathStyle = {};
  let mathText = "";
  const parser = new Parser(
    {
      onopentag(tag, attrs) {
        if (tag === "style" || tag === "script") {
          skipDepth += 1;
          return;
        }
        if (skipDepth > 0) return;
        if (tag === "span" && attrs["data-math"]) {
          inMath = true;
          mathDisplay = attrs["data-display"] === "1";
          mathStyle = {
            font: normalizeMathFont(attrs["data-font"]),
            size: normalizeMathSize(attrs["data-size"]),
          };
          mathText = "";
          return;
        }
        if (PLAIN_BLOCK_TAGS.has(tag)) out += "\n";
      },
      ontext(text) {
        if (skipDepth > 0) return;
        if (inMath) {
          mathText += text;
          return;
        }
        out += text;
      },
      onclosetag(tag) {
        if (tag === "style" || tag === "script") {
          skipDepth = Math.max(0, skipDepth - 1);
          return;
        }
        if (inMath && tag === "span") {
          const parsed = splitMathStyle(mathText.trim());
          const latex = parsed.latex;
          mathStyle = { font: mathStyle.font ?? parsed.style.font, size: mathStyle.size ?? parsed.style.size };
          if (latex) {
            out += keepMath
              ? mathDisplay
                ? `\n$$${applyMathStyleMarker(latex, mathStyle)}$$\n`
                : `$${applyMathStyleMarker(latex, mathStyle)}$`
              : latex;
          }
          inMath = false;
          return;
        }
        if (PLAIN_BLOCK_TAGS.has(tag) && tag !== "br") out += "\n";
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  parser.end();
  return out
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** متن ساده برای شمارش طول/متادیتا — بدون جداکننده‌های فرمول */
export function richHtmlPlainText(html: string): string {
  return richHtmlToPlainText(html, false);
}

/**
 * پیش‌نمایش متنی محتوا (متن ساده با $فرمول$) — برای کارت‌ها، متادیتا و
 * جاهایی که HTML رندر نمی‌شود. مقادیر ساده‌ی قدیمی دست‌نخورده می‌مانند.
 */
export function richTextPreview(value: string | null | undefined): string {
  const v = value ?? "";
  if (!looksLikeRichHtml(v)) return v;
  return richHtmlToPlainText(v, true);
}

/* ————————————————————————— تبدیل متن ساده → HTML غنی ————————————————————————— */

/**
 * تبدیل متن ساده‌ی قدیمی (با $فرمول$ و خطوط) به HTML ویرایشگر غنی —
 * هنگام بارگذاری داده‌های قبلی در ویرایشگر استفاده می‌شود.
 */
export function plainTextToRichHtml(text: string): string {
  const t = (text ?? "").replace(/\r\n?/g, "\n");
  if (!t.trim()) return "<p></p>";
  const blocks = t.split(/\n{2,}/);
  const html = blocks
    .map((block) => {
      const segs = parseMathSegments(block);
      const inner = segs
        .map((s) =>
          s.type === "text"
            ? escapeHtmlText(s.value).replace(/\n/g, "<br>")
            : mathSpanHtml(s.latex, s.type === "display", {
                font: s.font,
                size: s.size,
              }),
        )
        .join("");
      return `<p>${inner}</p>`;
    })
    .join("");
  return html || "<p></p>";
}

/* ————————————————————————— اعتبارسنجی سمت سرور ————————————————————————— */

export interface RichTextParseOk {
  ok: true;
  value: string;
}
export interface RichTextParseErr {
  ok: false;
  error: string;
}
export type RichTextParseResult = RichTextParseOk | RichTextParseErr;

export interface RichTextParseOptions {
  /** نام فارسی فیلد برای پیام خطا */
  field: string;
  /** حداکثر طول «متن» (بدون کدهای HTML) */
  max: number;
  /** حداقل طول متن (فقط وقتی مقدار غیرخالی است) */
  min?: number;
  /** آیا فیلد الزامی است؟ */
  required?: boolean;
}

/**
 * خواندن و اعتبارسنجی یک فیلد متن غنی از بدنه‌ی درخواست:
 *  ۱) مقدار خالی → رشته‌ی خالی (یا خطای الزامی بودن)
 *  ۲) متن بدون تگ HTML → همان متن، دست‌نخورده (داده‌ی قدیمی)
 *  ۳) HTML → پاک‌سازی امن + شمارش طول روی «متن» (نه کدها)
 *
 * توجه: برخلاف رفتار قدیمی slice()، HTML هرگز بریده نمی‌شود (بریدن وسط
 * تگ ساختار را می‌شکند)؛ عبور از سقف با خطای ۴۰۰ پاسخ داده می‌شود.
 */
export function parseRichText(
  raw: unknown,
  opts: RichTextParseOptions,
): RichTextParseResult {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) {
    if (opts.required) {
      return { ok: false, error: `${opts.field} الزامی است.` };
    }
    return { ok: true, value: "" };
  }
  // سقف امن روی ورودی خام (جلوگیری از بار سنگین پاک‌سازی)
  const rawCap = Math.max(20_000, opts.max * 30);
  if (v.length > rawCap) {
    return {
      ok: false,
      error: `${opts.field} بیش از حد مجاز طولانی است.`,
    };
  }
  const isHtml = looksLikeRichHtml(v);
  const clean = isHtml ? sanitizeRichHtml(v) : v;
  const plain = (isHtml ? richHtmlToPlainText(clean) : v).replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  // An image-only answer is legitimate; an empty paragraph or stripped script is not.
  if (!plain && !(isHtml && /<img\b[^>]*\bsrc="[^"]+"/i.test(clean))) {
    if (opts.required || (opts.min ?? 0) > 0) return { ok: false, error: `${opts.field} الزامی است.` };
    return { ok: true, value: "" };
  }
  // شمارش طول با کدپوینت یونیکد — هم‌ارز شمارش ویرایشگر (پشتیبانی کامل UTF-8)
  const plainLen = codePointLength(plain);
  if (opts.min != null && plainLen > 0 && plainLen < opts.min) {
    return {
      ok: false,
      error: `${opts.field} باید حداقل ${faDigits(opts.min)} نویسه باشد.`,
    };
  }
  if (plainLen > opts.max) {
    return {
      ok: false,
      error: `${opts.field} حداکثر ${faDigits(opts.max)} نویسه می‌تواند داشته باشد (شمارش بدون کدهای قالب‌بندی).`,
    };
  }
  return { ok: true, value: clean };
}

/* ————————————————————————— متن‌های سایتِ غنی ————————————————————————— */

/**
 * جایگاه‌های متن سایت که با ویرایشگر غنی ویرایش می‌شوند (بقیه‌ی
 * جایگاه‌ها متن کوتاه‌اند و همان ویرایشگر ساده/مدادی را دارند).
 */
export const RICH_SITE_TEXT_KEYS: readonly string[] = [
  "hero.description",
  "footer.description",
  "enrollTerms.body",
];

export function isRichSiteTextKey(key: string | null | undefined): boolean {
  if (!key) return false;
  return (RICH_SITE_TEXT_KEYS as readonly string[]).includes(key);
}
