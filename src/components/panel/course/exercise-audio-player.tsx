"use client";

import * as React from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * پخش‌کننده‌ی صوتی درون‌سایت — هم‌سبک با پلیر ویدئوی سایت (شیشه‌ای،
 * نوار پیشرفت قابل کلیک، دکمه‌ی پخش/توقف و کنترل صدا) برای پیوست‌های
 * صوتی تمرین‌ها.
 */
export function ExerciseAudioPlayer({
  src,
  title,
  className,
}: {
  /** مسیر فایل صوتی (نسبی یا کامل) */
  src: string;
  title?: string;
  className?: string;
}) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [muted, setMuted] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [current, setCurrent] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [failed, setFailed] = React.useState(false);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setFailed(true));
    } else {
      audio.pause();
    }
  }

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setProgress(ratio * 100);
  }

  function toggleMute() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  }

  function faTime(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m.toLocaleString("fa-IR")}:${s.toLocaleString("fa-IR", { minimumIntegerDigits: 2 })}`;
  }

  return (
    <div
      className={cn(
        "glass flex items-center gap-3 rounded-2xl border border-border/60 p-3 sm:gap-4 sm:px-4",
        className
      )}
      dir="rtl"
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setCurrent(a.currentTime);
          if (a.duration) setProgress((a.currentTime / a.duration) * 100);
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />

      {/* — دکمه‌ی پخش — */}
      <button
        type="button"
        onClick={toggle}
        disabled={failed}
        aria-label={playing ? "توقف پخش" : "پخش فایل صوتی"}
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-lg shadow-teal-500/25 transition-transform hover:scale-105 active:scale-95 disabled:opacity-40 dark:from-teal-400 dark:to-emerald-500"
      >
        {playing ? <Pause className="size-5" /> : <Play className="size-5 -scale-x-100" />}
      </button>

      {/* — نوار پیشرفت + زمان — */}
      <div className="min-w-0 flex-1" dir="ltr">
        {failed ? (
          <p className="text-xs font-bold text-destructive">
            پخش این فایل ممکن نیست — برای دانلود روی لینک فایل بزنید.
          </p>
        ) : (
          <>
            <div
              role="slider"
              aria-label="موقعیت پخش"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              onClick={seek}
              className="group relative h-5 cursor-pointer touch-none"
            >
              <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10 dark:bg-white/10">
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-[width] dark:from-teal-400 dark:to-emerald-400"
                  style={{ width: `${progress}%` }}
                />
              </span>
              <span
                className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-600 shadow-md transition-opacity group-hover:opacity-100 dark:border-black dark:bg-teal-300"
                style={{ left: `${progress}%` }}
              />
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[0.6rem] font-bold tabular-nums text-muted-foreground">
              <span>{faTime(current)}</span>
              <span>{faTime(duration)}</span>
            </div>
          </>
        )}
      </div>

      {/* — کنترل صدا — */}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "روشن کردن صدا" : "بی‌صدا کردن"}
        className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:text-foreground"
      >
        {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
      </button>

      {title ? <span className="sr-only">{title}</span> : null}
    </div>
  );
}
