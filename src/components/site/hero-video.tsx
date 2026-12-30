"use client";

import { useEffect, useRef, useState } from "react";
import {
  heroVideoOverlayStyle,
  heroVideoSource,
  HERO_VIDEO_MOBILE_QUERY,
  type HeroVideoConfig,
} from "@/lib/hero-video";
import { cn } from "@/lib/utils";

/**
 * ویدئوی پس‌زمینه‌ی هیرو — لایه‌ی تمام‌صفحه‌ی بخش اول سایت.
 *
 * استانداردها:
 *  • پوشش کامل فضای هیرو با object-cover (بدون کشیدگی، نسبت تصویر حفظ می‌شود)
 *  • پخش خودکار، بی‌صدا (Muted)، پیوسته (Loop) و بدون کنترل‌های پیش‌فرض
 *  • تصویر Poster تا لحظه‌ی آماده‌شدن ویدئو (سرعت بارگذاری بهتر)
 *  • نسخه‌ی مجزای موبایل/دسکتاپ — انتخاب خودکار بر اساس عرض صفحه
 *  • لایه‌ی Gradient Overlay ظریف (رنگ و شفافیت از پنل مدیر) برای
 *    خوانایی کامل تیتر، توضیحات و دکمه‌ها
 *  • جایگزینی بی‌صدا با پس‌زمینه‌ی عادی سایت اگر پخش خودکار ممکن
 *    نباشد (بدون ارور و بدون تصویر بند‌انگشتی) یا کاربر «کاهش حرکت»
 *    را ترجیح داده باشد
 *  • ورود نرم ویدئو (opacity) — بدون افکت شلوغ
 */
export function HeroVideoBackground({
  config,
  onFailed,
}: {
  config: HeroVideoConfig;
  /** فراخوانی وقتی پخش ویدئو ممکن نیست → هیرو به پس‌زمینه‌ی عادی برمی‌گردد */
  onFailed: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  /** ویدئو در حال پخش است → از حالت محو به‌نرم ظاهر می‌شود */
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // آدرس ویدئوی فعال — موبایل ویدئوی خودش را می‌بیند و در نبودش
  // به ویدئوی دسکتاپ برمی‌گردد (و برعکس)
  const src = heroVideoSource(config, isMobile);

  /* پس از mount: تشخیص پلتفرم (موبایل/دسکتاپ) — در رندر سرور و
     آبیدریشن اولیه حالت دسکتاپ فرض می‌شود تا ناهماهنگی پیش نیاید */
  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia(HERO_VIDEO_MOBILE_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  /* پخش خودکار — با ترجیح «کاهش حرکت» یا ردِ پخش توسط مرورگر،
     بی‌صدا به پس‌زمینه‌ی عادی سایت برمی‌گردیم (onFailed) */
  useEffect(() => {
    if (!mounted) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onFailed();
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    // muted به‌صورت property هم set می‌شود (attribute در SSR برخی
    // مرورگرها را در پخش خودکار متوقف می‌کند)
    v.muted = true;
    if (v.paused) {
      const p = v.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => onFailed());
      }
    }
  }, [mounted, src, onFailed]);

  const overlay = heroVideoOverlayStyle(config.overlayColor, config.overlayOpacity);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* تصویر Poster — از رندر اولیه سرور تا آماده‌شدن ویدئو نمایان
          است و سپس ویدئوی در حال پخش به‌نرم روی آن می‌نشیند */}
      {config.poster ? (
        <img
          src={config.poster}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : null}

      {/* ویدئو — فقط پس از mount رندر می‌شود تا موبایل نسخه‌ی درستِ
          خودش را بارگذاری کند (نه ویدئوی دسکتاپ را) */}
      {mounted && src ? (
        <video
          key={src}
          ref={videoRef}
          src={src}
          poster={config.poster || undefined}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          disablePictureInPicture
          disableRemotePlayback
          controls={false}
          tabIndex={-1}
          onPlaying={() => setPlaying(true)}
          onError={() => onFailed()}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out",
            playing ? "opacity-100" : "opacity-0"
          )}
        />
      ) : null}

      {/* لایه‌ی Gradient Overlay ظریف — رنگ و شفافیت از پنل مدیر؛
          تیره‌تر به سمت پایین تا متن‌ها و دکمه‌ها کاملاً خوانا بمانند */}
      <div className="absolute inset-0" style={{ background: overlay }} />
    </div>
  );
}
