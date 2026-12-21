"use client";

import * as React from "react";
import Image from "next/image";
import { Check, Copy, PartyPopper, X } from "lucide-react";
import {
  faNum,
  remainingParts,
} from "@/lib/promo-banner";

/**
 * PromoBanner — بنر تخفیف زمان‌دار بالای هدر سایت (client).
 *
 * چیدمان:
 *  • دسکتاپ — یک ردیف باریک راست‌به‌چپ: باکس تصویر جشنواره (عرض/ارتفاع
 *    مستقل، راست)، عنوان + توضیح + کد و دکمه‌ی «کپی» (وسط)، تایمر (چپ)
 *    و ضربدر جدا در لبه‌ی چپ.
 *  • موبایل — دو ردیف فشرده؛ باکس تصویر (اختیاری، در صورت تنظیم ابعاد
 *    موبایل) کنار عنوان، ردیف دوم «کد + کپی» راست و تایمر فشرده چپ.
 *    در عرض ۳۲۰px هم بدون اسکرول افقی.
 *
 * انیمیشن (بازطراحی‌شده):
 *  • «شین» — نور مورب نرم که هر چند ثانیه از راست به چپ می‌گذرد.
 *  • «کاغذ جشن» — ذرات رنگی با سقوط S-شکل، چرخش دوبعدی و اندازه‌ی
 *    واکنش‌گرا (موبایل ریزتر/کم‌تر)، تکرار بی‌پایان با توزیع فاز.
 *  • «درخشش» — گوی‌های نرم محو‌شده که آرام جابه‌جا و نبض می‌زنند.
 *  • «نشان درصد» — حباب‌های «٪۴۰» که از پایین به بالا شناور می‌شوند.
 *  • شدت (۰ تا ۱۰۰) روی تعداد/شفافیت/سرعت ذرات اعمال می‌شود؛ همه‌ی
 *    انیمیشن‌ها فقط transform/opacity هستند (کامپوزیت GPU) و در
 *    prefers-reduced-motion کاملاً خاموش می‌شوند.
 *  • جمع‌شدن با اسکرول با گذار نرم max-height + opacity انجام می‌شود.
 *
 * رفتار:
 *  • تایمر از «زمان مرجع سرور + پایان قطعی UTC» محاسبه می‌شود — رفرش
 *    صفحه، تغییر ساعت دستگاه یا تب جدید مهلت را جابه‌جا نمی‌کند.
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
  desktopImageHeight: number;
  mobileImageWidth: number;
  mobileImageHeight: number;
  imageFit: string;
  imageScale: number;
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

/** آستانه‌ی دسکتاپ (≥ ۱۰۲۴px) — برای ارتفاع بنر، ذرات و ابعاد باکس تصویر */
function useIsDesktop(): boolean {
  const [isDesktop, setDesktop] = React.useState(true);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return isDesktop;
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

  // دسکتاپ — جعبه‌های جدا: «۰۵ روز» — ثانیه با نبض ملایم تیک می‌زند
  return (
    <div dir="rtl" className="flex items-center gap-1.5" aria-label="زمان باقی‌مانده کمپین">
      {visibleUnits.map(([v, label]) => {
        const isSeconds = label === "ثانیه";
        return (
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
            <span
              key={isSeconds ? `s-${v}` : undefined}
              className={isSeconds ? "promo-tick font-black tabular-nums" : "font-black tabular-nums"}
            >
              {faNum(v).padStart?.(2, "۰") ?? faNum(v)}
            </span>
            <span style={{ fontSize: `${Math.max(8, size - 4)}px`, opacity: 0.85 }}>
              {label}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/* —————————————————— ابزارهای رنگ/تصادف قطعی —————————————————— */

/** دنباله‌ی شبه‌تصادفی قطعی (LCG) — در سطح ماژول تا بازانتساب متغیر در
 *  محدوده‌ی رندر نباشد؛ خروجی SSR و کلاینت یکسان می‌ماند (بدون خطای hydration) */
function confettiRandSeq(seed: number, draws: number): number[] {
  let s = seed;
  const out: number[] = [];
  for (let i = 0; i < draws; i += 1) {
    s = (s * 16807) % 2147483647;
    out.push(s / 2147483647);
  }
  return out;
}

/** hex → rgb برای ساخت تینت‌های هم‌خانواده‌ی رنگ تأکیدی */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "").trim();
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = Number.parseInt(v || "ffd166", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** ترکیب رنگ با سفید (t = 0..1) — برای ذرات روشن‌تر از رنگ تأکیدی */
function tint(hex: string, t: number): string {
  const [r, g, b] = hexToRgb(hex);
  const m = (c: number) => Math.round(c + (255 - c) * t);
  return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}

/** آب‌وهوای جشن — لایه‌ی تزئینی بنر؛ فقط transform/opacity انیمیت می‌شود */
function PromoFestivity({
  accent,
  mode,
  intensity,
  isDesktop,
  percentLabel,
}: {
  accent: string;
  mode: string;
  intensity: number;
  isDesktop: boolean;
  percentLabel: string | null;
}) {
  const k = Math.min(100, Math.max(0, intensity)) / 100; // 0..1
  const speed = 1.3 - 0.55 * k; // شدت بیشتر → کمی سریع‌تر
  const layerOpacity = 0.45 + 0.55 * k;

  /* ——— ذرات کاغذ جشن: سقوط S-شکل + چرخش ——— */
  const confetti = React.useMemo(() => {
    if (mode === "glow") return [];
    const base = isDesktop ? 18 : 11;
    const count = Math.max(3, Math.round(base * (0.3 + 0.7 * k)));
    const rand = confettiRandSeq(mode === "percent" ? 23 : 7, count * 8);
    return Array.from({ length: count }, (_, i) => {
      const [left, durR, delayR, swayR, spinR, sizeR, shapeR, colorR] = rand.slice(i * 8, i * 8 + 8);
      const size = isDesktop
        ? 6 + Math.round(sizeR * 4) // ۶ تا ۱۰ پیکسل دسکتاپ
        : 5 + Math.round(sizeR * 3); // ۵ تا ۸ پیکسل موبایل — درشت‌تر تا دیده شود
      const shape = shapeR < 0.45 ? "rect" : shapeR < 0.75 ? "circle" : "strip";
      const palette = [accent, tint(accent, 0.45), tint(accent, 0.75), "#ffffff", tint(accent, 0.2)];
      return {
        id: i,
        left: 2 + left * 96,
        dur: (6.5 + durR * 4.5) * speed,
        delay: -(delayR * 10),
        sway: Math.round(8 + swayR * (isDesktop ? 16 : 10)),
        spin: (1.8 + spinR * 2.4) * speed,
        size,
        shape,
        color: palette[Math.floor(colorR * palette.length) % palette.length],
        opacity: 0.55 + 0.4 * k,
      };
    });
  }, [mode, k, speed, isDesktop, accent]);

  /* ——— گوی‌های درخشش (حالت glow) ——— */
  const orbs = React.useMemo(() => {
    if (mode !== "glow") return [];
    const base = isDesktop ? 5 : 3;
    const count = Math.max(2, Math.round(base * (0.4 + 0.6 * k)));
    const rand = confettiRandSeq(31, count * 7);
    return Array.from({ length: count }, (_, i) => {
      const [left, top, sizeR, durR, dxR, dyR, delayR] = rand.slice(i * 7, i * 7 + 7);
      const size = (isDesktop ? 46 : 34) + Math.round(sizeR * (isDesktop ? 60 : 40));
      return {
        id: i,
        left: Math.round(left * 88),
        top: Math.round(top * 60) - 30,
        size,
        dur: (5.5 + durR * 4) * speed,
        delay: -(delayR * 8),
        dx: Math.round(10 + dxR * 34),
        dy: Math.round(-6 - dyR * 14),
      };
    });
  }, [mode, k, speed, isDesktop]);

  /* ——— حباب‌های درصد (حالت percent) ——— */
  const bubbles = React.useMemo(() => {
    if (mode !== "percent") return [];
    const base = isDesktop ? 9 : 6;
    const count = Math.max(3, Math.round(base * (0.35 + 0.65 * k)));
    const rand = confettiRandSeq(53, count * 6);
    return Array.from({ length: count }, (_, i) => {
      const [left, durR, delayR, swayR, sizeR] = rand.slice(i * 6, i * 6 + 6);
      return {
        id: i,
        left: 4 + left * 92,
        dur: (5 + durR * 4.5) * speed,
        delay: -(delayR * 9),
        sway: Math.round(6 + swayR * 14),
        fontSize: (isDesktop ? 11 : 9) + Math.round(sizeR * 4),
        opacity: 0.5 + 0.35 * k,
      };
    });
  }, [mode, k, speed, isDesktop]);

  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden"
      style={{ opacity: layerOpacity }}
    >
      {/* موج نور (شین) — در همه‌ی حالت‌ها */}
      <span className="promo-sheen" />

      {mode !== "glow" && confetti.map((c) => (
        <span
          key={`c-${c.id}`}
          className="promo-fall-track"
          style={{
            left: `${c.left}%`,
            animationDuration: `${c.dur.toFixed(2)}s`,
            animationDelay: `${c.delay.toFixed(2)}s`,
            "--promo-sway": `${c.sway}px`,
            "--promo-o": String(c.opacity),
          } as React.CSSProperties}
        >
          <span
            className={
              c.shape === "circle"
                ? "promo-piece promo-piece-circle"
                : c.shape === "strip"
                  ? "promo-piece promo-piece-strip"
                  : "promo-piece promo-piece-rect"
            }
            style={{
              width: c.shape === "strip" ? Math.max(3, Math.round(c.size * 0.45)) : c.size,
              height: c.shape === "strip" ? c.size * 2 : c.shape === "circle" ? c.size : Math.round(c.size * 0.68),
              background: c.color,
              animationDuration: `${c.spin.toFixed(2)}s`,
            }}
          />
        </span>
      ))}

      {orbs.map((o) => (
        <span
          key={`o-${o.id}`}
          className="promo-orb"
          style={{
            left: `${o.left}%`,
            top: `${o.top}%`,
            width: o.size,
            height: o.size,
            background: `radial-gradient(circle at 50% 50%, ${tint(accent, 0.5)} 0%, transparent 70%)`,
            animationDuration: `${o.dur.toFixed(2)}s`,
            animationDelay: `${o.delay.toFixed(2)}s`,
            "--promo-dx": `${o.dx}px`,
            "--promo-dy": `${o.dy}px`,
          } as React.CSSProperties}
        />
      ))}

      {mode === "percent" && bubbles.map((b) => (
        <span
          key={`b-${b.id}`}
          className="promo-rise-track"
          style={{
            left: `${b.left}%`,
            animationDuration: `${b.dur.toFixed(2)}s`,
            animationDelay: `${b.delay.toFixed(2)}s`,
            "--promo-sway": `${b.sway}px`,
            "--promo-o": String(b.opacity),
          } as React.CSSProperties}
        >
          <span
            className="promo-bubble font-black tabular-nums"
            style={{ color: tint(accent, 0.35), fontSize: b.fontSize }}
          >
            {percentLabel ?? "٪"}
          </span>
        </span>
      ))}
    </span>
  );
}

/** باکس تصویر جشنواره — ابعاد مستقل + نحوه‌ی جا شدن + بزرگ‌نمایی */
function PromoImage({
  src,
  alt,
  width,
  height,
  fit,
  scale,
  position,
  rounded,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  fit: string;
  scale: number;
  position: string;
  rounded: string;
}) {
  const fitClass =
    fit === "contain" ? "object-contain" : fit === "fill" ? "object-fill" : "object-cover";
  return (
    <span
      className={`relative shrink-0 overflow-hidden ${rounded} ring-1 ring-inset ring-white/15`}
      style={{ width, height }}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={`${width}px`}
        className={fitClass}
        style={{
          objectPosition: position,
          transform: scale > 100 ? `scale(${scale / 100})` : undefined,
        }}
      />
    </span>
  );
}

export function PromoBanner({ data }: { data: PromoBannerData }) {
  const [dismissed, setDismissed] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [expired, setExpired] = React.useState(false);
  const now = useServerClock(data.serverNowMs);
  const isDesktop = useIsDesktop();

  /** ارتفاع مؤثر بنر برای گذار نرم max-height و متغیر --promo-h */
  const bannerH = isDesktop ? data.desktopHeight : data.mobileHeight;

  /** باکس تصویر — ابعاد هرگز از ارتفاع بنر بزرگ‌تر نمی‌شوند */
  const desktopImg = data.imageUrl
    ? {
        width: data.desktopImageWidth,
        height: Math.min(data.desktopImageHeight, data.desktopHeight - 4),
      }
    : null;
  const mobileImg =
    data.imageUrl && data.mobileImageWidth > 0 && data.mobileImageHeight > 0
      ? {
          width: data.mobileImageWidth,
          height: Math.min(data.mobileImageHeight, data.mobileHeight - 8),
        }
      : null;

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
    document.documentElement.style.setProperty(
      "--promo-h",
      collapsed ? "0px" : `${bannerH}px`
    );
    return () => {
      document.documentElement.style.setProperty("--promo-h", "0px");
    };
  }, [dismissed, expired, collapsed, bannerH, data.dismissible]);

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

  const percentLabel = data.codePercent ? `٪${faNum(data.codePercent)}` : null;
  const imageFit = data.imageFit || "cover";
  const imageScale = Math.min(250, Math.max(100, data.imageScale || 100));

  return (
    <div
      dir="rtl"
      role="region"
      aria-label="بنر تخفیف زمان‌دار"
      inert={collapsed}
      className="fixed inset-x-0 top-0 z-[60] overflow-hidden"
      style={{
        maxHeight: collapsed ? 0 : bannerH,
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : undefined,
        transition:
          "max-height 480ms cubic-bezier(0.4, 0, 0.2, 1), opacity 340ms ease-in-out",
        background: data.bgColor,
        color: data.textColor,
        fontFamily: data.fontFamily || undefined,
        boxShadow: "inset 0 1px rgba(255,255,255,0.07), inset 0 -1px rgba(0,0,0,0.18)",
      }}
    >
      {/* پس‌زمینه‌ی جشن (اختیاری) */}
      {data.animation ? (
        <PromoFestivity
          accent={data.accentColor}
          mode={data.animationStyle}
          intensity={data.animationIntensity}
          isDesktop={isDesktop}
          percentLabel={percentLabel}
        />
      ) : null}

      {/* خط تأکیدی پایین بنر — عمق و جلوه‌ی رنگی */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
        style={{
          background: `linear-gradient(to left, transparent, ${data.accentColor}, transparent)`,
          opacity: 0.6,
        }}
      />

      {/* ————— دسکتاپ: یک ردیف باریک ————— */}
      <div
        className="promo-enter relative mx-auto hidden w-full max-w-7xl items-center gap-3 px-3 lg:flex"
        style={{ height: data.desktopHeight }}
      >
        {/* باکس تصویر جشنواره — سمت راست، ابعاد مستقل */}
        {desktopImg ? (
          <PromoImage
            src={data.imageUrl}
            alt=""
            width={desktopImg.width}
            height={desktopImg.height}
            fit={imageFit}
            scale={imageScale}
            position={data.imagePosition}
            rounded="rounded-lg"
          />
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
              <span className={copied ? "promo-pop inline-flex" : "inline-flex"}>
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </span>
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

      {/* ————— موبایل: دو ردیف فشرده — تصویر اختیاری ————— */}
      <div
        className="promo-enter relative flex w-full flex-col justify-center gap-1 px-3 lg:hidden"
        style={{ minHeight: data.mobileHeight }}
      >
        {/* ردیف اول: باکس تصویر (اختیاری) + عنوان کوتاه + ضربدر */}
        <div className="flex items-center gap-2">
          {mobileImg ? (
            <PromoImage
              src={data.imageUrl}
              alt=""
              width={mobileImg.width}
              height={mobileImg.height}
              fit={imageFit}
              scale={imageScale}
              position={data.imagePosition}
              rounded="rounded-md"
            />
          ) : null}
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
              <span className={copied ? "promo-pop inline-flex" : "inline-flex"}>
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              </span>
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
