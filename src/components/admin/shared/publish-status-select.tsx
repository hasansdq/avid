"use client";

import { Globe, PenLine, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  isCoursePublishStatus,
  type CoursePublishStatus,
} from "@/lib/course-theme";

/**
 * انتخاب وضعیت انتشار در فرم‌های ویرایش (دوره/ویدئو/…) —
 *   • منتشر شده  → در سایت قابل مشاهده است
 *   • پیش‌نویس    → فقط در پنل مدیر نمایش داده می‌شود
 *   • پایان یافته → (فقط دوره‌ها) دوره تمام شده؛ از سایت حذف و در پنل
 *                   دانشجویانِ همان دوره «پایان یافته» نشان داده می‌شود
 *
 * حالت «پایان یافته» فقط با پرچم allowFinished فعال می‌شود (ماژول دوره‌ها).
 */
export function PublishStatusSelect({
  id,
  value,
  onChange,
  disabled = false,
  labels,
  allowFinished = false,
}: {
  /** شناسه‌ی فرم (id دکمه‌ها از آن ساخته می‌شود) */
  id: string;
  /** وضعیت فعلی */
  value: CoursePublishStatus;
  onChange: (next: CoursePublishStatus) => void;
  disabled?: boolean;
  /** برچسب‌های اختیاری برای سایر ماژول‌ها (پیش‌فرض: دوره/محتوا) */
  labels?: { published?: string; draft?: string; finished?: string };
  /** نمایش گزینه‌ی «پایان یافته» — فقط برای ماژول دوره‌ها */
  allowFinished?: boolean;
}) {
  const publishedLabel = labels?.published ?? "منتشر شده";
  const draftLabel = labels?.draft ?? "پیش‌نویس";
  const finishedLabel = labels?.finished ?? "پایان یافته";

  const options: {
    key: CoursePublishStatus;
    label: string;
    description: string;
    icon: typeof Globe;
    activeClass: string;
    iconClass: string;
    titleClass: string;
    hoverClass: string;
  }[] = [
    {
      key: "published",
      label: publishedLabel,
      description: "در سایت قابل مشاهده است.",
      icon: Globe,
      activeClass:
        "border-teal-500/50 bg-teal-500/10 shadow-sm shadow-teal-500/10",
      iconClass:
        "bg-gradient-to-br from-teal-400 to-emerald-500 text-white shadow-md shadow-teal-500/25",
      titleClass: "text-teal-700 dark:text-teal-300",
      hoverClass: "hover:border-teal-500/30 hover:bg-teal-500/5",
    },
    {
      key: "draft",
      label: draftLabel,
      description: "فقط در پنل مدیر نمایش داده می‌شود.",
      icon: PenLine,
      activeClass:
        "border-amber-500/50 bg-amber-500/10 shadow-sm shadow-amber-500/10",
      iconClass:
        "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25",
      titleClass: "text-amber-700 dark:text-amber-300",
      hoverClass: "hover:border-amber-500/30 hover:bg-amber-500/5",
    },
    ...(allowFinished
      ? [
          {
            key: "finished" as CoursePublishStatus,
            label: finishedLabel,
            description:
              "دوره تمام شده؛ از سایت حذف و در پنل دانشجویانِ همان دوره «پایان یافته» نمایش داده می‌شود.",
            icon: Flag,
            activeClass:
              "border-violet-500/50 bg-violet-500/10 shadow-sm shadow-violet-500/10",
            iconClass:
              "bg-gradient-to-br from-violet-400 to-fuchsia-500 text-white shadow-md shadow-violet-500/25",
            titleClass: "text-violet-700 dark:text-violet-300",
            hoverClass: "hover:border-violet-500/30 hover:bg-violet-500/5",
          },
        ]
      : []),
  ];

  const isValue = (k: CoursePublishStatus) =>
    isCoursePublishStatus(value) ? value === k : k === "published";

  return (
    <fieldset id={id} disabled={disabled} aria-label="وضعیت انتشار">
      <div
        className={cn(
          "grid grid-cols-1 gap-2",
          allowFinished ? "sm:grid-cols-3" : "sm:grid-cols-2"
        )}
      >
        {options.map((option) => {
          const active = isValue(option.key);
          const Icon = option.icon;
          return (
            <button
              key={option.key}
              type="button"
              id={`${id}-${option.key}`}
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(option.key)}
              className={cn(
                // موبایل: ردیف افقی (آیکون + متن) — دسکتاپ/تبلت: کارت عمودی
                // مرتب با آیکون بالا، عنوان و توضیح زیر آن (ارتفاع برابر با stretch گرید)
                "flex items-start gap-3 rounded-xl border p-3.5 text-start transition-all",
                "sm:flex-col sm:gap-2.5",
                active
                  ? option.activeClass
                  : `border-border bg-foreground/[0.02] ${option.hoverClass}`
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg",
                  active
                    ? option.iconClass
                    : "bg-foreground/[0.06] text-muted-foreground"
                )}
                aria-hidden
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block text-sm font-bold",
                    active ? option.titleClass : "text-foreground"
                  )}
                >
                  {option.label}
                </span>
                <span className="mt-0.5 block text-[0.65rem] leading-5 text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
