/**
 * تبدیل MathML (presentation) به LaTeX — برای Paste از ابزارهایی که
 * MathML در کلیپ‌بورد HTML قرار می‌دهند (مثلاً برخی سایت‌ها و نرم‌افزارها).
 *
 * خالص و بدون DOM — روی ساختار MEl (مشترک با omml-to-latex) کار می‌کند.
 */

import { escapeLatexText, UNICODE_SYMBOLS } from "./symbols";
import { convNode as ommlConvNode, deepText, isEl, type MEl, type MNode } from "./omml-to-latex";

const MATHML_TAGS = new Set([
  "math", "mrow", "mi", "mn", "mo", "mtext", "ms", "mspace",
  "mfrac", "msqrt", "mroot", "msup", "msub", "msubsup",
  "munder", "mover", "munderover", "mmultiscripts", "mprescripts",
  "mtable", "mtr", "mtd", "mfenced", "mstyle", "mpadded", "mphantom",
  "menclose", "mscarry", "mlabeledtr", "maction", "semantics", "annotation",
  "annotation-xml", "maligngroup", "malignmark",
]);

/** آیا عنصر MathML است؟ (برای تشخیص هنگام Paste) */
export function isMathmlElement(el: MEl): boolean {
  return MATHML_TAGS.has(el.tag);
}

const FUNC_MAP: Record<string, string> = {
  sin: "\\sin", cos: "\\cos", tan: "\\tan", cot: "\\cot", sec: "\\sec", csc: "\\csc",
  arcsin: "\\arcsin", arccos: "\\arccos", arctan: "\\arctan",
  sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", coth: "\\coth",
  ln: "\\ln", log: "\\log", lg: "\\lg", exp: "\\exp",
  lim: "\\lim", max: "\\max", min: "\\min", det: "\\det", gcd: "\\gcd",
};

const MO_MAP: Record<string, string> = {
  ...UNICODE_SYMBOLS,
  "(": "\\left(", ")": "\\right)",
  "[": "\\left[", "]": "\\right]",
  "{": "\\left\\{", "}": "\\right\\}",
  "|": "\\middle|",
  "&ApplyFunction;": "", "\u2061": "", "\u2062": "", "\u2063": "", "\u2064": "",
  "∗": "\\ast", "−": "-", "–": "-", "’": "'",
};

/** نویسه‌های نامرئی و کاراکترهای جایگزین MathML */
const INVISIBLE = new Set(["\u2061", "\u2062", "\u2063", "\u2064", "⁢", "⁡", "⁣", ""]);

function kidsOf(el: MEl): MEl[] {
  return el.children.filter(isEl);
}
function textOf(el: MEl): string {
  return el.children.map(deepText).join("");
}
function convAll(el: MEl): string {
  return el.children.map((c) => conv(c)).join("");
}
/** بستن mrow-مانند محتوا در براکت اگر ترکیبی از چند عبارت باشد */
function group(s: string): string {
  const t = s.trim();
  if (!t) return "{}";
  return t;
}

export function conv(node: MNode): string {
  if (!isEl(node)) return node.text;
  const el = node;
  switch (el.tag) {
    case "math":
    case "semantics":
    case "mrow":
    case "mstyle":
    case "mpadded":
    case "maligngroup": {
      // semantics → اولین فرزند غیر annotation
      if (el.tag === "semantics") {
        const first = kidsOf(el).find((k) => k.tag !== "annotation" && k.tag !== "annotation-xml");
        return first ? conv(first) : "";
      }
      return convAll(el);
    }
    case "mi": {
      const t = textOf(el).trim();
      if (!t) return "";
      if (FUNC_MAP[t]) return FUNC_MAP[t];
      if (t.length === 1) return t;
      return `\\text{${escapeLatexText(t)}}`;
    }
    case "mn": {
      const t = textOf(el).trim();
      return t || "";
    }
    case "mo": {
      const t = textOf(el).trim();
      if (INVISIBLE.has(t)) return "";
      return MO_MAP[t] ?? t;
    }
    case "mtext":
    case "ms": {
      const t = textOf(el).trim();
      return t ? `\\text{${escapeLatexText(t)}}` : "";
    }
    case "mspace":
      return " ";
    case "mfrac": {
      const [a, b] = kidsOf(el);
      const num = a ? conv(a) : "";
      const den = b ? conv(b) : "";
      const lt = el.attrs && (el.attrs.linethickness || el.attrs["linethickness"]);
      if (lt === "0") return `{${num} \\atop ${den}}`;
      return `\\frac{${group(num)}}{${group(den)}}`;
    }
    case "msqrt": {
      const inner = convAll(el);
      return `\\sqrt{${group(inner)}}`;
    }
    case "mroot": {
      const [base, idx] = kidsOf(el);
      return `\\sqrt[${idx ? conv(idx) : ""}]{${group(base ? conv(base) : "")}}`;
    }
    case "msup": {
      const [a, b] = kidsOf(el);
      return `${a ? conv(a) : ""}^{${group(b ? conv(b) : "")}}`;
    }
    case "msub": {
      const [a, b] = kidsOf(el);
      return `${a ? conv(a) : ""}_{${group(b ? conv(b) : "")}}`;
    }
    case "msubsup": {
      const [a, b, c] = kidsOf(el);
      const base = a ? conv(a) : "";
      return `${base}_{${group(b ? conv(b) : "")}}^{${group(c ? conv(c) : "")}}`;
    }
    case "munder": {
      const [a, b] = kidsOf(el);
      const base = a ? conv(a) : "";
      const under = b ? conv(b) : "";
      // sum/int با زیرنویس
      if (/^\\(sum|prod|int|iint|iiint|oint|lim)/.test(base)) {
        return `${base}_{${group(under)}}`;
      }
      if (base === "\\lim") return `\\lim_{${group(under)}}`;
      return `\\underset{${group(under)}}{${group(base)}}`;
    }
    case "mover": {
      const [a, b] = kidsOf(el);
      const base = a ? conv(a) : "";
      const over = b ? conv(b) : "";
      if (over === "⏜" || over === "^" || over === "̂") return `\\hat{${group(base)}}`;
      if (over === "→" || over === "⃗") return `\\vec{${group(base)}}`;
      if (over === "¯" || over === "‾") return `\\bar{${group(base)}}`;
      if (/^\\(sum|prod|int)/.test(base)) {
        return `${base}^{${group(over)}}`;
      }
      return `\\overset{${group(over)}}{${group(base)}}`;
    }
    case "munderover": {
      const [a, b, c] = kidsOf(el);
      const base = a ? conv(a) : "";
      return `${base}_{${group(b ? conv(b) : "")}}^{${group(c ? conv(c) : "")}}`;
    }
    case "mmultiscripts": {
      // ساده‌سازی: پایه + زیر/بالانویس‌های پسین (پیش‌نویس‌ها به‌صورت {}^{sup}_{sub}base)
      const parts = kidsOf(el);
      if (!parts.length) return "";
      const preIdx = parts.findIndex((p) => p.tag === "mprescripts");
      const post = parts.slice(1, preIdx === -1 ? parts.length : preIdx);
      let out = conv(parts[0]);
      for (let i = 0; i + 1 < post.length; i += 2) {
        out += `_{${group(conv(post[i]))}}^{${group(conv(post[i + 1]))}}`;
      }
      if (preIdx !== -1) {
        const pre = parts.slice(preIdx + 1);
        if (pre.length >= 2) {
          out = `{}^{${group(conv(pre[1]))}}_{${group(conv(pre[0]))}}` + out;
        }
      }
      return out;
    }
    case "mfenced": {
      const open = (el.attrs && (el.attrs.open || el.attrs["open"])) || "(";
      const close = (el.attrs && (el.attrs.close || el.attrs["close"])) || ")";
      const seps = ((el.attrs && (el.attrs.separators || el.attrs["separators"])) || ",").split("");
      const items = kidsOf(el).map((k) => conv(k));
      let out = `\\left${open === "." ? "." : open}`;
      items.forEach((item, idx) => {
        if (idx > 0) {
          const s = seps[Math.min(idx - 1, seps.length - 1)] ?? ",";
          out += s === "|" ? " \\middle| " : `\\text{${s}} `;
        }
        out += item;
      });
      out += `\\right${close === "." ? "." : close}`;
      return out;
    }
    case "mtable": {
      const rows = kidsOf(el).filter((r) => r.tag === "mtr" || r.tag === "mlabeledtr");
      const rowTexts = rows.map((r) =>
        kidsOf(r)
          .filter((c) => c.tag === "mtd")
          .map((c) => convAll(c).trim() || " ")
          .join(" & "),
      );
      // جدول تک‌ستونه با خط جداکننده → cases
      const allSingle = rowTexts.every((r) => !r.includes(" & "));
      if (allSingle && rowTexts.length > 1) {
        return `\\begin{cases}${rowTexts.join(" \\\\ ")}\\end{cases}`;
      }
      return `\\begin{matrix}${rowTexts.join(" \\\\ ")}\\end{matrix}`;
    }
    case "mtr":
    case "mlabeledtr":
    case "mtd":
      return convAll(el);
    case "mphantom":
      return `\\phantom{${group(convAll(el))}}`;
    case "menclose":
      return `\\boxed{${group(convAll(el))}}`;
    case "maction": {
      const first = kidsOf(el)[0];
      return first ? conv(first) : "";
    }
    case "annotation":
    case "annotation-xml":
      return "";
    default:
      return convAll(el);
  }
}

/** نقطه‌ی ورود: تبدیل عنصر math به LaTeX */
export function mathmlToLatex(el: MEl): string {
  return conv(el).trim();
}

// استفاده مجدد از تایپ‌های مشترک
export { isEl, type MEl, type MNode };
export const ommlConv = ommlConvNode;
