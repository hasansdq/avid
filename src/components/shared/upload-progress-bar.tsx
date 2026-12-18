"use client";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";

/**
 * نوار پیشرفت بارگذاری فایل — UI مشترک همه‌ی آپلودهای سایت.
 * درصد با ارقام فارسی و نقش status/aria-live برای صفحه‌خوان‌ها.
 *
 * ```tsx
 * {pct !== null ? <UploadProgressBar percent={pct} /> : null}
 * ```
 */
export function UploadProgressBar({
  percent,
  label = "در حال بارگذاری…",
  className,
}: {
  /** ۰ تا ۱۰۰ — null نباید به این کامپوننت برسد (شرط رندر با فراخواننده است) */
  percent: number;
  /** متن کنار نوار (مثلاً نام فایل یا «فایل ۲ از ۵») */
  label?: string;
  className?: string;
}) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className={cn("space-y-1", className)}
      role="status"
      aria-live="polite"
      aria-label={`بارگذاری فایل — ${p} درصد`}
    >
      <div className="flex items-center justify-between gap-2 text-[0.7rem] font-bold leading-5">
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 tabular-nums text-teal-600 dark:text-teal-300">
          {faDigits(p)}٪
        </span>
      </div>
      <Progress
        value={p}
        className="h-2 [&>div]:bg-gradient-to-l [&>div]:from-teal-400 [&>div]:to-emerald-500"
      />
    </div>
  );
}
