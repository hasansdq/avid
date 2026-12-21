/**
 * MathText — نمایش متن ترکیبی «فارسی + فرمول» در همه‌ی بخش‌های سایت.
 *
 *  - کامپوننت اشتراکی (بدون "use client") — هم روی سرور (SSR) و هم در
 *    کلاینت قابل استفاده است و خروجی هر دو یکسان است (بدون Hydration خطا).
 *  - بخش‌های متنی به‌صورت متن امن React رندر می‌شوند (escape خودکار).
 *  - فرمول‌ها با KaTeX (رندر آفلاین محلی) + ارقام فارسی نمایش داده می‌شوند.
 *  - فرمول همیشه درون direction:ltr ایزوله است تا ساختار ریاضی در متن RTL نماند.
 */

import { parseMathSegments } from "@/lib/math/segments";
import { latexToHtml } from "@/lib/math/render";
import {
  mathStyleClass,
  normalizeMathFont,
  normalizeMathSize,
  splitMathStyle,
  type MathFontKey,
} from "@/lib/math/style";
import { cn } from "@/lib/utils";

import "katex/dist/katex.min.css";
import "./math.css";

type MathTextTag = "span" | "div" | "p" | "bdi" | "li" | "td";

export function MathText({
  value,
  as = "span",
  className,
  dir,
}: {
  value?: string | null;
  as?: MathTextTag;
  className?: string;
  dir?: "rtl" | "ltr" | "auto";
}) {
  const v = value ?? "";
  if (!v) return null;
  const segs = parseMathSegments(v);
  const Tag = as;
  return (
    <Tag dir={dir} className={cn("math-text", className)}>
      {segs.map((s, i) =>
        s.type === "text" ? (
          <span key={i} className="whitespace-pre-wrap">
            {s.value}
          </span>
        ) : (
          <span
            key={i}
            dir="ltr"
            className={cn(
              s.type === "display" ? "math-display-wrap" : "math-inline",
              mathStyleClass({ font: s.font, size: s.size }),
            )}
            style={s.size ? { fontSize: s.size } : undefined}
            dangerouslySetInnerHTML={{
              __html: latexToHtml(s.latex, s.type === "display", s.font),
            }}
          />
        ),
      )}
    </Tag>
  );
}

/** فقط فرمول خام (بدون متن) — برای تراشه‌ها و پیش‌نمایش‌ها */
export function MathLatex({
  latex,
  display = false,
  font,
  size,
  className,
}: {
  latex: string;
  display?: boolean;
  /** فونت اختصاصی (null = پیش‌فرض) */
  font?: MathFontKey | null;
  /** اندازه‌ی اختصاصی برحسب پیکسل (null = توارث) */
  size?: number | null;
  className?: string;
}) {
  if (!latex) return null;
  const parsed = splitMathStyle(latex);
  const normSize = normalizeMathSize(size === undefined ? parsed.style.size : size);
  const normFont = normalizeMathFont(font === undefined ? parsed.style.font : font);
  return (
    <span
      dir="ltr"
      className={cn(
        display ? "math-display-wrap" : "math-inline",
        mathStyleClass({ font: normFont, size: normSize }),
        className,
      )}
      style={normSize ? { fontSize: normSize } : undefined}
      dangerouslySetInnerHTML={{ __html: latexToHtml(parsed.latex, display, normFont) }}
    />
  );
}
