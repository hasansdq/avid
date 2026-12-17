/**
 * تبدیل OMML (زبان ریاضی Microsoft Word — Office Math Markup Language) به LaTeX.
 *
 * هنگام کپی از Word، کلیپ‌بورد HTML حاوی عناصر m:oMath / m:oMathPara است؛
 * این ماژول درخت تجزیه‌شده را به LaTeX تبدیل می‌کند.
 *
 * خالص و بدون وابستگی به DOM — با ساختار MEl (تولید‌شده از DOM یا تست).
 */

import { escapeLatexText, UNICODE_SYMBOLS } from "./symbols";
import { linearToLatex } from "./unicode-to-latex";

/** گرِه عمومی درخت (تطبیق‌یافته با Element در DOM) */
export interface MEl {
  /** نام تگ کوچک‌شده بدون پیشوند (مثل oMath، f، sSup، r) */
  tag: string;
  attrs: Record<string, string>;
  children: MNode[];
}

export type MNode = MEl | { text: string };

export const isEl = (n: MNode): n is MEl =>
  typeof n === "object" && n !== null && "tag" in n;

/** متن کامل درخت (بازگشتی) — برای m:t که خودش عنصر است */
export function deepText(n: MNode): string {
  if (!isEl(n)) return n.text;
  return n.children.map(deepText).join("");
}

/** فرزندان عنصر با تگ مشخص */
function kids(el: MEl, tag: string): MEl[] {
  return el.children.filter((c): c is MEl => isEl(c) && c.tag === tag);
}
/** اولین فرزند عنصر با تگ مشخص */
function kid(el: MEl, tag: string): MEl | null {
  return kids(el, tag)[0] ?? null;
}
/** متن اجرا (m:r → چسباندن همه‌ی m:t ها) */
function runText(el: MEl): string {
  return kids(el, "t").map(deepText).join("");
}
/** تبدیل همه‌ی فرزندان */
function convChildren(el: MEl): string {
  return el.children.map((c) => convNode(c)).join("");
}

/** محتوای آرگومان (مثل m:e / m:num / m:den) */
function arg(el: MEl, tag: string): string {
  const a = kid(el, tag);
  return a ? convChildren(a).trim() : "";
}

/** خواندن m:chr (نویسه‌ی عملگر nary و…) — مقدار در ویژگی m:val یا متن گره */
function chrOf(el: MEl, fallback: string): string {
  const c = kid(el, "chr");
  if (!c) return fallback;
  return (c.attrs && (c.attrs.val || c.attrs["m:val"])) || runText(c).trim() || fallback;
}

const NARY_MAP: Record<string, string> = {
  "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint",
  "∑": "\\sum", "Ʃ": "\\sum", "∏": "\\prod",
};

const ACCENT_MAP: Record<string, string> = {
  "̂": "\\hat", "ˆ": "\\hat",
  "⃗": "\\vec", "→": "\\vec",
  "˙": "\\dot", "¨": "\\ddot",
  "˜": "\\tilde", "~": "\\tilde",
  "¯": "\\bar", "ˉ": "\\bar", "‾": "\\bar",
  "⏞": "\\overbrace", "⏟": "\\underbrace",
  "→\u20d7": "\\vec",
};

/** نگاشت نام توابع Word به دستور LaTeX */
const FUNC_MAP: Record<string, string> = {
  sin: "\\sin", cos: "\\cos", tan: "\\tan", cot: "\\cot", sec: "\\sec", csc: "\\csc",
  arcsin: "\\arcsin", arccos: "\\arccos", arctan: "\\arctan",
  sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", coth: "\\coth",
  ln: "\\ln", log: "\\log", lg: "\\lg", exp: "\\exp",
  lim: "\\lim", max: "\\max", min: "\\min", det: "\\det", gcd: "\\gcd",
};

/** متن اجرای Word → LaTeX (escape + بسته‌بندی متن/فارسی در \text) */
function runToLatex(el: MEl): string {
  const raw = runText(el);
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return " ";
  // اجرای متن عادی (m:nor) → متن صاف
  if (kid(el, "nor") !== null) {
    return `\\text{${escapeLatexText(trimmed)}}`;
  }
  // فارسی/عربی → \text
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return `\\text{${escapeLatexText(trimmed)}}`;
  }
  // نام تابع
  if (FUNC_MAP[trimmed]) return FUNC_MAP[trimmed];
  // کلمه/عبارت چندکلمه‌ای انگلیسی → \text
  if (/^[A-Za-z]{3,}$/.test(trimmed) || /^[A-Za-z]{2,}(\s+[A-Za-z]{2,})+$/.test(trimmed)) {
    return `\\text{${escapeLatexText(trimmed)}}`;
  }
  // درجه
  if (trimmed === "°") return "^{\\circ}";
  // متن خطی حاوی نشانه‌ی ریاضی (مثل 3^2 یا sin(30°) در اجرای ورد) → تبدیل‌گر خطی
  if (/[√∛∜²³¹⁰⁴-⁹⁺⁻⁰₀-₉½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞^]/.test(raw) && !/[\\{}]/.test(raw)) {
    const linear = linearToLatex(raw);
    if (linear) return linear;
  }
  // نمادهای یونیکد تک‌نویسه‌ای → دستور LaTeX؛ بقیه escape
  let out = "";
  for (const ch of raw) {
    const mapped = UNICODE_SYMBOLS[ch];
    out += mapped ? ` ${mapped} ` : escapeLatexText(ch);
  }
  return out;
}

/** تبدیل یک گره OMML به LaTeX */
export function convNode(node: MNode): string {
  if (!isEl(node)) return node.text;
  const el = node;
  switch (el.tag) {
    case "omath":
    case "omathpara":
      return convChildren(el);
    case "r":
      return runToLatex(el);
    case "f": {
      // کسر — m:num / m:den
      return `\\frac{${arg(el, "num")}}{${arg(el, "den")}}`;
    }
    case "rad": {
      // رادیکال — m:deg اختیاری + m:e
      const deg = arg(el, "deg").trim();
      const e = arg(el, "e");
      return deg && deg !== "2" ? `\\sqrt[${deg}]{${e}}` : `\\sqrt{${e}}`;
    }
    case "ssup":
      return `${arg(el, "e")}^{${arg(el, "sup")}}`;
    case "ssub":
      return `${arg(el, "e")}_{${arg(el, "sub")}}`;
    case "ssubsup":
      return `${arg(el, "e")}_{${arg(el, "sub")}}^{${arg(el, "sup")}}`;
    case "spre": {
      // پیش‌اندیس/پیش‌توان — {}^{sup}_{sub}base
      const base = arg(el, "e");
      return `{}^{${arg(el, "sup")}}_{${arg(el, "sub")}}${base}`;
    }
    case "d": {
      // جداکننده‌ها — m:begChr/m:sepChr/m:endChr (پیش‌فرض پرانتز)
      const beg = chrOf(el, "(");
      const end = chrOf(el, ")");
      const sep = chrOf(el, "|");
      const parts = kids(el, "e").map((e) => convChildren(e).trim());
      const begL = beg === "(" ? "\\left(" : `\\left${beg === "." || beg === "" ? "." : beg}`;
      const endL = end === ")" ? "\\right)" : `\\right${end === "." || end === "" ? "." : end}`;
      if (parts.length <= 1) {
        return `${begL}${parts[0] ?? ""}${endL}`;
      }
      return `${begL}${parts.join(` \\middle${sep === "|" ? "|" : sep} `)}${endL}`;
    }
    case "nary": {
      // عملگر nتایی — ∑ ∫ ∏ …
      const chr = chrOf(el, "∫");
      const op = NARY_MAP[chr] ?? `\\mathop{\\text{${escapeLatexText(chr)}}}`;
      const subHide = kid(el, "subhide") !== null;
      const supHide = kid(el, "suphide") !== null;
      const sub = subHide ? "" : `_{${arg(el, "sub")}}`;
      const sup = supHide ? "" : `^{${arg(el, "sup")}}`;
      const e = arg(el, "e");
      return `${op}${sub}${sup}${e ? ` ${e}` : ""}`;
    }
    case "func": {
      const nameEl = kid(el, "fname");
      const fname = nameEl ? convChildren(nameEl).trim() : "";
      const e = arg(el, "e");
      const cmd = FUNC_MAP[fname];
      if (cmd) return `${cmd}\\left(${e}\\right)`;
      return `\\mathop{\\text{${escapeLatexText(fname || "f")}}}\\left(${e}\\right)`;
    }
    case "fname":
      return convChildren(el);
    case "limlow": {
      // زیرنویس (مثل lim)
      const base = arg(el, "e");
      const lim = arg(el, "lim");
      if (base === "lim" || base.includes("lim")) return `\\lim_{${lim}}`;
      return `\\underset{${lim}}{${base}}`;
    }
    case "limupp": {
      return `\\overset{${arg(el, "lim")}}{${arg(el, "e")}}`;
    }
    case "bar": {
      const posEl = kid(el, "pos");
      const posVal = posEl
        ? (posEl.attrs && (posEl.attrs.val || posEl.attrs["m:val"])) || deepText(posEl)
        : "";
      return posVal.includes("bot")
        ? `\\underline{${arg(el, "e")}}`
        : `\\overline{${arg(el, "e")}}`;
    }
    case "acc": {
      const chr = chrOf(el, "̂");
      const acc = ACCENT_MAP[chr] ?? "\\hat";
      return `${acc}{${arg(el, "e")}}`;
    }
    case "groupchr": {
      return `\\underbrace{${arg(el, "e")}}`;
    }
    case "m": {
      // ماتریس — m:mr* → m:e
      const rows = kids(el, "mr").map((mr) =>
        kids(mr, "e").map((e) => convChildren(e).trim()).join(" & "),
      );
      return `\\begin{matrix}${rows.join(" \\\\ ")}\\end{matrix}`;
    }
    case "eqarr": {
      // دستگاه معادلات
      const rows = kids(el, "e").map((e) => convChildren(e).trim());
      return `\\begin{aligned}${rows.join(" \\\\ ")}\\end{aligned}`;
    }
    case "phant":
      return `\\phantom{${arg(el, "e")}}`;
    case "box":
      return convChildren(el);
    case "borderbox":
      return `\\boxed{${arg(el, "e")}}`;
    // فراداده — نادیده گرفته می‌شوند
    case "rpr":
    case "ctrlpr":
    case "argpr":
    case "deg":
    case "mrpr":
    case "mpr":
    case "nor":
    case "sty":
    case "chr":
    case "pos":
    case "vertalign":
    case "grow":
    case "shp":
    case "scr":
    case "aln":
    case "suphide":
    case "subhide":
    case "transp":
    case "zeroAsc":
    case "zeroDesc":
    case "brk":
    case "alnAt":
    case "maxDist":
      return "";
    default:
      // عنصر ناشناخته — فرزندانش
      return convChildren(el);
  }
}

/** نقطه‌ی ورود: تبدیل کل oMath */
export function ommlToLatex(el: MEl): string {
  return convNode(el).trim();
}

/** ساخت MEl برای تست/ابزار */
export function makeEl(
  tag: string,
  children: MNode[] = [],
  attrs: Record<string, string> = {},
): MEl {
  return { tag, attrs, children };
}
export const makeText = (text: string): MNode => ({ text });
