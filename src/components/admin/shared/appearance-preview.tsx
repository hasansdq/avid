"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Tablet,
  X,
  LayoutDashboard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  buildAppearanceCss,
  DEVICE_LABELS,
  type AppearanceConfig,
  type DeviceKey,
  type ThemeMode,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";

/** عرض شبیه‌سازی‌شده‌ی هر دستگاه */
const DEVICE_WIDTHS: Record<DeviceKey, number> = {
  mobile: 390,
  tablet: 820,
  desktop: 1440,
};

const DEVICE_HEIGHTS: Record<DeviceKey, number> = {
  mobile: 760,
  tablet: 1000,
  desktop: 900,
};

/** HTML نمونه‌ی اجزا — بدون Tailwind؛ ظاهر از CSS تولیدی «مدیریت ظاهر» می‌آید */
const SAMPLES_BASE_CSS = `
*{box-sizing:border-box}
body{margin:0;padding:20px;font-family:var(--font-vazir,system-ui),sans-serif;background:var(--background);color:var(--foreground)}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:18px;margin-bottom:14px}
.card h3{margin:0 0 12px;font-size:15px}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}
[data-slot=button]{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:0 16px;font-family:inherit;cursor:pointer;transition:filter .18s,transform .18s}
[data-slot=button] svg{width:var(--btn-icon);height:var(--btn-icon)}
[data-slot=button][data-variant=outline]{background:transparent;border:1px solid var(--input-border-c)}
[data-slot=label]{display:block;margin-top:10px}
[data-slot=input],[data-slot=textarea],[data-slot=select-trigger]{display:block;width:100%;padding:6px 12px;font-family:inherit;margin-top:6px}
[data-slot=checkbox],[data-slot=radio-group-item]{display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--input-border-c);vertical-align:middle;margin-inline-start:6px}
[data-slot=checkbox]::after{content:"✓";color:var(--primary-foreground);font-size:11px}
[data-slot=radio-group-item]{border-radius:9999px}
[data-slot=radio-group-item]::after{content:"";width:40%;height:40%;border-radius:9999px;background:currentColor}
[data-slot=switch]{display:inline-flex;width:36px;height:20px;border-radius:9999px;background:var(--muted);position:relative;vertical-align:middle;margin-inline-start:6px}
[data-slot=switch]::after{content:"";position:absolute;top:2px;inset-inline-start:2px;width:16px;height:16px;border-radius:9999px;background:#fff;transition:inset-inline-start .15s}
[data-slot=switch][data-state=checked]::after{inset-inline-start:18px}
[data-slot=slider]{display:block;width:100%;height:4px;border-radius:9999px;background:var(--muted);position:relative;margin-top:14px}
[data-slot=slider-range]{display:block;height:100%;width:55%;border-radius:9999px}
.muted{color:var(--muted-foreground);font-size:12px}
`;

function samplesHtml(css: string, mode: ThemeMode): string {
  return `<!doctype html><html lang="fa" dir="rtl" class="${mode === "dark" ? "dark" : ""}">
<head><meta charset="utf-8"><style>${SAMPLES_BASE_CSS}${css}</style></head>
<body>
<div class="card">
  <h3>دکمه‌ها</h3>
  <div class="row">
    <button data-slot="button" data-variant="default">دکمه‌ی اصلی</button>
    <button data-slot="button" data-variant="secondary">دکمه‌ی ثانویه</button>
    <button data-slot="button" data-variant="outline">دکمه‌ی خطی</button>
    <button data-slot="button" data-variant="default" disabled>غیرفعال</button>
    <button data-slot="button" data-variant="default" data-loading="true">در حال ارسال</button>
    <button data-slot="button" data-variant="default" style="width:var(--btn-h);padding:0" aria-label="دکمه‌ی آیکونی">●</button>
  </div>
  <p class="muted">حالت‌های Hover / Active / Focus / Disabled / Loading را با ماوس روی دکمه‌ها ببینید.</p>
</div>
<div class="card">
  <h3>فرم‌ها و ورودی‌ها</h3>
  <label data-slot="label">نام و نام خانوادگی</label>
  <input data-slot="input" placeholder="نام خود را وارد کنید">
  <label data-slot="label">مبلغ پرداخت (تومان)</label>
  <input data-slot="input" inputmode="decimal" value="۱٬۲۵۰٬۰۰۰">
  <label data-slot="label">تاریخ تولد</label>
  <input data-slot="input" type="date" value="2026-01-01">
  <label data-slot="label">کد ملی</label>
  <input data-slot="input" aria-invalid="true" value="۱۲۳۴۵۶۷۸۹">
  <p class="muted" style="color:var(--err-c)">کد ملی باید ۱۰ رقم باشد.</p>
  <label data-slot="label">انتخاب‌ها</label>
  <span>گزینه‌ی فعال <span data-slot="checkbox" data-state="checked" style="background:var(--chk-c);border-color:var(--chk-c)"></span></span>
  <span>گزینه‌ی دوم <span data-slot="radio-group-item" data-state="checked" style="color:var(--radio-c)"></span></span>
  <span>اعلان‌ها <span data-slot="switch" data-state="checked" style="background:var(--switch-c)"></span></span>
  <span data-slot="slider"><span data-slot="slider-range" style="background:var(--slider-c)"></span></span>
</div>
<div class="card">
  <h3>رنگ‌بندی و متن</h3>
  <p>رنگ اصلی، رنگ مکمل، پس‌زمینه و حاشیه‌ها از تنظیمات «مدیریت ظاهر» اعمال می‌شوند.</p>
  <p class="muted">متن کم‌رنگ (muted) و <strong style="color:var(--accent-foreground)">رنگ مکمل</strong></p>
</div>
</body></html>`;
}

/**
 * پیش‌نمایش زنده‌ی ظاهر سایت — پنجره‌ی تمام‌صفحه با:
 *  • زبانه‌ی «صفحه سایت»: iframe واقعی سایت + تزریق CSS پیش‌نویس
 *  • زبانه‌ی «نمونه اجزا»: دکمه‌ها/فرم‌ها با همه‌ی حالت‌ها
 *  • سوییچ حالت روشن/تیره و شبیه‌سازی موبایل/تبلت/دسکتاپ
 *  • دکمه‌ی تمام‌صفحه (Fullscreen API) و بستن با ضربدر/Escape
 */
export function AppearancePreview({
  open,
  onOpenChange,
  config,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  config: AppearanceConfig;
}) {
  const [mode, setMode] = useState<ThemeMode>("light");
  const [device, setDevice] = useState<DeviceKey>("desktop");
  const [tab, setTab] = useState<"site" | "components">("site");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const overlayRef = useRef<HTMLDivElement>(null);
  const siteFrameRef = useRef<HTMLIFrameElement>(null);

  const css = useMemo(() => buildAppearanceCss(config), [config]);

  /* تزریق CSS پیش‌نویس + کلاس حالت به iframe سایت */
  useEffect(() => {
    if (!open || tab !== "site") return;
    const frame = siteFrameRef.current;
    if (!frame) return;

    const apply = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      let style = doc.getElementById("avid-preview-theme") as HTMLStyleElement | null;
      if (!style) {
        style = doc.createElement("style");
        style.id = "avid-preview-theme";
        doc.head.appendChild(style);
      }
      style.textContent = css;
      doc.documentElement.classList.toggle("dark", mode === "dark");
      doc.documentElement.style.colorScheme = mode;
      // همگام‌سازی ذخیره‌گاه تمِ سایت داخل iframe — تا next-themes حالت انتخابی را حفظ کند
      try {
        doc.defaultView?.localStorage.setItem("avid-theme-v2", mode);
      } catch {
        /* دسترسی به storage مسدود است — بدون خطا ادامه بده */
      }
    };

    // بلافاصله + تاخیرهای ایمنی + تازه‌سازی دوره‌ای (next-themes/HMR ممکن است
    // کلاس تیره را دوباره بنشاند؛ تا زمانی که پیش‌نمایش باز است اعمال می‌شود)
    apply();
    const t1 = setTimeout(apply, 350);
    const t2 = setTimeout(apply, 900);
    const iv = setInterval(apply, 400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearInterval(iv);
    };
  }, [open, tab, css, mode, reloadKey]);

  /* قفل اسکرول بدنه + Escape */
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  /* همگام‌سازی وضعیت تمام‌صفحه */
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await overlayRef.current?.requestFullscreen();
      }
    } catch {
      /* مرورگر بدون پشتیبانی — همان نمای تمام‌صفحه‌ی CSS باقی می‌ماند */
    }
  };

  const componentsSrc = useMemo(() => samplesHtml(css, mode), [css, mode]);

  if (!open || typeof document === "undefined") return null;

  const frameWidth = Math.min(DEVICE_WIDTHS[device], window.innerWidth - 48);
  const frameHeight = Math.min(DEVICE_HEIGHTS[device], window.innerHeight - 140);

  return createPortal(
    <div
      ref={overlayRef}
      dir="rtl"
      className="fixed inset-0 z-[120] flex flex-col bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="پیش‌نمایش زنده‌ی ظاهر سایت"
    >
      {/* نوار ابزار */}
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-black/60 px-4 py-2.5 text-white">
        <Eye className="size-4.5 shrink-0" />
        <h2 className="ms-1 text-sm font-black">پیش‌نمایش زنده‌ی ظاهر</h2>

        {/* زبانه‌ها */}
        <div className="ms-3 flex rounded-lg bg-white/10 p-0.5">
          <button
            type="button"
            onClick={() => setTab("site")}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-bold transition-colors",
              tab === "site" ? "bg-white text-black" : "text-white/80 hover:text-white"
            )}
          >
            صفحه سایت
          </button>
          <button
            type="button"
            onClick={() => setTab("components")}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-bold transition-colors",
              tab === "components" ? "bg-white text-black" : "text-white/80 hover:text-white"
            )}
          >
            نمونه اجزا
          </button>
        </div>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          {/* حالت روشن/تیره */}
          <div className="flex rounded-lg bg-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setMode("light")}
              aria-pressed={mode === "light"}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors",
                mode === "light" ? "bg-white text-black" : "text-white/80 hover:text-white"
              )}
            >
              <Sun className="size-3.5" />
              روشن
            </button>
            <button
              type="button"
              onClick={() => setMode("dark")}
              aria-pressed={mode === "dark"}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors",
                mode === "dark" ? "bg-white text-black" : "text-white/80 hover:text-white"
              )}
            >
              <Moon className="size-3.5" />
              تیره
            </button>
          </div>

          {/* دستگاه */}
          <div className="flex rounded-lg bg-white/10 p-0.5">
            {(["mobile", "tablet", "desktop"] as DeviceKey[]).map((d) => {
              const Icon = d === "mobile" ? Smartphone : d === "tablet" ? Tablet : Monitor;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDevice(d)}
                  aria-pressed={device === d}
                  title={DEVICE_LABELS[d]}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors",
                    device === d ? "bg-white text-black" : "text-white/80 hover:text-white"
                  )}
                >
                  <Icon className="size-3.5" />
                  <span className="hidden sm:inline">{DEVICE_LABELS[d]}</span>
                </button>
              );
            })}
          </div>

          {tab === "site" ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReloadKey((k) => k + 1)}
              className="text-white hover:bg-white/15 hover:text-white"
              title="بارگذاری مجدد پیش‌نمایش"
            >
              <RefreshCw className="size-4" />
            </Button>
          ) : null}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleFullscreen}
            className="text-white hover:bg-white/15 hover:text-white"
            title={isFullscreen ? "خروج از تمام‌صفحه" : "تمام‌صفحه"}
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-white hover:bg-white/15 hover:text-white"
            title="بستن پیش‌نمایش"
            aria-label="بستن پیش‌نمایش"
          >
            <X className="size-5" />
          </Button>
        </div>
      </header>

      {/* صحنه‌ی پیش‌نمایش */}
      <main className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-4 sm:p-6">
        <div
          className="overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-white/20 transition-[width] duration-300"
          style={{ width: frameWidth, maxWidth: "100%", height: frameHeight }}
        >
          {tab === "site" ? (
            <iframe
              key={reloadKey}
              ref={siteFrameRef}
              src="/"
              title="پیش‌نمایش سایت"
              className="size-full border-0"
            />
          ) : (
            <iframe
              title="نمونه اجزای ظاهر"
              srcDoc={componentsSrc}
              className="size-full border-0"
            />
          )}
        </div>
      </main>

      {/* راهنمای کوتاه */}
      <footer className="border-t border-white/10 bg-black/60 px-4 py-1.5 text-center text-[0.7rem] text-white/60">
        تغییرات پیش‌نویس (ذخیره‌نشده) همان‌جا در پیش‌نمایش اعمال می‌شود —
        عرض قاب، حالت دستگاه را شبیه‌سازی می‌کند و دکمه‌ی تمام‌صفحه، پنجره را
        بی‌حاشیه می‌کند.
      </footer>
    </div>,
    document.body
  );
}

/** دکمه‌ی باز کردن پیش‌نمایش — برای استفاده در سربرگ ماژول */
export function OpenPreviewButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick} variant="outline" className="rounded-xl text-xs font-bold">
      <LayoutDashboard className="size-4" />
      پیش‌نمایش زنده‌ی ظاهر
    </Button>
  );
}
