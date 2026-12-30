import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";

/**
 * پوسته‌ی مشترک صفحه‌های فرعی دوره در پنل کاربر («تمرین‌ها»، «نمونه سوالات»،
 * جزئیات تمرین) — سربرگ شیشه‌ای با مسیر بازگشت، عنوان بزرگ و توضیح؛
 * هم‌سبک با کارت‌های پنل.
 */
export function CourseSubPageShell({
  courseId,
  courseTitle,
  title,
  description,
  icon: Icon,
  accent = "teal",
  backLabel = "بازگشت به صفحه‌ی دوره",
  backHref,
  children,
}: {
  courseId: string;
  courseTitle: string;
  title: string;
  description?: string;
  icon: LucideIcon;
  accent?: "teal" | "orange";
  backLabel?: string;
  backHref?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-background via-background to-foreground/[0.02] pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] pt-20 md:pb-16">
      <div className="mx-auto w-full max-w-5xl px-4">
        {/* — سربرگ صفحه — */}
        <header
          className={cn(
            "relative overflow-hidden rounded-3xl border p-5 shadow-xl backdrop-blur-xl sm:p-7",
            accent === "teal"
              ? "border-teal-500/20 bg-gradient-to-bl from-teal-500/[0.10] via-card/90 to-emerald-500/[0.04] shadow-teal-500/[0.06] dark:border-teal-400/20 dark:from-teal-400/[0.10]"
              : "border-orange-500/20 bg-gradient-to-bl from-orange-500/[0.10] via-card/90 to-amber-500/[0.04] shadow-orange-500/[0.06] dark:border-orange-400/20 dark:from-orange-400/[0.10]"
          )}
        >
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-10 size-32 rounded-full bg-white/[0.06] blur-2xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-12 -right-8 size-40 rounded-full bg-black/[0.08] blur-3xl dark:bg-white/[0.04]" />

          <div className="relative flex flex-wrap items-start gap-4">
            <span
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg sm:size-14",
                accent === "teal"
                  ? "bg-gradient-to-br from-teal-500 to-emerald-600 shadow-teal-500/30 dark:from-teal-400 dark:to-emerald-500"
                  : "bg-gradient-to-br from-orange-500 to-amber-600 shadow-orange-500/30 dark:from-orange-400 dark:to-amber-500"
              )}
            >
              <Icon className="size-6 sm:size-7" strokeWidth={2.1} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black leading-8 tracking-tight text-foreground sm:text-2xl">
                  <MathText as="span" value={title} />
                </h1>
              </div>
              {description ? (
                <RichContent
                  value={description}
                  className="mt-1.5 text-sm leading-7 text-muted-foreground"
                />
              ) : (
                <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
                  {`دوره‌ی «${courseTitle}»`}
                </p>
              )}
            </div>
          </div>

          <div className="relative mt-4 flex flex-wrap items-center gap-2 border-t border-foreground/[0.06] pt-4 dark:border-white/[0.06]">
            <Link
              href={backHref ?? `/panel/course/${courseId}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background/70 px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:bg-black/30 dark:hover:text-teal-300"
            >
              <ArrowRight className="size-3.5" />
              {backLabel}
            </Link>
          </div>
        </header>

        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
