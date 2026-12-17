"use client";

import * as React from "react";
import {
  ArrowLeft,
  BookOpen,
  Eye,
  FileQuestion,
  FileText,
  Film,
  ImageIcon,
  Inbox,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";
import {
  getSampleQuestionIcon,
  getSampleQuestionTheme,
  sampleQuestionKindOfExt,
  SAMPLE_QUESTION_KIND_INFO,
} from "@/lib/sample-questions";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";

/**
 * «نمونه سوالات»ی یک دوره در پنل کاربر — کارت‌های دسته‌های اختصاص‌یافته
 * به همین دوره؛ با کلیک روی هر کارت، نمونه سوال‌های آن دسته باز می‌شود
 * و فایل هر نمونه سوال (تصویر/PDF/ویدئو) قابل مشاهده/دانلود است.
 * (بازدید هر نمونه سوال مثل صفحه‌ی عمومی شمرده می‌شود.)
 */

type Item = {
  id: string;
  title: string;
  description: string;
  fileUrl: string;
  ext: string;
  size: number;
};

type Category = {
  id: string;
  title: string;
  description: string;
  icon: string;
  items: Item[];
};

const KIND_ICONS: Record<string, typeof FileQuestion> = {
  image: ImageIcon,
  pdf: FileText,
  video: Film,
  other: FileQuestion,
};

/** ثبت بازدید — fire-and-forget */
function countView(id: string): void {
  void fetch("/api/sample-questions/view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  }).catch(() => undefined);
}

export function CourseSamplesPage({
  courseId,
  categories,
}: {
  courseId: string;
  categories: Category[];
}) {
  const [openId, setOpenId] = React.useState<string | null>(null);

  function openCategory(id: string) {
    setOpenId((prev) => (prev === id ? null : id));
  }

  function openItem(item: Item) {
    if (!item.fileUrl.trim()) {
      toast.error("فایلی برای این نمونه سوال ثبت نشده است.");
      return;
    }
    countView(item.id);
    window.open(item.fileUrl, "_blank", "noopener,noreferrer");
  }

  return categories.length === 0 ? (
    <div className="glass rounded-3xl border border-border/60 p-8 text-center sm:p-12">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-700 dark:bg-orange-400/10 dark:text-orange-300">
        <Inbox className="size-7" strokeWidth={1.9} />
      </span>
      <h2 className="mt-4 text-base font-black text-foreground">
        نمونه سوالاتی برای این دوره ثبت نشده است
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted-foreground">
        به‌محض اختصاص دسته‌های نمونه سوال به این دوره، آن‌ها همین‌جا نمایش
        داده می‌شوند.
      </p>
    </div>
  ) : (
    <div className="space-y-5">
      {/* — شبکه‌ی کارت‌های دسته — */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {categories.map((cat) => {
          const Icon = getSampleQuestionIcon(cat.icon);
          const theme = getSampleQuestionTheme(cat.icon);
          const active = openId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => openCategory(cat.id)}
              aria-expanded={active}
              aria-label={`نمونه سوالات دسته ${cat.title}`}
              className={cn(
                "group relative aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-br shadow-lg shadow-black/[0.10] ring-1 ring-white/15 transition-all duration-300 hover:-translate-y-1 hover:scale-[1.02] hover:shadow-xl",
                theme.gradient,
                theme.ring,
                active && "ring-2 ring-offset-2 ring-offset-background",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              )}
            >
              <span aria-hidden className="pointer-events-none absolute inset-0">
                <span className="absolute -left-6 -top-6 size-16 rounded-full bg-white/[0.16] blur-xl" />
                <span className="absolute -bottom-8 -right-5 size-20 rounded-full bg-black/[0.14] blur-2xl" />
                <span className="absolute inset-x-4 bottom-3 h-px bg-white/25" />
              </span>
              <span className="relative flex h-full flex-col items-center justify-center gap-1 p-2 text-center">
                <Icon
                  className="size-7 text-white drop-shadow-md sm:size-9"
                  strokeWidth={2.1}
                />
                <span className="line-clamp-2 text-xs font-black leading-5 text-white drop-shadow-sm">
                  <MathText as="span" value={cat.title} />
                </span>
                <span className="text-[0.6rem] font-bold text-white/80">
                  {faDigits(cat.items.length)} نمونه سوال
                </span>
              </span>
              {active ? (
                <span className="absolute inset-x-0 top-0 h-1 bg-white/50" aria-hidden />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* — جزئیات دسته‌ی بازشده — */}
      {openId ? (
        <section
          aria-label="نمونه سوالات دسته‌ی انتخاب‌شده"
          className="glass overflow-hidden rounded-3xl border border-orange-500/20 shadow-lg shadow-orange-500/[0.05] dark:border-orange-400/20"
        >
          {(() => {
            const cat = categories.find((c) => c.id === openId);
            if (!cat) return null;
            const Icon = getSampleQuestionIcon(cat.icon);
            return (
              <>
                <header className="flex flex-wrap items-center gap-3 border-b border-foreground/[0.05] bg-gradient-to-l from-orange-500/[0.06] to-transparent p-4 dark:border-white/[0.05] sm:px-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-md shadow-orange-500/20 dark:from-orange-400 dark:to-amber-500">
                    <Icon className="size-5" strokeWidth={2.1} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-black text-foreground sm:text-base">
                      <MathText as="span" value={cat.title} />
                    </h2>
                    {cat.description ? (
                      <RichContent value={cat.description} className="mt-0.5 text-xs leading-6 text-muted-foreground" />
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenId(null)}
                    className="rounded-full border border-border bg-background/70 px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground dark:bg-black/20"
                  >
                    بستن
                  </button>
                </header>

                {cat.items.length === 0 ? (
                  <p className="p-5 text-center text-xs text-muted-foreground">
                    نمونه سوالی در این دسته منتشر نشده است.
                  </p>
                ) : (
                  <ul className="divide-y divide-foreground/[0.04] dark:divide-white/[0.05]">
                    {cat.items.map((item) => {
                      const kind = sampleQuestionKindOfExt(item.ext);
                      const info = SAMPLE_QUESTION_KIND_INFO[kind];
                      const KIcon = KIND_ICONS[kind] ?? FileQuestion;
                      const hasFile = Boolean(item.fileUrl.trim());
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => openItem(item)}
                            className="group flex w-full items-center gap-3 px-4 py-3.5 text-right transition-colors hover:bg-orange-500/[0.04] dark:hover:bg-orange-400/[0.04] sm:px-5"
                          >
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.04] text-orange-700 transition-colors group-hover:bg-orange-500 group-hover:text-white dark:bg-white/[0.05] dark:text-orange-300">
                              <KIcon className="size-4.5" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-black text-foreground">
                                <MathText as="span" value={item.title} />
                              </span>
                              <span className="mt-1 flex items-center gap-1.5 text-[0.65rem] text-muted-foreground">
                                <Eye className="size-3" />
                                {info.label}
                                {hasFile ? "" : " · بدون فایل"}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[0.6rem] font-bold",
                                info.badge
                              )}
                            >
                              {info.label}
                            </span>
                            <ArrowLeft className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-orange-600 dark:group-hover:text-orange-300" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            );
          })()}
        </section>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          <BookOpen className="me-1 inline size-3.5" />
          روی یکی از دسته‌های بالا بزنید تا نمونه سوال‌هایش باز شود.
        </p>
      )}
    </div>
  );
}
