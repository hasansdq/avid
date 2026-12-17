/**
 * خط لوله‌ی Paste — تحلیل کلیپ‌بورد و تبدیل فرمول‌های ریاضی.
 *
 * منابع پشتیبانی‌شده:
 *  1. HTML حاوی OMML ورد (m:oMath / m:oMathPara) → LaTeX
 *  2. HTML حاوی MathML (<math>) → LaTeX
 *  3. متن ساده حاوی جداکننده‌های $…$ / \(…\) / $$…$$ / \[…\] → عبور مستقیم
 *  4. متن خطی (UnicodeMath ساده: 3^2، √25، sin(30°)، …) → تبدیل با تشخیص هوشمند
 *
 * امنیت: محتوای HTML هرگز مستقیم درج نمی‌شود؛ فقط متن استخراج‌شده و LaTeX
 * تبدیل‌شده (که توسط KaTeX با trust:false رندر می‌شود) وارد می‌شود.
 */

import type { MEl, MNode } from "./omml-to-latex";
import { convNode as ommlConvNode, isEl } from "./omml-to-latex";
import { conv as mathmlConv, isMathmlElement } from "./mathml-to-latex";
import {
  analyzePlainText,
  applyCandidates,
  type MathCandidate,
} from "./unicode-to-latex";
import { faToLatinDigits } from "./persian";

export type PasteOutcome =
  | { action: "plain" }
  | { action: "insert"; text: string; converted: number }
  | {
      action: "confirm";
      text: string;
      candidates: MathCandidate[];
    };

/* ———— تبدیل DOM به ساختار MEl مشترک ———— */

function domToMEl(el: Element): MEl {
  const children: MNode[] = [];
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3 /* TEXT_NODE */) {
      children.push({ text: n.textContent ?? "" });
    } else if (n.nodeType === 1 /* ELEMENT_NODE */) {
      children.push(domToMEl(n as Element));
    }
  });
  const attrs: Record<string, string> = {};
  // در HTML پارس‌شده، m:val به‌صورت ویژگی «m:val» در می‌آید
  if (el.attributes) {
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      attrs[a.name] = a.value;
      if (a.name.includes(":")) {
        const short = a.name.split(":").pop() ?? a.name;
        if (!(short in attrs)) attrs[short] = a.value;
      }
    }
  }
  return { tag: el.tagName.toLowerCase(), attrs, children };
}

/** حذف پیشوند m: / w: از نام تگ (در HTML پارس‌شده باقی می‌ماند) */
function stripNs(tag: string): string {
  const i = tag.indexOf(":");
  return i >= 0 ? tag.slice(i + 1) : tag;
}

const OMATH_TAGS = new Set(["omath", "omathpara"]);

function isOmathEl(el: Element): boolean {
  return OMATH_TAGS.has(stripNs(el.tagName.toLowerCase()));
}
function isMathTag(el: Element): boolean {
  return el.tagName.toLowerCase() === "math";
}

/* ———— استخراج متن + فرمول از HTML ———— */

const BLOCK_TAGS = new Set(["p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "blockquote", "pre"]);
const SKIP_TAGS = new Set(["script", "style", "head", "meta", "link", "title", "noscript", "iframe", "img", "svg", "o:p"]);

function normalizeText(t: string): string {
  return t.replace(/\u00a0/g, " ").replace(/[\t\r]+/g, " ");
}

function elementToText(el: Element): string {
  const tag = stripNs(el.tagName.toLowerCase());
  if (SKIP_TAGS.has(tag)) return "";
  if (isOmathEl(el)) {
    const m = fixNamespaces(domToMEl(el));
    const latex = ommlConvNode(m).trim();
    if (!latex) return `[فرمول نیازمند بازبینی: ${el.textContent?.trim() || el.outerHTML}]`;
    const isPara = tag === "omathpara";
    return isPara ? `\n$$${latex}$$\n` : `$${latex}$`;
  }
  if (isMathTag(el)) {
    const m = domToMEl(el);
    const latex = mathmlConv(m).trim();
    return latex ? `$${latex}$` : `[فرمول نیازمند بازبینی: ${el.textContent?.trim() || el.outerHTML}]`;
  }
  let out = "";
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      out += normalizeText(n.textContent ?? "");
    } else if (n.nodeType === 1) {
      const child = n as Element;
      const childTag = stripNs(child.tagName.toLowerCase());
      const piece = elementToText(child);
      if (childTag === "br") out += "\n";
      else if (childTag === "td" || childTag === "th") out += (out && !out.endsWith("\n") ? " " : "") + piece + " ";
      else {
        out += piece;
        if (BLOCK_TAGS.has(childTag)) out += "\n";
      }
    }
  });
  return out;
}

/** حذف پیشوند namespace از کل درخت (m:f → f) */
function fixNamespaces(el: MEl): MEl {
  return {
    tag: stripNs(el.tag),
    attrs: el.attrs,
    children: el.children.map((c) => (isEl(c) ? fixNamespaces(c) : c)),
  };
}

function cleanupExtracted(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/ {2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** آیا HTML پشتیبانی‌شده است؟ (شامل OMML یا MathML) */
export function htmlHasMath(html: string): boolean {
  if (!html) return false;
  return /<\s*m:oMath|<\s*oMath|<\s*math[\s>]/i.test(html);
}

/**
 * تبدیل یک عنصر DOM فرمول (OMML ورد یا MathML) به LaTeX —
 * برای ویرایشگر متن غنی (تبدیل فرمول هنگام Paste از Word).
 */
export function elementMathToLatex(
  el: Element,
): { latex: string; display: boolean } | null {
  try {
    if (isOmathEl(el)) {
      const m = fixNamespaces(domToMEl(el));
      const latex = ommlConvNode(m).trim();
      return latex
        ? { latex, display: stripNs(el.tagName.toLowerCase()) === "omathpara" }
        : null;
    }
    if (isMathTag(el)) {
      const latex = mathmlConv(domToMEl(el)).trim();
      return latex
        ? { latex, display: (el.getAttribute("display") ?? "") === "block" }
        : null;
    }
  } catch {
    return null;
  }
  return null;
}

/* ———— نرمال‌سازی جداکننده‌های لاتک در متن ساده ———— */

function normalizeLatexDelimiters(text: string): string {
  let s = text;
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `\n$$${String(inner).trim()}$$\n`);
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${String(inner).trim()}$`);
  return s;
}

function looksLikeLatexDelimited(text: string): boolean {
  return (
    /\$[^$\n]+\$/.test(text) ||
    /\$\$[\s\S]+\$\$/.test(text) ||
    /\\\([\s\S]*?\\\)/.test(text) ||
    /\\\[[\s\S]*?\\\]/.test(text)
  );
}

/* ———— نقطه‌ی ورود ———— */

const MAX_PASTE = 100_000;

export function processPaste(plain: string, html: string | null): PasteOutcome {
  if (typeof DOMParser === "undefined") return { action: "plain" };
  const plainText = plain ?? "";
  const htmlText = html ?? "";

  if (plainText.length > MAX_PASTE && !htmlText) return { action: "plain" };

  // ۱) HTML حاوی OMML/MathML
  if (htmlText && htmlHasMath(htmlText)) {
    try {
      const doc = new DOMParser().parseFromString(htmlText, "text/html");
      const body = doc.body;
      if (body && (body.querySelector("math") || Array.from(body.querySelectorAll("*")).some(isOmathEl))) {
        const extracted = cleanupExtracted(elementToText(body));
        if (extracted) {
          const converted = (extracted.match(/\$\$?[^\n$]/g) ?? []).length;
          return { action: "insert", text: extracted, converted };
        }
      }
    } catch {
      // HTML خراب → ادامه با متن ساده
    }
  }

  // ۲) متن ساده
  if (!plainText.trim()) return { action: "plain" };
  if (plainText.length > MAX_PASTE) return { action: "plain" };

  // ۲-الف) جداکننده‌های لاتک از قبل موجود → نرمال‌سازی و عبور
  if (looksLikeLatexDelimited(plainText)) {
    return { action: "insert", text: normalizeLatexDelimiters(plainText), converted: 0 };
  }

  // ۲-ب) تحلیل خطی
  const result = analyzePlainText(plainText);
  if (!result.candidates.length) return { action: "plain" };
  if (!result.hasAmbiguous) {
    const text = applyCandidates(plainText, result.candidates, result.candidates.map(() => true));
    return { action: "insert", text, converted: result.candidates.length };
  }
  return { action: "confirm", text: plainText, candidates: result.candidates };
}

/** ساخت متن نهایی پس از تأیید کاربر (دیالوگ تبدیل) */
export function buildConfirmedText(
  text: string,
  candidates: MathCandidate[],
  flags: boolean[],
): string {
  return applyCandidates(text, candidates, flags);
}

/** نرمال‌سازی ارقام برای مقایسه/ذخیره — عمومی برای استفاده‌های دیگر */
export { faToLatinDigits };
