/**
 * تبدیل عبارات ریاضی خطی (UnicodeMath ساده / متن ساده) به LaTeX
 * + تشخیص نامزدهای ریاضی در متن ترکیبی فارسی/انگلیسی هنگام Paste.
 *
 * نمونه‌های پشتیبانی‌شده:
 *   3^2 · x^(2+3) · x_1 · 1/2 · (x+2)/(x^3) · sqrt(25) · √25 · 3²
 *   sqrt(x^2+4) · 3x^2+2x-5=0 · sin(30°) · ½ · x²+y² · H_2O · log_2(8)
 *
 * محافظت در برابر تبدیل اشتباه:
 *   تاریخ‌ها، ساعت، شماره تلفن، آدرس سایت/ایمیل، نسخه‌ها، خطوط کد.
 *
 * این ماژول خالص است (بدون DOM) و در سرور و مرورگر قابل استفاده است.
 */

import { faToLatinDigits, isFaArabicDigit } from "./persian";
import {
  LINEAR_FUNCTIONS,
  LATEX_COMMANDS,
  RADICAL_CHARS,
  SUBSCRIPT_MAP,
  SUPERSCRIPT_MAP,
  UNICODE_SYMBOLS,
  VULGAR_FRACTIONS,
} from "./symbols";

/* ————————————————— انواع ————————————————— */

export interface MathCandidate {
  /** بازه در متن اصلی (شامل خود عبارت؛ بدون فاصله‌های لبه) */
  start: number;
  end: number;
  /** متن اصلی نامزد */
  text: string;
  /** LaTeX تبدیل‌شده */
  latex: string;
  /** true = نیازمند تأیید کاربر (مبهم) */
  ambiguous: boolean;
}

export interface AnalyzeResult {
  candidates: MathCandidate[];
  hasAmbiguous: boolean;
}

/* ————————————————— توکن‌ساز خطی ————————————————— */

type TokKind =
  | "num" | "alnum" | "ident" | "func" | "op" | "group"
  | "latex" | "sup" | "sub" | "vulgar" | "radical" | "deg"
  | "sym" | "pipe" | "space";

interface Tok {
  kind: TokKind;
  text: string;
  start: number;
  end: number;
  /** فقط func: نام تابع */
  name?: string;
  /** فقط sup/sub: مقدار خطی‌شده */
  value?: string;
  /** فقط latex: نام دستور */
  cmd?: string;
  /** فقط radical: فرجه */
  deg?: number;
  /** فقط sym: معادل لاتک */
  latex?: string;
}

function matchBracket(s: string, open: number): number {
  const ch = s[open];
  const close = ch === "(" ? ")" : ch === "[" ? "]" : "}";
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === ch) depth++;
    else if (s[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function matchBrace(s: string, open: number): number {
  return matchBracket(s, open);
}

/** توکن‌سازی یک رشته‌ی خطی (base = آفست مختصات) */
export function tokenizeLinear(s: string, base = 0): Tok[] {
  const toks: Tok[] = [];
  const push = (t: Tok) => toks.push(t);
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    const start = base + i;
    if (ch === " " || ch === "\u00a0") {
      push({ kind: "space", text: " ", start, end: start + 1 });
      i++;
      continue;
    }
    // عدد (لاتین/فارسی/عربی) — با اعشار — با حروف چسبیده = alnum (مثل 2x)
    if (/[0-9]/.test(ch) || isFaArabicDigit(ch)) {
      let j = i;
      while (j < s.length && (/[0-9]/.test(s[j]) || isFaArabicDigit(s[j]))) j++;
      if (s[j] === "." && /[0-9]/.test(s[j + 1] ?? "")) {
        j++;
        while (j < s.length && /[0-9]/.test(s[j])) j++;
      }
      let k = j;
      while (k < s.length && /[a-zA-Z]/.test(s[k])) k++;
      if (k > j) {
        while (k < s.length && /[0-9a-zA-Z]/.test(s[k])) k++;
        push({ kind: "alnum", text: s.slice(i, k), start, end: base + k });
        i = k;
      } else {
        push({ kind: "num", text: s.slice(i, j), start, end: base + j });
        i = j;
      }
      continue;
    }
    // حروف لاتین — کلمه (و شاید تابع)
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
      let k = j;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      if (k > j) {
        // x1 → alnum
        push({ kind: "alnum", text: s.slice(i, k), start, end: base + k });
        i = k;
        continue;
      }
      const word = s.slice(i, j);
      if (LINEAR_FUNCTIONS[word] && s[j] === "(") {
        push({ kind: "func", text: word, name: word, start, end: base + j });
      } else {
        push({ kind: "ident", text: word, start, end: base + j });
      }
      i = j;
      continue;
    }
    // دستور LaTeX مثل \frac{..}{..}
    if (ch === "\\") {
      let j = i + 1;
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
      let k = j;
      let groups = 0;
      while (s[k] === "{" && groups < 4) {
        const close = matchBrace(s, k);
        if (close < 0) break;
        k = close + 1;
        groups++;
      }
      push({
        kind: "latex",
        text: s.slice(i, k),
        cmd: s.slice(i + 1, j),
        start,
        end: base + k,
      });
      i = k;
      continue;
    }
    // گروه پرانتزی
    if (ch === "(" || ch === "[" || ch === "{") {
      const close = matchBracket(s, i);
      if (close > i) {
        push({ kind: "group", text: s.slice(i, close + 1), start, end: base + close + 1 });
        i = close + 1;
        continue;
      }
      push({ kind: "op", text: ch, start, end: start + 1 });
      i++;
      continue;
    }
    // بالانویس / پایین‌نویس یونیکد (اجرای پیوسته)
    if (SUPERSCRIPT_MAP[ch] !== undefined) {
      let j = i;
      let v = "";
      while (j < s.length && SUPERSCRIPT_MAP[s[j]] !== undefined) {
        v += SUPERSCRIPT_MAP[s[j]];
        j++;
      }
      push({ kind: "sup", text: s.slice(i, j), value: v, start, end: base + j });
      i = j;
      continue;
    }
    if (SUBSCRIPT_MAP[ch] !== undefined) {
      let j = i;
      let v = "";
      while (j < s.length && SUBSCRIPT_MAP[s[j]] !== undefined) {
        v += SUBSCRIPT_MAP[s[j]];
        j++;
      }
      push({ kind: "sub", text: s.slice(i, j), value: v, start, end: base + j });
      i = j;
      continue;
    }
    if (VULGAR_FRACTIONS[ch] !== undefined) {
      push({ kind: "vulgar", text: ch, start, end: start + 1 });
      i++;
      continue;
    }
    if (RADICAL_CHARS[ch] !== undefined) {
      push({ kind: "radical", text: ch, deg: RADICAL_CHARS[ch], start, end: start + 1 });
      i++;
      continue;
    }
    if (ch === "°") {
      push({ kind: "deg", text: ch, start, end: start + 1 });
      i++;
      continue;
    }
    if (ch === "|") {
      push({ kind: "pipe", text: ch, start, end: start + 1 });
      i++;
      continue;
    }
    // عملگرهای دو نویسه‌ای
    const two = s.slice(i, i + 2);
    if (two === "**" || two === "<=" || two === ">=" || two === "!=" || two === "->" || two === "=>") {
      push({ kind: "op", text: two, start, end: start + 2 });
      i += 2;
      continue;
    }
    if ("+-*/^_=<>.,!'%".includes(ch)) {
      push({ kind: "op", text: ch, start, end: start + 1 });
      i++;
      continue;
    }
    if (UNICODE_SYMBOLS[ch] !== undefined) {
      push({ kind: "sym", text: ch, latex: UNICODE_SYMBOLS[ch], start, end: start + 1 });
      i++;
      continue;
    }
    i++; // نویسه‌ی ناشناخته — رد شده (داخل run نباید رخ دهد)
  }
  return toks;
}

/* ————————————————— تبدیل توکن‌ها به LaTeX ————————————————— */

function opLatex(t: Tok): string {
  switch (t.text) {
    case "<=": return "\\le";
    case ">=": return "\\ge";
    case "!=": return "\\ne";
    case "->": case "=>": return "\\to";
    case "*": return "\\times";
    case "%": return "\\%";
    default: return t.text;
  }
}

/** آیا رشته با \left( شروع و با \right) تمام می‌شود؟ (برای کسر) */
function stripOuterParens(s: string): string {
  if (s.startsWith("\\left(") && s.endsWith("\\right)") && s.length > 13) {
    return s.slice(6, -7);
  }
  return s;
}

/** تبدیل کامل یک عبارت خطی به LaTeX */
export function linearToLatex(src: string): string {
  const s = faToLatinDigits(src ?? "");
  const all = tokenizeLinear(s, 0);
  const toks = all.filter((t) => t.kind !== "space");
  if (!toks.length) return "";
  let i = 0;

  function inner(text: string): string {
    // محتوای داخل پرانتز/براکت — بدون پرانتزهای بیرونی
    return linearToLatex(text);
  }

  function parseScriptArg(): string {
    const t = toks[i];
    if (!t) return "";
    if (t.kind === "group") {
      i++;
      return inner(t.text.slice(1, -1));
    }
    if (t.kind === "num" || t.kind === "ident") {
      i++;
      return t.text;
    }
    if (t.kind === "alnum") {
      // H_2O → فقط بخش رقمی پایین‌نویس؛ حروف باقی می‌مانند (H_{2}O)
      const m = t.text.match(/^(\d+)([A-Za-z].*)$/);
      if (m) {
        toks.splice(i, 1, {
          kind: "num",
          text: m[1],
          start: t.start,
          end: t.start + m[1].length,
        }, {
          kind: "ident",
          text: m[2],
          start: t.start + m[1].length,
          end: t.end,
        });
        i++;
        return m[1];
      }
      i++;
      return t.text;
    }
    if (t.kind === "latex") {
      i++;
      return t.text;
    }
    if (t.kind === "radical") return parseAtom() ?? ""; // √ بعد از توان؟ نادر
    return "";
  }

  function parseScripts(base: string): string {
    let out = base;
    for (;;) {
      const t = toks[i];
      if (!t) break;
      if (t.kind === "sup") {
        i++;
        out += `^{${t.value}}`;
        continue;
      }
      if (t.kind === "sub") {
        i++;
        out += `_{${t.value}}`;
        continue;
      }
      if (t.kind === "deg") {
        i++;
        out += "^{\\circ}";
        continue;
      }
      if (t.kind === "op" && (t.text === "^" || t.text === "**")) {
        i++;
        const arg = parseScriptArg();
        if (arg) out += `^{${arg}}`;
        continue;
      }
      if (t.kind === "op" && t.text === "_") {
        i++;
        const arg = parseScriptArg();
        if (arg) out += `_{${arg}}`;
        continue;
      }
      break;
    }
    return out;
  }

  function parseAtom(): string | null {
    const t = toks[i];
    if (!t) return null;
    switch (t.kind) {
      case "num":
      case "alnum": {
        i++;
        return parseScripts(t.text);
      }
      case "ident": {
        i++;
        // پیشوند math. در کدها (math.sqrt → sqrt)
        if (t.text === "math" && toks[i] && toks[i].kind === "op" &&
            toks[i].text === "." && toks[i + 1] && toks[i + 1].kind === "func") {
          i++; // «.»
          return parseAtom();
        }
        // sqrt بدون پرانتز: sqrt 25 → \sqrt{25}
        if (t.text === "sqrt") {
          const a = parseAtom();
          return a ? `\\sqrt{${a}}` : "\\sqrt";
        }
        // نام تابع بدون پرانتز (مثل «log» یا «sin x») → دستور LaTeX
        const fnName = LINEAR_FUNCTIONS[t.text];
        if (fnName && fnName !== "\\sqrt") {
          return parseScripts(fnName);
        }
        return parseScripts(t.text);
      }
      case "func": {
        i++;
        const name = t.name ?? t.text;
        const fn = LINEAR_FUNCTIONS[name] ?? name;
        const scripts = parseScripts("");
        let arg = "";
        let fromGroup = false;
        const nx = toks[i];
        if (nx && nx.kind === "group") {
          i++;
          arg = inner(nx.text.slice(1, -1));
          fromGroup = true;
        } else {
          const a = parseAtom();
          arg = a ?? "";
        }
        if (name === "sqrt") return `\\sqrt{${arg}}`;
        if (name === "lim") {
          return scripts
            ? `\\lim${scripts}${arg ? " " + arg : ""}`
            : `\\lim_{${arg}}`;
        }
        return fromGroup
          ? `${fn}${scripts}\\left(${arg}\\right)`
          : `${fn}${scripts}${arg ? " " + arg : ""}`;
      }
      case "group": {
        i++;
        return parseScripts(`\\left(${inner(t.text.slice(1, -1))}\\right)`);
      }
      case "latex": {
        i++;
        return parseScripts(t.text);
      }
      case "radical": {
        i++;
        const deg = t.deg ?? 2;
        // آرگومان رادیکال: گروه یا اتم بعدی
        const nx = toks[i];
        let arg = "";
        if (nx && nx.kind === "group") {
          i++;
          arg = inner(nx.text.slice(1, -1));
        } else {
          const a = parseAtom();
          arg = a ?? "";
        }
        return parseScripts(deg === 2 ? `\\sqrt{${arg}}` : `\\sqrt[${deg}]{${arg}}`);
      }
      case "vulgar": {
        i++;
        const [n, d] = VULGAR_FRACTIONS[t.text];
        return parseScripts(`\\frac{${n}}{${d}}`);
      }
      case "sym": {
        i++;
        return parseScripts(t.latex ?? t.text);
      }
      default:
        return null;
    }
  }

  function parseTerm(): string | null {
    let left = parseAtom();
    if (left === null) return null;
    for (;;) {
      const t = toks[i];
      if (!t || t.kind !== "op" || t.text !== "/") break;
      i++;
      const right = parseAtom();
      if (right === null) break;
      left = `\\frac{${stripOuterParens(left)}}{${stripOuterParens(right)}}`;
    }
    return left;
  }

  const parts: string[] = [];
  let pipeOpen = false;
  let guard = 0;
  while (i < toks.length && guard++ < 2000) {
    const t = toks[i];
    if (t.kind === "op") {
      parts.push(opLatex(t));
      i++;
      continue;
    }
    if (t.kind === "pipe") {
      parts.push(pipeOpen ? "\\right|" : "\\left|");
      pipeOpen = !pipeOpen;
      i++;
      continue;
    }
    const term = parseTerm();
    if (term === null) {
      // توکن سرگردان — پرش برای جلوگیری از حلقه‌ی بی‌نهایت
      parts.push(t.text);
      i++;
      continue;
    }
    parts.push(term);
  }
  if (pipeOpen) parts.push("\\right|");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/* ————————————————— تشخیص نامزد در متن ترکیبی ————————————————— */

/** نشانه‌های قطعی کد — خط مربوط به‌طور کامل از تبدیل مستثنی می‌شود */
const CODE_PATTERNS: RegExp[] = [
  /;\s*$|\{|\}|=>|::|<\/?\w+>|#include|<\?|\)\s*;|&&|\|\||\+\+|--\>/,
  /\b(function|var|let|const|return|if|else|elif|for|while|switch|case|default|import|from|export|class|def|print|printf|println|console|log|cout|cin|endl|public|private|protected|static|void|int|float|double|bool|string|new|delete|typeof|null|undefined|struct|enum|try|catch|throw|lambda)\b/,
];

function isCodeLine(line: string): boolean {
  const s = line.trim();
  if (!s) return false;
  // اگر نشانه‌ی ریاضی قوی دارد (رادیکال/بالانویس/کسر یونیکد/sqrt/LaTeX) تبدیل کنیم
  const strongMath =
    /[√∛∜]/.test(s) ||
    /[²³¹⁰⁴-⁹⁺⁻]/.test(s) ||
    /[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/.test(s) ||
    /\bsqrt\s*\(/.test(s) ||
    hasLatexCommandToken(s);
  if (strongMath) return false;
  return CODE_PATTERNS.some((re) => re.test(s));
}

/** آیا خط شامل دستور LaTeX شناخته‌شده است؟ */
function hasLatexCommandToken(s: string): boolean {
  const re = /\\([a-zA-Z]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (LATEX_COMMANDS.has(m[1])) return true;
  }
  return false;
}

/** بازه‌های حفاظت‌شده (تاریخ/تلفن/لینک/ایمیل/ساعت/نسخه) — مختصات ۱:1 با متن اصلی */
const EXCLUDE_PATTERNS: RegExp[] = [
  /(?:https?:\/\/|www\.)\S+/g,
  /(?:[A-Za-z0-9-]+\.)+(?:com|ir|org|net|io|dev|app|edu|gov|co|me|info|xyz|shop|tech|online|site)(?:\/?[^\s]*)?/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?:\+98|0098|0)?9\d{9}/g,
  /\d{7,}/g,
  /\d{4}\/\d{1,2}(?:\/\d{1,2})?/g,
  /\d{1,2}\/\d{1,2}\/\d{2,4}/g,
  /\d{1,2}:\d{2}(?::\d{2})?/g,
  /\d+\.\d+\.\d+/g,
];

function protectedRanges(line: string): Array<[number, number]> {
  const norm = faToLatinDigits(line);
  const ranges: Array<[number, number]> = [];
  for (const re of EXCLUDE_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(norm)) !== null) {
      ranges.push([m.index, m.index + m[0].length]);
    }
  }
  return ranges;
}

function inProtected(ranges: Array<[number, number]>, start: number, end: number): boolean {
  return ranges.some(([a, b]) => start < b && end > a);
}

/** نویسه‌ی مجاز در اجرِ ریاضی — { } هم مجاز است تا دستورهای LaTeX کامل اجر شوند */
function isMathChar(ch: string): boolean {
  if (/[0-9a-zA-Z+\-*/^_()=[\]{}<>.!%|'°\\]/.test(ch)) return true;
  if (SUPERSCRIPT_MAP[ch] !== undefined) return true;
  if (SUBSCRIPT_MAP[ch] !== undefined) return true;
  if (VULGAR_FRACTIONS[ch] !== undefined) return true;
  if (RADICAL_CHARS[ch] !== undefined) return true;
  if (UNICODE_SYMBOLS[ch] !== undefined) return true;
  return isFaArabicDigit(ch);
}

/** اجرهای پشت‌سرهم نویسه‌های ریاضی (فاصله‌ی تکی چسباننده) */
function mathRuns(line: string): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  const n = line.length;
  let i = 0;
  while (i < n) {
    if (!isMathChar(line[i])) {
      i++;
      continue;
    }
    let j = i;
    let lastNonSpace = i;
    while (j < n) {
      const ch = line[j];
      if (isMathChar(ch)) {
        if (ch !== " ") lastNonSpace = j;
        j++;
        continue;
      }
      if ((ch === " " || ch === "\u00a0") && isMathChar(line[j + 1] ?? "") && line[j + 1] !== " ") {
        lastNonSpace = j + 1;
        j += 2;
        continue;
      }
      break;
    }
    runs.push([i, lastNonSpace + 1]);
    i = j;
  }
  return runs;
}

/** نشانه‌ی ریاضی قطعی روی توکن */
function strongSignal(t: Tok): boolean {
  switch (t.kind) {
    case "radical":
    case "sup":
    case "vulgar":
    case "func":
    case "latex":
      return true;
    case "op":
      return t.text === "^" || t.text === "**";
    case "sym": {
      const strong = new Set(
        ["\\le", "\\ge", "\\ne", "\\sum", "\\prod", "\\int", "\\iint", "\\iiint",
         "\\oint", "\\infty", "\\pi", "\\forall", "\\exists", "\\in", "\\notin",
         "\\subset", "\\subseteq", "\\cup", "\\cap", "\\emptyset", "\\partial",
         "\\nabla", "\\mathbb{R}", "\\mathbb{N}", "\\mathbb{Z}", "\\mathbb{Q}",
         "\\mathbb{C}"],
      );
      return strong.has(t.latex ?? "");
    }
    default:
      return false;
  }
}

/** نشانه‌ی مبهم */
function weakSignal(t: Tok): boolean {
  switch (t.kind) {
    case "sub":
    case "deg":
      return true;
    case "op":
      return t.text === "_" || t.text === "/";
    case "sym":
      return !strongSignal(t);
    default:
      return false;
  }
}

function absorbableTight(t: Tok): boolean {
  switch (t.kind) {
    case "num":
    case "alnum":
    case "func":
    case "group":
    case "latex":
    case "radical":
    case "vulgar":
    case "deg":
    case "sup":
    case "sub":
    case "sym":
    case "pipe":
    case "op":
      return true;
    case "ident":
      return t.text.length <= 3;
    default:
      return false;
  }
}

function absorbableSpaced(t: Tok): boolean {
  switch (t.kind) {
    case "num":
    case "alnum":
    case "func":
    case "group":
    case "latex":
    case "radical":
    case "vulgar":
    case "deg":
    case "sup":
    case "sub":
    case "sym":
    case "pipe":
      return true;
    case "op":
      return t.text !== "!" && t.text !== "," && t.text !== ".";
    case "ident":
      return t.text.length === 1;
    default:
      return false;
  }
}

/** تحلیل متن کامل و یافتن نامزدهای ریاضی (بدون تغییر متن) */
export function analyzePlainText(text: string): AnalyzeResult {
  const candidates: MathCandidate[] = [];
  if (!text || text.length > 100_000) return { candidates, hasAmbiguous: false };

  const lines = text.split("\n");
  let lineOffset = 0;
  for (const line of lines) {
    const offset = lineOffset;
    lineOffset += line.length + 1;

    if (isCodeLine(line)) continue;
    const prot = protectedRanges(line);
    if (!line.trim()) continue;

    for (const [rs, re] of mathRuns(line)) {
      if (inProtected(prot, rs, re)) continue;
      const runText = line.slice(rs, re);
      const toks = tokenizeLinear(runText, rs);

      const covered = new Set<number>();
      let candidateFound: Array<{ l: number; r: number; strong: boolean; weak: boolean }> = [];

      for (let ti = 0; ti < toks.length; ti++) {
        const t = toks[ti];
        if (t.kind === "space" || covered.has(ti)) continue;
        if (inProtected(prot, t.start, t.end)) continue;
        const isSig = strongSignal(t) || weakSignal(t);
        if (!isSig) continue;

        // گسترش دو سو
        let L = ti;
        let R = ti;
        let strong = strongSignal(t);
        let weak = !strong && weakSignal(t);
        let grow = true;
        while (grow) {
          grow = false;
          // راست
          const n1 = toks[R + 1];
          if (n1) {
            if (n1.kind === "space") {
              const n2 = toks[R + 2];
              if (n2 && n2.kind !== "space" && absorbableSpaced(n2) &&
                  !inProtected(prot, n1.start, n2.end) && !covered.has(R + 2)) {
                R += 2;
                grow = true;
              }
            } else if (absorbableTight(n1) && !inProtected(prot, n1.start, n1.end) &&
                       !covered.has(R + 1)) {
              R += 1;
              grow = true;
            }
          }
          // چپ
          const p1 = toks[L - 1];
          if (p1) {
            if (p1.kind === "space") {
              const p2 = toks[L - 2];
              if (p2 && p2.kind !== "space" && absorbableSpaced(p2) &&
                  !inProtected(prot, p2.start, p1.end) && !covered.has(L - 2)) {
                L -= 2;
                grow = true;
              }
            } else if (absorbableTight(p1) && !inProtected(prot, p1.start, p1.end) &&
                       !covered.has(L - 1)) {
              L -= 1;
              grow = true;
            }
          }
        }

        // نشانه‌های درون بازه
        for (let k = L; k <= R; k++) {
          if (strongSignal(toks[k])) strong = true;
          else if (weakSignal(toks[k])) weak = true;
        }

        // حذف نشانه‌های نگارشی از دو لبه
        while (R > L && toks[R].kind === "op" && [",", "."].includes(toks[R].text)) R--;
        while (L < R && toks[L].kind === "op" && [",", "."].includes(toks[L].text)) L++;

        const startTok = toks[L];
        const endTok = toks[R];
        if (!startTok || !endTok) continue;
        // اجرِ تک‌نویسه فقط برای کسر یونیکد (مثل ½) پذیرفته می‌شود
        if (
          endTok.end - startTok.start < 2 &&
          !(L === R && toks[L].kind === "vulgar")
        ) {
          continue;
        }

        candidateFound.push({ l: L, r: R, strong, weak });
        for (let k = L; k <= R; k++) covered.add(k);
      }

      // کسرهای ساده‌ی باقیمانده: atom/atom (با محافظت تاریخ)
      for (let ti = 1; ti < toks.length - 1; ti++) {
        if (covered.has(ti) || toks[ti].kind !== "op" || toks[ti].text !== "/") continue;
        if (inProtected(prot, toks[ti].start, toks[ti].end)) continue;
        const left = toks[ti - 1];
        const right = toks[ti + 1];
        if (!left || !right || covered.has(ti - 1) || covered.has(ti + 1)) continue;
        if (left.kind === "space" || right.kind === "space") continue;
        const okKinds: TokKind[] = ["num", "alnum", "ident", "group"];
        if (!okKinds.includes(left.kind) || !okKinds.includes(right.kind)) continue;
        if (left.kind === "ident" && left.text.length > 2) continue;
        if (right.kind === "ident" && right.text.length > 2) continue;
        if (inProtected(prot, left.start, right.end)) continue;
        // تاریخ‌های ساده مثل 3/4 مجاز اما مبهم
        candidateFound.push({ l: ti - 1, r: ti + 1, strong: false, weak: true });
        covered.add(ti - 1);
        covered.add(ti);
        covered.add(ti + 1);
      }

      for (const c of candidateFound) {
        const s = toks[c.l].start;
        const e = toks[c.r].end;
        const spanText = line.slice(s, e);
        const latex = linearToLatex(spanText);
        // اگر تبدیلی رخ نداده — رد؛ مگر اجرِ حاوی دستور LaTeX کامل باشد که
        // خودِ درون‌گذاری $...$ معنا دارد (مثل \frac{a+b}{c})
        if (
          !latex ||
          (latex === spanText.trim() && !containsLatexCommands(spanText))
        ) {
          // تبدیل اتفاقی نیفتاده — رد
          continue;
        }
        candidates.push({
          start: offset + s,
          end: offset + e,
          text: spanText,
          latex,
          ambiguous: !c.strong,
        });
      }
    }
  }

  // مرتب‌سازی بر اساس موقعیت (گذر کسرها ممکن است نامرتب کند)
  candidates.sort((a, b) => a.start - b.start);
  const hasAmbiguous = candidates.some((c) => c.ambiguous);
  return { candidates, hasAmbiguous };
}

/** آیا متن شامل دستورهای LaTeX است؟ (بدون جداکننده) */
export function containsLatexCommands(text: string): boolean {
  const re = /\\([a-zA-Z]+)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (LATEX_COMMANDS.has(m[1])) return true;
  }
  return false;
}

/** ساخت متن نهایی از نامزدهای انتخاب‌شده — تبدیل‌ها با $...$ یا $$...$$ */
export function applyCandidates(
  text: string,
  candidates: MathCandidate[],
  convertFlags: boolean[],
): string {
  if (!candidates.length) return text;
  let out = "";
  let pos = 0;
  candidates.forEach((c, idx) => {
    out += text.slice(pos, c.start);
    if (convertFlags[idx]) {
      // فرمول مستقل: کل خط + رابطه/طولانی → $$
      const before = text.slice(0, c.start);
      const after = text.slice(c.end);
      const lineStart = before.lastIndexOf("\n") + 1;
      const lineEnd = after.indexOf("\n");
      const lineAfter = lineEnd === -1 ? after : after.slice(0, lineEnd);
      const isWholeLine =
        before.slice(lineStart).trim() === "" && lineAfter.trim() === "";
      const display =
        isWholeLine &&
        (/[=≤≥<>]/.test(c.latex) || c.latex.length > 24);
      out += display ? `$$${c.latex}$$` : `$${c.latex}$`;
    } else {
      out += c.text;
    }
    pos = c.end;
  });
  out += text.slice(pos);
  return out;
}
