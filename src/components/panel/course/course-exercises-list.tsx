"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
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
import {
  ExerciseDoneToggle,
  EXERCISE_PROGRESS_EVENT,
  type ExerciseProgressDetail,
} from "@/components/panel/course/exercise-done-toggle";
import type { PanelCourseExerciseCategory } from "@/components/panel/types";

/**
 * CourseExercisesList — تب «تمرین‌ها»ی صفحه‌ی مستقل دوره (/panel/course/[id]):
 *
 * دسته‌های منتشرشده‌ی اختصاص‌یافته به همین دوره — هر دسته یک کارتِ
 * جمع‌وجور با «عنوان دسته» و «نوار پیشرفت شما» (بدون توضیحات، شماره‌ی
 * دسته، تعداد تمرین و تعداد فایل). با کلیک روی کارت، فهرست تمرین‌های
 * همان دسته باز می‌شود؛ هر تمرین به صفحه‌ی اختصاصی خودش لینک است و
 * سوییچ «انجام شد/انجام نشده» دارد. نوار پیشرفت هر دسته به‌صورت زنده با
 * تغییر وضعیت تمرین‌ها به‌روز می‌شود.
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
  // دسته‌ی بازشده — با کلیک روی کارت دسته، فهرست تمرین‌هایش نمایش داده می‌شود
  const [openId, setOpenId] = React.useState<string | null>(null);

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
    <div className="flex flex-col gap-3 sm:gap-4">
      {categories.map((cat) => (
        <ExerciseCategoryCard
          key={cat.id}
          courseId={courseId}
          cat={cat}
          open={openId === cat.id}
          onToggle={() => setOpenId(openId === cat.id ? null : cat.id)}
        />
      ))}
    </div>
  );
}

/**
 * کارت یک دسته‌ی تمرین — فقط «عنوان دسته» + «نوار پیشرفت شما»؛ با کلیک،
 * فهرست تمرین‌های دسته باز/بسته می‌شود (آکاردئون).
 */
function ExerciseCategoryCard({
  courseId,
  cat,
  open,
  onToggle,
}: {
  courseId: string;
  cat: PanelCourseExerciseCategory;
  open: boolean;
  onToggle: () => void;
}) {
  // وضعیت انجام تمرین‌ها — پیش‌فرض از داده‌ی سرور، سپس زنده با رویداد تغییر وضعیت
  const idsKey = cat.items.map((i) => i.id).join("|");
  const [doneIds, setDoneIds] = React.useState<Set<string>>(
    () => new Set(cat.items.filter((i) => i.done).map((i) => i.id))
  );

  React.useEffect(() => {
    const ids = new Set(idsKey.split("|"));
    function onProgress(e: Event) {
      const detail = (e as CustomEvent<ExerciseProgressDetail>).detail;
      if (!detail || !ids.has(detail.exerciseId)) return;
      setDoneIds((prev) => {
        const next = new Set(prev);
        if (detail.done) next.add(detail.exerciseId);
        else next.delete(detail.exerciseId);
        return next;
      });
    }
    window.addEventListener(EXERCISE_PROGRESS_EVENT, onProgress);
    return () =>
      window.removeEventListener(EXERCISE_PROGRESS_EVENT, onProgress);
  }, [idsKey]);

  const total = cat.items.length;
  const done = cat.items.filter((i) => doneIds.has(i.id)).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <section
      aria-labelledby={`course-ex-cat-${cat.id}`}
      className={cn(CARD, "overflow-hidden")}
    >
      {/* — سربرگ کارت: تصویر بندانگشتی (سمت راست) + عنوان + نوار پیشرفت شما — با کلیک، فهرست تمرین‌ها باز می‌شود — */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`course-ex-list-${cat.id}`}
        className="group flex w-full items-center gap-3 p-4 text-start transition-colors hover:bg-foreground/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 dark:hover:bg-white/[0.02]"
      >
        {/* بندانگشتی دسته — سمت راست؛ در نبود تصویر، آیکون */}
        {cat.imageUrl ? (
                    <img
            src={cat.imageUrl}
            alt=""
            aria-hidden
            className="size-14 shrink-0 rounded-2xl border border-border object-cover sm:size-16"
          />
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-panel-btn/15 text-panel-brand sm:size-16">
            <Dumbbell className="size-6" strokeWidth={1.9} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3
            id={`course-ex-cat-${cat.id}`}
            className="truncate text-sm font-black text-foreground sm:text-base"
          >
            <MathText as="span" value={cat.title} />
          </h3>

          {/* نوار پیشرفت شما — بدون شمارش تمرین/فایل */}
          <div className="mt-2.5">
            <div className="flex items-center justify-between gap-2 text-[0.65rem] font-bold text-muted-foreground">
              <span>پیشرفت شما</span>
              <span className="tabular-nums">{faDigits(pct)}٪</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="پیشرفت تمرین‌های این دسته"
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/10 dark:bg-white/10"
            >
              <div
                className="h-full rounded-full bg-gradient-to-l from-teal-500 to-emerald-500 transition-all duration-500 dark:from-teal-400 dark:to-emerald-400"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>

      {/* — فهرست تمرین‌های دسته — فقط وقتی کارت باز است — */}
      {open ? (
        cat.items.length === 0 ? (
          <p className="border-t border-border p-5 text-center text-xs text-muted-foreground">
            تمرینی در این دسته منتشر نشده است.
          </p>
        ) : (
          <ul
            id={`course-ex-list-${cat.id}`}
            className="divide-y divide-border border-t border-border"
          >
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
        )
      ) : null}
    </section>
  );
}
