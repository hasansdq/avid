/**
 * RichContent — کامپوننت مشترک نمایش محتوای Rich Text در تمام صفحات سایت.
 *
 *  • بدون "use client" — هم روی سرور (SSR) و هم در کلاینت قابل استفاده؛
 *    خروجی هر دو یکسان است (بدون خطای Hydration).
 *  • محتوای HTML غنی: پاک‌سازی امن + رندر فرمول‌ها با KaTeX (ارقام فارسی)
 *  • متون ساده‌ی قدیمی (بدون HTML): دقیقاً همان رفتار MathText قبلی —
 *    متن امن React با whitespace-pre-wrap + فرمول‌های $…$.
 *  • تایپوگرافی با کلاس rt-content (یکسان در ویرایشگر و نمایش).
 */

import { looksLikeRichHtml, renderRichHtml } from "@/lib/rich/rich-html";
import { MathText } from "@/components/math/math-text";
import { cn } from "@/lib/utils";

import "./rich-text.css";

type RichContentTag = "span" | "div" | "p" | "bdi" | "li" | "td";

export interface RichContentProps {
  value?: string | null;
  as?: RichContentTag;
  className?: string;
  /** کلاس اضافه فقط برای مسیر HTML غنی */
  contentClassName?: string;
}

export function RichContent({
  value,
  as = "div",
  className,
  contentClassName,
}: RichContentProps) {
  const v = (value ?? "").trim();
  if (!v) return null;

  // محتوای غنی (HTML) — پاک‌سازی + رندر فرمول
  if (looksLikeRichHtml(v)) {
    const Tag = as;
    return (
      <Tag
        dir="rtl"
        className={cn("rt-content", contentClassName, className)}
        dangerouslySetInnerHTML={{ __html: renderRichHtml(v) }}
      />
    );
  }

  // متن ساده‌ی قدیمی — همان رندر امن قبلی (متن + فرمول‌های $…$)
  return <MathText as={as} value={v} className={className} />;
}
