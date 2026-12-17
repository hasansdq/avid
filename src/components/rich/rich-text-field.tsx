"use client";

/**
 * RichTextField — فیلد ویرایشگر متن کلاسیک با بارگذاری تنبل (Lazy Loading).
 *
 * جایگزین مستقیم <MathTextarea> برای فیلدهای متن طولانی:
 *  • خودِ ویرایشگر سنگین (Tiptap + KaTeX + MathLive) فقط هنگام نیاز
 *    بارگذاری می‌شود — صفحاتی که فیلد ندارند هیچ هزینه‌ای نمی‌پردازند.
 *  • API سازگار: value / onChange / placeholder / maxChars / minHeight
 *  • مقدار می‌تواند HTML غنی یا متن ساده‌ی قدیمی باشد (تبدیل خودکار).
 */

import * as React from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const RichTextEditor = dynamic(
  () =>
    import("./rich-text-editor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => <RichFieldSkeleton />,
  },
);

function RichFieldSkeleton() {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border border-border bg-background"
      aria-busy="true"
      aria-label="در حال بارگذاری ویرایشگر متن"
    >
      <div className="flex items-center gap-1.5 border-b border-border bg-muted/40 px-3 py-2">
        <div className="h-4 w-20 animate-pulse rounded bg-muted" />
        <div className="h-4 w-16 animate-pulse rounded bg-muted" />
        <div className="h-4 w-16 animate-pulse rounded bg-muted" />
      </div>
      <div className="flex flex-1 items-center justify-center gap-2 py-10 text-xs font-bold text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        در حال بارگذاری ویرایشگر متن…
      </div>
    </div>
  );
}

export interface RichTextFieldProps {
  /** مقدار فعلی — HTML غنی یا متن ساده‌ی قدیمی */
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** ارتفاع اولیه‌ی محیط ویرایش (پیکسل) — با درگ قابل تغییر است */
  minHeight?: number;
  /** سقف تعداد نویسه (شمارش بدون کدهای HTML) */
  maxChars?: number;
  disabled?: boolean;
  id?: string;
  className?: string;
  uploadKind?: "image" | "exercise";
}

export function RichTextField({
  value,
  onChange,
  placeholder,
  minHeight = 200,
  maxChars,
  disabled,
  id,
  className,
  uploadKind,
}: RichTextFieldProps) {
  return (
    <div className={cn("w-full", className)}>
      <RichTextEditor
        value={value ?? ""}
        onChange={onChange}
        placeholder={placeholder}
        minHeight={minHeight}
        maxChars={maxChars}
        disabled={disabled}
        id={id}
        uploadKind={uploadKind}
      />
    </div>
  );
}
