import { test, expect } from "bun:test";
import { applyMathStyleMarker, splitMathStyle } from "../src/lib/math/style";
import { insertMathAt, replaceMathSpan, scanMath } from "../src/lib/math/segments";
import { latexToHtml } from "../src/lib/math/render";
import { normalizeAnswerText } from "../src/lib/exam";
await import("htmlparser2");
const { plainTextToRichHtml, richHtmlToPlainText, renderRichHtml, sanitizeRichHtml } = await import("../src/lib/rich/rich-html");
const latex = String.raw`\left(\frac{x^2+1}{\sqrt{y}}\right)`;
test("formula appearance round-trips through FX and classic HTML without altering math", () => {
  const initial = insertMathAt("جواب: ", 6, latex, false, {font:"sans",size:24}).value;
  const span = scanMath(initial)[0];
  expect(span).toMatchObject({ latex, font:"sans",size:24 });
  const rich = sanitizeRichHtml(plainTextToRichHtml(initial));
  expect(rich).toContain('data-font="sans"');
  expect(rich).toContain('data-size="24"');
  expect(scanMath(richHtmlToPlainText(rich,true))[0]).toMatchObject({latex,font:"sans",size:24});
  const out = renderRichHtml(rich);
  expect(out).toContain("font-size:24px");
  expect(out).toContain("mathsf");
  const edited = replaceMathSpan(initial,0,latex,true,{font:"mono",size:32});
  expect(scanMath(edited)[0]).toMatchObject({latex,font:"mono",size:32,display:true});
  expect(scanMath(replaceMathSpan(edited,0,latex,false,{}))[0]).toMatchObject({latex,font:null,size:null});
});
test("font rendering preserves KaTeX structure and isolates cache entries", () => {
  const plain = latexToHtml(latex);
  for (const font of ["sans","mono","bold"] as const) {
    const styled = latexToHtml(latex,false,font);
    expect(styled).not.toBe(plain);
    expect(styled).toContain("katex-html");
    expect(styled).toContain("mfrac");
    expect(styled).toContain("sqrt");
    expect(styled).not.toContain("katex-error");
  }
  expect(latexToHtml(latex)).toBe(plain);
});
test("style metadata never changes answer grading or persisted raw formula", () => {
  const marked = applyMathStyleMarker("x^2",{font:"bold",size:30});
  expect(splitMathStyle(marked).latex).toBe("x^2");
  expect(normalizeAnswerText("$"+marked+"$")).toBe(normalizeAnswerText("$x^2$"));
  expect(normalizeAnswerText("$x^2$")).not.toBe(normalizeAnswerText("$x^3$"));
});
