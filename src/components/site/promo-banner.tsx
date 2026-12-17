"use client";

import * as React from "react";
import Image from "next/image";
import { Check, Copy, PartyPopper, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  faNum,
  remainingParts,
} from "@/lib/promo-banner";

/**
 * PromoBannerMount — بنر تخفیف زمان‌دار بالای هدر سایت (client).
 *
 * چیدمان:
 *  • دسکتاپ — یک ردیف باریک راست‌به‌چپ: تصویر جشنواره (عرض ثابت، راست)،
 *    عنوان + توضیح + کد و دکمه‌ی «کپی» (وسط)، تایمر (چپ) و ضربدر جدا
 *    در لبه‌ی چپ.
 *  • موبایل — بدون تصویر: ردیف اول «عنوان کوتاه + ضربدر»، ردیف دوم
 *    «کد + کپی» راست و تایمر فشرده چپ. در عرض ۳۲۰px هم بدون اسکرول افقی.
 *
 * رفتار:
 *  • تایمر از «زمان مرجع سرور + پایان قطعی UTC» محاسبه می‌شود — رفرش
 *    صفحه، تغییر ساعت دستگاه یا تب جدید مهلت را جابه‌جا نمی‌کند.
 *  • اسکرول ~۸۰px: بنر به‌آرامی جمع می‌شود و هدر با متغیر --promo-h به
 *    بالای صفحه برمی‌گردد (فضای خالی باقی نمی‌ماند).
 *  • رسیدن به مهلت: بنر همان لحظه مخفی و از layout خارج می‌شود.
 *  • ضربدر: بستن برای همان نشست (localStorage).
 */



export interface PromoBannerData {
  id: string;
  title: string;
  description: string;
  mobileTitle: string;
  code: string | null;
  codePercent: number | null;
  codeAmount: number | null;
  linkUrl: string;
  imageUrl: string;
  desktopHeight: number;
  mobileHeight: number;
  desktopImageWidth: number;
  bgColor: string;
  textColor: string;
  accentColor: string;
  timerColor: string;
  animation: boolean;
  dismissible: boolean;
  collapseOnScroll: boolean;
  scrollThreshold: number;
  secondsMode: string;
  animationStyle: string;
  animationIntensity: number;
  imagePosition: string;
  fontFamily: string;
  titleSize: number;
  descSize: number;
  mobileTitleSize: number;
  codeSize: number;
  timerSize: number;
  endMs: number;
  serverNowMs: number;
}

/** تایمر مقاوم — اختلاف ساعت دستگاه با سرور یک‌بار محاسبه و اعمال می‌شود */
function useServerClock(serverNowMs: number): number {
  const [now, setNow] = React.useState(serverNowMs);
  React.useEffect(() => {
    const start = performance.now();
    const tick = () => setNow(serverNowMs + performance.now() - start);
    tick();
    const iv = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", tick); };
  }, [serverNowMs]);
  return now;
}

/** نمایش زمان باقی‌مانده با ارقام فارسی */
function Countdown({
  endMs,
  now,
  color,
  size,
  compact,
  secondsMode,
}: {
  endMs: number;
  now: number;
  color: string;
  size: number;
  compact?: boolean;
  secondsMode: string;
}) {
  const { days, hours, minutes, seconds } = remainingParts(endMs, now);
  const units: [number, string][] = [
    [days, "روز"],
    [hours, "ساعت"],
    [minutes, "دقیقه"],
    [seconds, "ثانیه"],
  ];

  const visibleUnits = secondsMode === "never" || (secondsMode === "lastHour" && endMs - now > 3600000) ? units.slice(0, 3) : units;
  if (compact) {
    // موبایل — یک خط فشرده: «۵روز ۰۸ساعت ۲۴دقیقه»
    const parts = days > 0 ? visibleUnits : visibleUnits.slice(1);
    return (
      <div
        dir="rtl"
        className="flex shrink-0 items-center gap-1 whitespace-nowrap font-bold tabular-nums"
        style={{ color, fontSize: `${size}px` }}
      >
        {parts.map(([v, label]) => (
          <span key={label} className="flex items-center gap-0.5">
            <span>{faNum(v)}</span>
            <span style={{ fontSize: `${Math.max(9, size - 3)}px`, opacity: 0.85 }}>
              {label}
            </span>
          </span>
        ))}
      </div>
    );
  }

  // دسکتاپ — جعبه‌های جدا: «۰۵ روز»
  return (
    <div dir="rtl" className="flex items-center gap-1.5" aria-label="زمان باقی‌مانده کمپین">
      {visibleUnits.map(([v, label]) => (
        <span
          key={label}
          className="flex min-w-[3.1rem] flex-col items-center rounded-lg px-1.5 py-0.5 leading-tight"
          style={{
            color,
            fontSize: `${size}px`,
            background: "rgba(255,255,255,0.10)",
            border: `1px solid ${color}33`,
          }}
        >
          <span className="font-black tabular-nums">
            {faNum(v).padStart?.(2, "۰") ?? faNum(v)}
          </span>
          <span style={{ fontSize: `${Math.max(8, size - 4)}px`, opacity: 0.85 }}>
            {label}
          </span>
        </span>
      ))}
    </div>
  );
}

/** دنباله‌ی شبه‌تصادفی قطعی (LCG) — در سطح ماژول تا بازانتساب متغیر در محدوده‌ی رندر نباشد */
function confettiRandSeq(seed: number, draws: number): number[] {
  let s = seed;
  const out: number[] = [];
  for (let i = 0; i < draws; i += 1) {
    s = (s * 16807) % 2147483647;
    out.push(s / 2147483647);
  }
  return out;
}

/** پس‌زمینه‌ی جشن — ذرات کانفتی ملایم (فقط وقتی animation فعال) */
function FestiveBackground({ color, mode, intensity }: { color: string; mode: string; intensity: number }) {
  const confetti = React.useMemo(() => {
    // pseudo-random deterministic — ۶ قرعه برای هر ذره (left…rotate)
    const rand = confettiRandSeq(7, 14 * 6);
    return Array.from({ length: 14 }, (_, i) => {
      const [left, top, sizeR, delayR, durR, rotateR] = rand.slice(
        i * 6,
        i * 6 + 6
      );
      return {
        id: i,
        left: `${(left * 100).toFixed(1)}%`,
        top: `${(top * 100).toFixed(1)}%`,
        size: 3 + Math.round(sizeR * 3),
        delay: `${(delayR * 3).toFixed(2)}s`,
        dur: `${(2 + durR * 2.5).toFixed(2)}s`,
        rotate: Math.round(rotateR * 90),
      };
    });
  }, []);

  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden" style={{ opacity: intensity / 100 }}>
      {/* موج درخشش متحرک */}
      <span
        className="animate-pulse-glow absolute inset-0"
        style={{
          background: `linear-gradient(100deg, transparent 30%, ${color}26 50%, transparent 70%)`,
        }}
      />
      {mode !== "glow" && confetti.map((c) => (
        <span
          key={c.id}
          className="animate-pulse-glow absolute rounded-[2px]"
          style={{
            left: c.left,
            top: c.top,
            width: c.size,
            height: c.size * 0.6,
            background: mode === "percent" ? "transparent" : color,
            color, fontSize: 10,
            opacity: 0.5,
            transform: `rotate(${c.rotate}deg)`,
            animationDelay: c.delay,
            animationDuration: c.dur,
            animationIterationCount: 1,
          }}
        >{mode === "percent" ? "٪" : null}</span>
      ))}
    </span>
  );
}

export function PromoBanner({ data }: { data: PromoBannerData }) {
  const [dismissed, setDismissed] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [expired, setExpired] = React.useState(false);
  const now = useServerClock(data.serverNowMs);

  // بسته‌شدن نشستی — کلید بر اساس شناسه‌ی کمپین
  const storageKey = `avid:promo-closed:${data.id}`;
  React.useEffect(() => {
    try {
      setDismissed(localStorage.getItem(storageKey) === "1");
    } catch {
      /* localStorage در دسترس نیست */
    }
  }, [storageKey]);

  // اسکرول ~۸۰px → جمع‌شدن نرم بنر؛ بازگشت به بالا → باز شدن
  React.useEffect(() => {
    const onScroll = () => {
      setCollapsed(data.collapseOnScroll && window.scrollY > data.scrollThreshold);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [data.collapseOnScroll, data.scrollThreshold]);

  // انقضا در لحظه — همان‌جا مخفی می‌شود
  React.useEffect(() => {
    setExpired(now >= data.endMs);
  }, [now, data.endMs]);

  // متغیر ارتفاع برای هدر — با جمع‌شدن بنر صفر می‌شود (هدر به بالا برمی‌گردد)
  React.useEffect(() => {
    if ((dismissed && data.dismissible) || expired) {
      document.documentElement.style.setProperty("--promo-h", "0px");
      return;
    }
    const apply = () => {
      const h = window.matchMedia("(min-width: 1024px)").matches
        ? data.desktopHeight
        : data.mobileHeight;
      document.documentElement.style.setProperty(
        "--promo-h",
        collapsed ? "0px" : `${h}px`
      );
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      document.documentElement.style.setProperty("--promo-h", "0px");
    };
  }, [dismissed, expired, collapsed, data.desktopHeight, data.mobileHeight, data.dismissible]);

  if ((dismissed && data.dismissible) || expired) return null;

  const copyCode = async () => {
    if (!data.code) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(data.code);
      ok = true;
    } catch {
      /* Clipboard API در دسترس نیست — تلاش با روش قدیمی‌تر */
      try {
        const ta = document.createElement("textarea");
        ta.value = data.code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {
        /* کپی در این محیط ممکن نیست */
      }
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      /* ignore */
    }
  };

  const discountLabel = data.codePercent
    ? `٪${faNum(data.codePercent)} تخفیف`
    : data.codeAmount
      ? `${data.codeAmount.toLocaleString("fa-IR")} تومان تخفیف`
      : null;

  return (
    <div
      dir="rtl"
      role="region"
      aria-label="بنر تخفیف زمان‌دار"
      inert={collapsed}
      className="fixed inset-x-0 top-0 z-[60] overflow-hidden transition-opacity duration-500 ease-in-out"
      style={{
        height: collapsed ? 0 : undefined,
        pointerEvents: collapsed ? "none" : undefined,
        opacity: collapsed ? 0 : 1,
        background: data.bgColor,
        color: data.textColor,
        fontFamily: data.fontFamily || undefined,
        maxHeight: collapsed ? 0 : "96px",
      }}
    >
      {/* پس‌زمینه‌ی جشن (اختیاری) */}
      {data.animation ? <FestiveBackground color={data.accentColor} mode={data.animationStyle} intensity={data.animationIntensity} /> : null}

      {/* ————— دسکتاپ: یک ردیف باریک ————— */}
      <div
        className="relative mx-auto hidden w-full max-w-7xl items-center gap-3 px-3 lg:flex"
        style={{ height: data.desktopHeight }}
      >
        {/* تصویر جشنواره — سمت راست، ابعاد ثابت */}
        {data.imageUrl ? (
          <span
            className="relative shrink-0 overflow-hidden rounded-lg"
            style={{
              width: data.desktopImageWidth,
              height: Math.max(28, data.desktopHeight - 12),
            }}
          >
            <Image
              src={data.imageUrl}
              alt=""
              fill
              sizes={`${data.desktopImageWidth}px`}
              className="object-cover"
              style={{ objectPosition: data.imagePosition }}
            />
          </span>
        ) : (
          <PartyPopper
            className="size-6 shrink-0"
            style={{ color: data.accentColor }}
            aria-hidden
          />
        )}

        {/* عنوان + توضیح + کد و دکمه‌ی کپی — وسط */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {data.linkUrl ? (
            <a
              href={data.linkUrl}
              className="min-w-0 truncate font-black transition-opacity hover:opacity-80"
              style={{ fontSize: data.titleSize }}
              title={data.title}
            >
              {data.title}
              {discountLabel ? (
                <span style={{ color: data.accentColor }}> — {discountLabel}</span>
              ) : null}
            </a>
          ) : (
            <span
              className="min-w-0 truncate font-black"
              style={{ fontSize: data.titleSize }}
              title={data.title}
            >
              {data.title}
              {discountLabel ? (
                <span style={{ color: data.accentColor }}> — {discountLabel}</span>
              ) : null}
            </span>
          )}
          {data.description ? (
            <span
              className="hidden min-w-0 truncate opacity-80 lg:inline"
              style={{ fontSize: data.descSize }}
            >
              {data.description}
            </span>
          ) : null}

          {data.code ? (
            <button
              type="button"
              onClick={copyCode}
              className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-black transition-transform active:scale-95"
              style={{
                fontSize: Math.min(data.codeSize, 14),
                color: data.bgColor,
                background: data.accentColor,
              }}
              aria-label={`کپی کد تخفیف ${data.code}`}
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              <span dir="ltr" className="min-w-0 truncate tracking-wide">{data.code}</span>
              <span className="opacity-80">
                {copied ? "کپی شد" : "کپی"}
              </span>
            </button>
          ) : null}
        </div>

        {/* تایمر — سمت چپ */}
        <Countdown
          endMs={data.endMs}
          now={now}
          color={data.timerColor}
          size={Math.min(data.timerSize, 16)}
            secondsMode={data.secondsMode}
        />

        {/* ضربدر — لبه‌ی چپ، جدا از تایمر */}
        <button
          type="button"
          onClick={close}
          hidden={!data.dismissible}
          aria-label="بستن بنر تخفیف"
          className="ms-1 flex size-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/15"
          style={{ color: data.textColor }}
        >
          <X className="size-4" />
        </button>
      </div>

      {/* ————— موبایل: دو ردیف فشرده، بدون تصویر ————— */}
      <div
        className="relative flex w-full flex-col justify-center gap-1 px-3 lg:hidden"
        style={{ minHeight: data.mobileHeight }}
      >
        {/* ردیف اول: عنوان کوتاه + ضربدر */}
        <div className="flex items-center gap-2">
          {data.linkUrl ? (
            <a
              href={data.linkUrl}
              className="min-w-0 flex-1 truncate font-black"
              style={{ fontSize: data.mobileTitleSize }}
            >
              {data.mobileTitle}
              {discountLabel ? (
                <span style={{ color: data.accentColor }}> · {discountLabel}</span>
              ) : null}
            </a>
          ) : (
            <span
              className="min-w-0 flex-1 truncate font-black"
              style={{ fontSize: data.mobileTitleSize }}
            >
              {data.mobileTitle}
              {discountLabel ? (
                <span style={{ color: data.accentColor }}> · {discountLabel}</span>
              ) : null}
            </span>
          )}
          <button
            type="button"
            onClick={close}
            hidden={!data.dismissible}
          aria-label="بستن بنر تخفیف"
            className="-me-1 flex size-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/15"
            style={{ color: data.textColor }}
          >
            <X className="size-4" />
          </button>
        </div>

        {/* ردیف دوم: کد + کپی (راست) و تایمر فشرده (چپ) */}
        <div className="flex items-center justify-between gap-2 overflow-hidden">
          {data.code ? (
            <button
              type="button"
              onClick={copyCode}
              className="flex min-w-0 items-center gap-1 rounded-lg px-1 py-0.5 font-black transition-transform active:scale-95"
              style={{
                fontSize: Math.min(data.codeSize, 14),
                color: data.bgColor,
                background: data.accentColor,
              }}
              aria-label={`کپی کد تخفیف ${data.code}`}
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              <span dir="ltr" className="min-w-0 truncate tracking-wide">{data.code}</span>
              <span className="opacity-80">{copied ? "کپی شد" : "کپی"}</span>
            </button>
          ) : (
            <span className="truncate opacity-80" style={{ fontSize: data.descSize }}>
              {data.description}
            </span>
          )}
          <Countdown
            endMs={data.endMs}
            now={now}
            color={data.timerColor}
            size={Math.min(data.timerSize, 11)}
            secondsMode={data.secondsMode}
            compact
          />
        </div>
      </div>
    </div>
  );
}
