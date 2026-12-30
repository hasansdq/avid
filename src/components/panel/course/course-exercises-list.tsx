"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Dumbbell,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Link2,
  Paperclip,
  Presentation,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";
import {
  ExerciseDoneToggle,
  ExerciseProgressSummary,
} from "@/components/panel/course/exercise-done-toggle";
import type { PanelCourseExerciseCategory } from "@/components/panel/types";

/**
 * CourseExercisesList — تب «تمرین‌ها»ی صفحه‌ی مستقل دوره (/panel/course/[id]):
 *
 * دسته‌های منتشرشده‌ی اختصاص‌یافته به همین دوره با تمرین‌های منتشرشده‌ی هر
 * دسته — هم‌سبک با کارت‌های پنل (حاشیه‌ی ۱px، گوشه‌ی ۲۰px). هر تمرین به
 * صفحه‌ی اختصاصی خودش لینک است و سوییچ «انجام شد/انجام نشده» دارد.
 * (داده فقط وقتی از API می‌آید که بیننده دسترسی دوره داشته باشد.)
 */

/** آیکون نوع پیوست — همان نگاشت صفحه‌ی تمرین‌ها */
const KIND_ICONS: Record<string, typeof File> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  zip: FileArchive,
  word: FileText,
  powerpoint: Presentation,
  excel: FileSpreadsheet,
  link: Link2,
  other: File,
};

/** ظاهر مشترک کارت‌های پنل — حاشیه‌ی ۱px، گوشه‌ی ۲۰px */
const CARD = "rounded-[20px] border border-border bg-card";

export function CourseExercisesList({
  courseId,
  categories,
}: {
  courseId: string;
  categories: PanelCourseExerciseCategory[];
}) {
  if (categories.length === 0) {
    return (
      <div
        className={cn(
          CARD,
          "flex flex-col items-center gap-4 px-6 py-12 text-center"
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-panel-btn/15 text-panel-brand">
          <Dumbbell className="size-7" strokeWidth={1.9} />
        </span>
        <div>
          <p className="text-base font-black text-foreground">
            هنوز تمرینی برای این دوره منتشر نشده است
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-6 text-muted-foreground">
            به‌محض انتشار تمرین‌های این دوره، دسته‌بندی‌ها و فایل‌های آن‌ها
            همین‌جا نمایش داده می‌شوند.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {categories.map((cat, index) => {
        const totalFiles = cat.items.reduce(
          (sum, item) => sum + item.files.length,
          0
        );
        return (
          <section
            key={cat.id}
            aria-labelledby={`course-ex-cat-${cat.id}`}
            className={cn(CARD, "overflow-hidden")}
          >
            {/* — سربرگ دسته — */}
            <header className="flex flex-wrap items-center gap-3 border-b border-border bg-foreground/[0.02] p-4 dark:bg-white/[0.02] sm:px-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-panel-btn/15 text-panel-brand">
                <BookOpen className="size-5" strokeWidth={2.1} />
              </span>
              <div className="min-w-0 flex-1">
                <h3
                  id={`course-ex-cat-${cat.id}`}
                  className="flex items-center gap-2 text-sm font-black text-foreground sm:text-base"
                >
                  <span className="text-panel-brand">
                    {faDigits(index + 1)}.
                  </span>
                  <MathText as="span" value={cat.title} />
                </h3>
                {cat.description ? (
                  <RichContent
                    value={cat.description}
                    className="mt-0.5 text-xs leading-6 text-muted-foreground"
                  />
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-[0.65rem] font-bold text-muted-foreground">
                <span className="rounded-full border border-border bg-background px-2.5 py-1">
                  {faDigits(cat.items.length)} تمرین
                </span>
                <span className="rounded-full border border-border bg-background px-2.5 py-1">
                  {faDigits(totalFiles)} فایل
                </span>
                <ExerciseProgressSummary
                  exerciseIds={cat.items.map((i) => i.id)}
                  initialDoneIds={cat.items
                    .filter((i) => i.done)
                    .map((i) => i.id)}
                />
              </div>
            </header>

            {/* — فهرست تمرین‌های دسته — */}
            {cat.items.length === 0 ? (
              <p className="p-5 text-center text-xs text-muted-foreground">
                تمرینی در این دسته منتشر نشده است.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {cat.items.map((item) => {
                  const kindIcons = [
                    ...new Set(item.files.map((f) => f.kind)),
                  ].slice(0, 4);
                  return (
                    <li
                      key={item.id}
                      className="group flex items-center gap-2 px-4 py-3.5 transition-colors hover:bg-panel-btn/[0.04] sm:px-5"
                    >
                      <Link
                        href={`/panel/course/${courseId}/exercises/${item.id}`}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.04] text-panel-brand transition-colors group-hover:bg-panel-btn group-hover:text-panel-btn-fg dark:bg-white/[0.05]">
                          <Dumbbell className="size-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-black text-foreground">
                            <MathText as="span" value={item.title} />
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                            {item.files.length > 0 ? (
                              <span className="flex items-center gap-1">
                                <Paperclip className="size-3" />
                                {faDigits(item.files.length)} پیوست
                              </span>
                            ) : (
                              <span>بدون فایل پیوست</span>
                            )}
                            {kindIcons.length > 0 ? (
                              <span className="flex items-center gap-1.5">
                                {kindIcons.map((k) => {
                                  const KIcon = KIND_ICONS[k] ?? File;
                                  return (
                                    <KIcon
                                      key={k}
                                      className="size-3 opacity-70"
                                      aria-hidden
                                    />
                                  );
                                })}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-all group-hover:border-panel-brand/40 group-hover:text-panel-brand">
                          <ArrowLeft className="size-4" />
                        </span>
                      </Link>
                      {/* — سوییچ «انجام شد / انجام نشده» — */}
                      <ExerciseDoneToggle
                        courseId={courseId}
                        exerciseId={item.id}
                        initialDone={item.done}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
