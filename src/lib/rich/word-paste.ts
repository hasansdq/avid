/**
 * پاک‌سازی HTML چسبانده‌شده (به‌ویژه Microsoft Word) برای ویرایشگر غنی.
 *
 * اجرا در مرورگر (DOMParser) هنگام Paste:
 *  ۱) فرمول‌های OMML ورد (m:oMath / m:oMathPara) و MathML → برگه‌ی فرمول
 *  ۲) تیترهای Word (p.MsoHeading1..6) → h1..h6
 *  ۳) حذف زباله‌های Word: کامنت‌های شرطی، <xml>، <style>، mso-* (با
 *     لیست‌سفید استایل)، بسته‌بندی‌های <o:p>، پاراگراف‌های خالی
 *  ۴) حفظ ساختار استاندارد: تیترها، پاراگراف‌ها، جداول، لیست‌ها، رنگ‌ها،
 *     توان/اندیس (<sup>/<sub>)، توپر/مورب/زیرخط
 *  ۵) متن‌های $…$ / $$…$$ داخل HTML هم به برگه‌ی فرمول تبدیل می‌شوند
 *  ۶) در پایان sanitizeRichHtml (لیست‌سفید کامل) اجرا می‌شود
 *
 * فقط در کلاینت استفاده می‌شود (وابسته به DOMParser).
 */

import { elementMathToLatex } from "@/lib/math/paste";
import { analyzePlainText, applyCandidates } from "@/lib/math/unicode-to-latex";
import { scanMath } from "@/lib/math/segments";
import {
  normalizeMathFont,
  normalizeMathSize,
  type MathFontKey,
} from "@/lib/math/style";
import { sanitizeRichHtml } from "./rich-html";

/** سقف حجم HTML ورودی Paste (جلوگیری از قفل شدن مرورگر) */
const MAX_PASTE_HTML = 400_000;

const JUNK_TAGS = new Set([
  "script", "style", "meta", "link", "title", "head", "noscript",
  "iframe", "object", "embed", "xml", "form", "input", "button",
  "select", "textarea", "canvas", "svg", "video", "audio", "source",
]);

function stripNs(tag: string): string {
  const i = tag.indexOf(":");
  return i >= 0 ? tag.slice(i + 1) : tag;
}

/** آیا نام تگ، فرمول OMML ورد است؟ (با یا بدون پیشوند m:) */
function isOmathTag(tag: string): boolean {
  const t = stripNs(tag);
  return t === "omath" || t === "omathpara";
}

/** ساخت برگه‌ی فرمول جایگزین برای OMML/MathML */
function makeMathSpan(
  doc: Document,
  latex: string,
  display: boolean,
  style?: { font?: MathFontKey | null; size?: number | null },
): HTMLElement {
  const span = doc.createElement("span");
  span.setAttribute("data-math", "1");
  span.setAttribute("data-display", display ? "1" : "0");
  const font = normalizeMathFont(style?.font);
  const size = normalizeMathSize(style?.size);
  if (font) span.setAttribute("data-font", font);
  if (size) span.setAttribute("data-size", String(size));
  span.textContent = latex;
  return span;
}

/** تبدیل $…$ / $$…$$ در گره‌های متنی به برگه‌ی فرمول */
function convertDollarMath(doc: Document, root: Element): void {
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const t = node as Text;
    if (!t.parentElement?.closest("code, pre, script, style, span[data-math], sup, sub, a") && t.nodeValue?.trim()) {
      targets.push(t);
    }
    node = walker.nextNode();
  }
  for (const textNode of targets) {
    const raw = textNode.nodeValue ?? "";
    const candidates = analyzePlainText(raw).candidates;
    const value = scanMath(raw).length ? raw : applyCandidates(raw, candidates, candidates.map(c => !c.ambiguous));
    const spans = scanMath(value);
    if (!spans.length) continue;
    const frag = doc.createDocumentFragment();
    let pos = 0;
    for (const s of spans) {
      if (s.start > pos) {
        frag.appendChild(doc.createTextNode(value.slice(pos, s.start)));
      }
      frag.appendChild(makeMathSpan(doc, s.latex, s.display, { font: s.font, size: s.size }));
      pos = s.end;
    }
    if (pos < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(pos)));
    }
    textNode.replaceWith(frag);
  }
}

/** آیا عنصر «خالی» است؟ (فقط فاصله/nbsp — بدون تصویر/جدول/فرمول) */
function isBlankElement(el: Element): boolean {
  if (el.querySelector("img, table, hr, span[data-math]")) return false;
  return !(el.textContent ?? "").replace(/[\u00a0\s]/g, "").length;
}

/**
 * پاک‌سازی HTML چسبانده‌شده — خروجی امن و آماده‌ی درج در ویرایشگر.
 * خروجی خالی یعنی محتوا قابل قبول نبود (فراخواننده باید متن ساده را درج کند).
 */
export function cleanPastedHtml(html: string): string {
  if (!html) return "";
  if (html.length > MAX_PASTE_HTML) return "";
  if (typeof DOMParser === "undefined") return sanitizeRichHtml(html);

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch {
    return sanitizeRichHtml(html);
  }
  const body = doc.body;
  if (!body) return sanitizeRichHtml(html);

  /* ———— ۱) فرمول‌ها: ابتدا oMathPara (والد)، سپس oMath ———— */
  const all = Array.from(body.querySelectorAll("*"));
  for (const el of all) {
    if (!el.isConnected) continue; // جایگزین‌شده در مراحل قبل
    const tag = el.tagName.toLowerCase();
    if (tag !== "math" && !isOmathTag(tag)) continue;
    // oMath داخلیِ oMathPara قبلاً جایگزین شده و isConnected=false دارد
    const converted = elementMathToLatex(el);
    if (converted) {
      el.replaceWith(makeMathSpan(doc, converted.latex, converted.display));
    } else {
      const fallback = doc.createElement("span");
      fallback.textContent = `[فرمول نیازمند بازبینی: ${el.textContent?.trim() || el.outerHTML}]`;
      el.replaceWith(fallback);
    }
  }

  /* ———— ۲) تیترهای Word: p.MsoHeadingN → hN ———— */
  for (const el of Array.from(body.querySelectorAll("p"))) {
    const cls = el.getAttribute("class") ?? "";
    const m = /MsoHeading\s*([1-6])/i.exec(cls);
    if (!m) continue;
    const heading = doc.createElement(`h${m[1]}`);
    heading.setAttribute("dir", el.getAttribute("dir") ?? "rtl");
    while (el.firstChild) heading.appendChild(el.firstChild);
    el.replaceWith(heading);
  }

  /* ———— ۳) حذف زباله‌ها + بازکردن بسته‌بندی‌ها ———— */
  for (const el of Array.from(body.querySelectorAll("*"))) {
    if (!el.isConnected) continue;
    const tag = el.tagName.toLowerCase();
    const stripped = stripNs(tag);
    if (JUNK_TAGS.has(tag) || JUNK_TAGS.has(stripped)) {
      el.remove();
      continue;
    }
    // بسته‌بندی‌های Word: o:p و v:span و… → فقط محتوا
    if (tag !== stripped && stripped === "p") {
      const frag = doc.createDocumentFragment();
      while (el.firstChild) frag.appendChild(el.firstChild);
      el.replaceWith(frag);
    }
  }

  /* Word often uses span style rather than semantic tags. */
  for (const el of Array.from(body.querySelectorAll<HTMLElement>("[style]"))) {
    if (!el.isConnected || el.closest("span[data-math]")) continue;
    const tags: string[] = [];
    const weight = el.style.fontWeight;
    if (weight === "bold" || Number(weight) >= 600) tags.push("strong");
    if (/italic|oblique/i.test(el.style.fontStyle)) tags.push("em");
    const decoration = `${el.style.textDecoration} ${el.style.textDecorationLine}`;
    if (decoration.includes("underline")) tags.push("u");
    if (decoration.includes("line-through")) tags.push("s");
    if (el.style.verticalAlign === "super") tags.push("sup");
    if (el.style.verticalAlign === "sub") tags.push("sub");
    // Only wrap inline spans; block-level inherited marks are retained via safe CSS.
    if (el.tagName.toLowerCase() === "span" || el.tagName.toLowerCase() === "font") {
      for (const tag of tags) {
        const mark = doc.createElement(tag);
        while (el.firstChild) mark.appendChild(el.firstChild);
        el.appendChild(mark);
      }
    }
  }

  /* ———— ۴) پاراگراف‌های خالیِ Word ———— */
  for (const el of Array.from(body.querySelectorAll("p, div"))) {
    if (el.isConnected && isBlankElement(el)) el.remove();
  }

  /* ———— ۵) $…$ در متن → برگه‌ی فرمول ———— */
  convertDollarMath(doc, body);

  /* ———— ۶) پاک‌سازی نهایی با لیست‌سفید ———— */
  return sanitizeRichHtml(body.innerHTML);
}
