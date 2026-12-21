"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";
import { remainingParts } from "@/lib/promo-banner";

/**
 * ساعت مقاوم در برابر اختلاف ساعت دستگاه — اختلاف سرور/دستگاه یک‌بار
 * محاسبه و در هر تیک اعمال می‌شود (الگوی بنر تبلیغاتی). با برگشت به
 * تب، تیک فوری هماهنگی را بازمی‌گرداند.
 */
export function useServerClock(serverNowMs: number): number {
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => {
    const start = performance.now();
    const tick = () => setNow(serverNowMs + performance.now() - start);
    tick();
    const iv = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [serverNowMs]);
  return now;
}

/** ارقام فارسی دورقمی با صفر ابتدایی */
const fa2 = (n: number): string =>
  faDigits(String(Math.max(0, n)).padStart(2, "0"));

/**
 * تایمر معکوس شروع آزمون — با جعبه‌های انیمیشنی (تعویض نرم ارقام) و
 * برچسب «شروع آزمون در». زمان مبنای سرور است تا ساعت دستگاه کاربر
 * تایمر را جلو/عقب نیندازد.
 */
export function ExamCountdown({
  startsAtIso,
  serverNowMs,
  className,
  compact = false,
}: {
  /** زمان شروع آزمون (ISO قطعی از سرور) */
  startsAtIso: string;
  /** زمان قطعی سرور هنگام دریافت فهرست آزمون‌ها */
  serverNowMs: number;
  className?: string;
  /** حالت فشرده (سطر کارت آزمون) در برابر کامل */
  compact?: boolean;
}) {
  const now = useServerClock(serverNowMs);
  const endMs = new Date(startsAtIso).getTime();
  const { days, hours, minutes, seconds } = remainingParts(endMs, now);

  // ترتیب جعبه‌ها در ردیف RTL: اولین عضو در سمت «راست» می‌افتد.
  // خواسته: ساعت‌شمار سمت چپ و ثانیه‌شمار سمت راست — یعنی
  // (چپ→راست): روز · ساعت · دقیقه · ثانیه
  const units: { value: number; label: string }[] = [
    { value: seconds, label: "ثانیه" },
    { value: minutes, label: "دقیقه" },
    { value: hours, label: "ساعت" },
    { value: days, label: "روز" },
  ];
  // روز فقط وقتی دیده می‌شود که باقی‌مانده باشد (چپ‌ترین جعبه)
  const visible = days > 0 ? units : units.slice(0, 3);

  return (
    <div
      dir="rtl"
      className={cn(
        "rounded-2xl border border-amber-500/30 bg-gradient-to-l from-amber-500/[0.08] to-orange-500/[0.05] p-3 dark:border-amber-400/30",
        className,
      )}
      role="timer"
      aria-label="زمان باقی‌مانده تا شروع آزمون"
    >
      <p className="mb-2 flex items-center justify-center gap-1.5 text-[0.7rem] font-black text-amber-700 dark:text-amber-300">
        <CalendarClock className="size-3.5 animate-pulse" />
        شروع آزمون در
      </p>
      <div
        className={cn(
          "flex items-center justify-center gap-1.5",
          compact && "gap-1",
        )}
      >
        {visible.map((u, i) => (
          <div
            key={u.label}
            className={cn(
              "flex flex-col items-center rounded-xl border border-amber-500/25 bg-card px-2 py-1.5 shadow-sm dark:border-amber-400/25",
              compact ? "min-w-[2.6rem]" : "min-w-[3.2rem]",
            )}
          >
            <span
              className={cn(
                "font-black tabular-nums leading-tight text-foreground",
                compact ? "text-sm" : "text-base sm:text-lg",
              )}
            >
              {/* تعویض نرم رقم‌ها با هر ثانیه */}
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={u.value}
                  initial={{ opacity: 0, y: -8, scale: 0.8 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.8 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className="inline-block"
                >
                  {fa2(u.value)}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="text-[0.6rem] font-bold text-muted-foreground">
              {u.label}
            </span>
            {i < visible.length - 1 ? (
              <span className="sr-only">و</span>
            ) : null}
          </div>
        ))}
      </div>
      {/* موج تپنده‌ی زیر تایمر — جلوه‌ی «در حال شمارش» */}
      <div className="mt-2 flex items-center justify-center gap-0.5" aria-hidden>
        {Array.from({ length: 21 }).map((_, i) => (
          <motion.span
            key={i}
            className="h-1 w-1 rounded-full bg-amber-500/60 dark:bg-amber-400/60"
            animate={{ opacity: [0.25, 1, 0.25], scale: [1, 1.35, 1] }}
            transition={{
              duration: 1.6,
              repeat: Infinity,
              delay: (i % 7) * 0.18,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>
    </div>
  );
}
