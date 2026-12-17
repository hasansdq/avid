"use client";

import * as React from "react";
import { Check, CheckCircle2, Circle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * رویداد همگام‌سازی وضعیت تمرین‌ها در صفحه — کلاینت‌های دیگر صفحه
 * (مثل جمع‌بندی پیشرفت هر دسته) بدون رفرش به‌روز می‌شوند.
 */
export const EXERCISE_PROGRESS_EVENT = "avid:exercise-progress";

export interface ExerciseProgressDetail {
  exerciseId: string;
  done: boolean;
}

/**
 * سوییچ «انجام شد / انجام نشده»ی یک تمرین برای خود کاربر —
 * پیش‌فرض «انجام نشده»؛ ذخیره‌ی فوری (PUT) با به‌روزرسانی خوش‌بینانه.
 * فقط برای کاربر واردشده‌ی حساب رندر می‌شود.
 */
export function ExerciseDoneToggle({
  courseId,
  exerciseId,
  initialDone = false,
  size = "compact",
}: {
  courseId: string;
  exerciseId: string;
  initialDone?: boolean;
  size?: "compact" | "large";
}) {
  const [done, setDone] = React.useState(initialDone);
  const [saving, setSaving] = React.useState(false);

  async function toggle() {
    if (saving) return;
    const next = !done;
    setDone(next);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/panel/course/${courseId}/exercises/progress`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ exerciseId, done: next }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(data?.error ?? "خطا در ذخیره‌ی وضعیت تمرین.");
      window.dispatchEvent(
        new CustomEvent<ExerciseProgressDetail>(EXERCISE_PROGRESS_EVENT, {
          detail: { exerciseId, done: next },
        })
      );
      toast.success(
        next ? "تمرین «انجام‌شده» علامت خورد" : "علامت انجام این تمرین برداشته شد"
      );
    } catch (error) {
      setDone(!next);
      toast.error(
        error instanceof Error ? error.message : "خطا در ذخیره‌ی وضعیت تمرین."
      );
    } finally {
      setSaving(false);
    }
  }

  if (size === "large") {
    return (
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        aria-pressed={done}
        className={cn(
          "group inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-black transition-all duration-200 disabled:opacity-60",
          done
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-300"
            : "border-border bg-foreground/[0.03] text-foreground hover:border-teal-500/40 hover:text-teal-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:text-teal-300"
        )}
      >
        {saving ? (
          <Loader2 className="size-4 animate-spin" />
        ) : done ? (
          <CheckCircle2 className="size-4" />
        ) : (
          <Circle className="size-4 opacity-60" />
        )}
        {done ? "انجام شد" : "علامت‌زدن به‌عنوان انجام‌شده"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={saving}
      aria-pressed={done}
      aria-label={done ? "انجام‌شده — برداشتن علامت" : "علامت‌زدن به‌عنوان انجام‌شده"}
      title={done ? "انجام شد" : "انجام نشده"}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[0.65rem] font-black transition-all duration-200 disabled:opacity-60",
        done
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-300"
          : "border-border bg-background/70 text-muted-foreground hover:border-teal-500/45 hover:text-teal-700 dark:border-white/15 dark:bg-black/20 dark:hover:text-teal-300"
      )}
    >
      {saving ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : done ? (
        <Check className="size-3.5" strokeWidth={3} />
      ) : (
        <Circle className="size-3.5 opacity-60" />
      )}
      {done ? "انجام شد" : "انجام نشد"}
    </button>
  );
}

/**
 * جمع‌بندی پیشرفت یک دسته — «۲ از ۵ انجام شد» + نوار پیشرفت؛ به‌صورت
 * زنده با رویداد تغییر وضعیت به‌روز می‌شود.
 */
export function ExerciseProgressSummary({
  exerciseIds,
  initialDoneIds,
}: {
  exerciseIds: string[];
  initialDoneIds: string[];
}) {
  const [doneIds, setDoneIds] = React.useState<Set<string>>(
    () => new Set(initialDoneIds)
  );

  React.useEffect(() => {
    function onProgress(e: Event) {
      const detail = (e as CustomEvent<ExerciseProgressDetail>).detail;
      if (!detail || !exerciseIds.includes(detail.exerciseId)) return;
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
    // exerciseIds ثابتِ هر رندر است (server-provided) — فقط شنونده یک‌بار بسته می‌شود
  }, [exerciseIds]);

  const total = exerciseIds.length;
  const done = exerciseIds.filter((id) => doneIds.has(id)).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  if (total === 0) return null;

  return (
    <div className="min-w-44">
      <div className="flex items-center justify-between gap-2 text-[0.65rem] font-bold text-muted-foreground">
        <span>
          پیشرفت شما: {done.toLocaleString("fa-IR")} از {total.toLocaleString("fa-IR")}
        </span>
        <span className="tabular-nums">{pct.toLocaleString("fa-IR")}٪</span>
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
  );
}
