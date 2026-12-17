/**
 * جدول‌های نماد ریاضی — مشترک بین تبدیل UnicodeMath خطی، OMML (وُرد) و MathML.
 * هیچ وابستگی به DOM یا مرورگر ندارد (خالص و قابل تست).
 */

/** بالانویس‌های یونیکد → معادل خطی */
export const SUPERSCRIPT_MAP: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5",
  "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-",
  "ⁿ": "n", "ⁱ": "i",
};

/** پایین‌نویس‌های یونیکد → معادل خطی */
export const SUBSCRIPT_MAP: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5",
  "₆": "6", "₇": "7", "₈": "8", "₉": "9", "₊": "+", "₋": "-",
  "ₙ": "n", "ᵢ": "i",
};

/** کسرهای تک‌نویسه‌ای → [صورت، مخرج] */
export const VULGAR_FRACTIONS: Record<string, [string, string]> = {
  "½": ["1", "2"], "⅓": ["1", "3"], "⅔": ["2", "3"],
  "¼": ["1", "4"], "¾": ["3", "4"], "⅕": ["1", "5"], "⅖": ["2", "5"],
  "⅗": ["3", "5"], "⅘": ["4", "5"], "⅙": ["1", "6"], "⅚": ["5", "6"],
  "⅛": ["1", "8"], "⅜": ["3", "8"], "⅝": ["5", "8"], "⅞": ["7", "8"],
};

/** نمادهای یونیکد → دستور LaTeX (رادیکال و درجه جداگانه مدیریت می‌شوند) */
export const UNICODE_SYMBOLS: Record<string, string> = {
  "≤": "\\le", "⩽": "\\le", "≥": "\\ge", "⩾": "\\ge", "≠": "\\ne",
  "≈": "\\approx", "≡": "\\equiv", "∼": "\\sim", "∝": "\\propto",
  "±": "\\pm", "∓": "\\mp",
  "×": "\\times", "⋅": "\\cdot", "·": "\\cdot", "÷": "\\div",
  "∘": "\\circ", "∗": "\\ast",
  "∞": "\\infty",
  "→": "\\to", "←": "\\leftarrow", "↔": "\\leftrightarrow",
  "⇒": "\\Rightarrow", "⇐": "\\Leftarrow", "⇔": "\\Leftrightarrow",
  "↦": "\\mapsto",
  "∈": "\\in", "∉": "\\notin", "∋": "\\ni",
  "⊂": "\\subset", "⊆": "\\subseteq", "⊃": "\\supset", "⊇": "\\supseteq",
  "∪": "\\cup", "∩": "\\cap", "∖": "\\setminus", "∅": "\\emptyset",
  "∀": "\\forall", "∃": "\\exists", "∄": "\\nexists",
  "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod",
  "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint",
  "∂": "\\partial", "∇": "\\nabla",
  "…": "\\ldots", "⋯": "\\cdots", "⋮": "\\vdots", "⋱": "\\ddots",
  "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil",
  "⟨": "\\langle", "⟩": "\\rangle",
  "∣": "\\mid", "∥": "\\parallel", "⊥": "\\perp", "∠": "\\angle",
  "△": "\\triangle", "▴": "\\triangle",
  "∴": "\\therefore", "∵": "\\because",
  "ℝ": "\\mathbb{R}", "ℕ": "\\mathbb{N}", "ℤ": "\\mathbb{Z}",
  "ℚ": "\\mathbb{Q}", "ℂ": "\\mathbb{C}",
  "′": "'", "″": "''",
  "µ": "\\mu",
  // حروف یونانی
  "α": "\\alpha", "β": "\\beta", "γ": "\\gamma", "δ": "\\delta",
  "ε": "\\varepsilon", "ϵ": "\\epsilon", "ζ": "\\zeta", "η": "\\eta",
  "θ": "\\theta", "ϑ": "\\vartheta", "ι": "\\iota", "κ": "\\kappa",
  "λ": "\\lambda", "μ": "\\mu", "ν": "\\nu", "ξ": "\\xi", "π": "\\pi",
  "ϖ": "\\varpi", "ρ": "\\rho", "ϱ": "\\varrho", "σ": "\\sigma",
  "ς": "\\varsigma", "τ": "\\tau", "υ": "\\upsilon", "φ": "\\varphi",
  "ϕ": "\\phi", "χ": "\\chi", "ψ": "\\psi", "ω": "\\omega",
  "Γ": "\\Gamma", "Δ": "\\Delta", "Θ": "\\Theta", "Λ": "\\Lambda",
  "Ξ": "\\Xi", "Π": "\\Pi", "Σ": "\\Sigma", "Υ": "\\Upsilon",
  "Φ": "\\Phi", "Ψ": "\\Psi", "Ω": "\\Omega",
};

/** کاراکترهای رادیکال → فرجه ریشه */
export const RADICAL_CHARS: Record<string, number> = {
  "√": 2, "∛": 3, "∜": 4,
};

/** نام توابع ریاضی خطی → دستور LaTeX (یا ساختار خاص) */
export const LINEAR_FUNCTIONS: Record<string, string> = {
  sin: "\\sin", cos: "\\cos", tan: "\\tan", cot: "\\cot",
  sec: "\\sec", csc: "\\csc",
  arcsin: "\\arcsin", arccos: "\\arccos", arctan: "\\arctan", arccot: "\\arccot",
  sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", coth: "\\coth",
  ln: "\\ln", lg: "\\lg", log: "\\log", exp: "\\exp",
  det: "\\det", lim: "\\lim", max: "\\max", min: "\\min",
  gcd: "\\gcd", lcm: "\\operatorname{lcm}", arg: "\\arg",
  deg: "\\deg", dim: "\\dim", sup: "\\sup", inf: "\\inf",
  // ساختار خاص:
  sqrt: "\\sqrt",
};

/** دستورهای LaTeX شناخته‌شده — برای تشخیص متن حاوی فرمول هنگام Paste */
export const LATEX_COMMANDS = new Set([
  "frac", "dfrac", "tfrac", "cfrac", "binom", "dbinom", "tbinom",
  "sqrt",
  "sum", "prod", "coprod", "int", "iint", "iiint", "oint",
  "lim", "limsup", "liminf",
  "log", "ln", "lg", "exp",
  "sin", "cos", "tan", "cot", "sec", "csc",
  "arcsin", "arccos", "arctan", "arccot",
  "sinh", "cosh", "tanh", "coth",
  "det", "gcd", "max", "min", "sup", "inf", "arg", "deg", "dim",
  "pi", "theta", "alpha", "beta", "gamma", "delta", "epsilon",
  "varepsilon", "zeta", "eta", "iota", "kappa", "lambda", "mu", "nu",
  "xi", "rho", "sigma", "tau", "upsilon", "phi", "varphi", "chi",
  "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon",
  "Phi", "Psi", "Omega",
  "infty", "partial", "nabla", "forall", "exists", "nexists",
  "in", "notin", "ni", "subset", "subseteq", "supset", "supseteq",
  "cup", "cap", "setminus", "emptyset", "varnothing",
  "to", "rightarrow", "leftarrow", "leftrightarrow", "Rightarrow",
  "Leftarrow", "Leftrightarrow", "mapsto", "longrightarrow",
  "le", "leq", "ge", "geq", "ne", "neq", "approx", "equiv", "sim", "propto",
  "pm", "mp", "times", "div", "cdot", "ast", "circ",
  "left", "right", "begin", "end",
  "text", "mathrm", "mathbf", "mathit", "mathbb", "mathcal", "mathscr",
  "boldsymbol", "operatorname", "text{",
  "vec", "hat", "bar", "overline", "underline", "tilde", "widehat",
  "widetilde", "overbrace", "underbrace", "overleftarrow", "overrightarrow",
  "phantom", "boxed", "fbox",
  "lfloor", "rfloor", "lceil", "rceil", "langle", "rangle",
  "mid", "parallel", "perp", "angle", "triangle",
  "therefore", "because", "ldots", "cdots", "vdots", "ddots", "dots",
  "prime", "circ", "degree",
  "matrix", "pmatrix", "bmatrix", "vmatrix", "Vmatrix", "Bmatrix",
  "cases", "aligned", "align", "alignat", "array", "split", "gathered",
  "substack", "atop", "over", "choose", "brace", "brack",
  "hline", "hdashline",
  "displaystyle", "textstyle", "scriptstyle",
  "xrightarrow", "xleftarrow", "stackrel",
  "notag", "tag", "label",
]);

/** خنثی‌سازی نویسه‌های ویژه‌ی LaTeX در متنِ اجرای OMML/MathML */
export function escapeLatexText(input: string): string {
  return input
    .replace(/\\/g, "\\backslash ")
    .replace(/([#$%&_{}])/g, "\\$1")
    .replace(/\^/g, "\\^{}")
    .replace(/~/g, "\\~{}");
}
