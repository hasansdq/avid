"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * بیکن آمار سایت — در layout ریشه‌ی سایت نصب می‌شود و دو کار می‌کند:
 *
 *  ۱) ثبت بازدید: هر «لود صفحه‌ی عمومی» یک بار به POST /api/stats/visit
 *     گزارش می‌شود (مسیرهای پنل مدیریت شمرده نمی‌شوند).
 *  ۲) ضربان حضور: بلافاصله پس از لود و سپس هر ~۵۰ ثانیه، POST
 *     /api/stats/presence فرستاده می‌شود تا بازدیدکننده (واردشده یا
 *     مهمان) تا وقتی تب باز است در شمار «کاربران آنلاین» بماند —
 *     تبِ طولانی‌عمر بدون این ضربان، بعد از ۵ دقیقه از آمار می‌افتاد.
 *
 *  • ارسال fire-and-forget با keepalive است تا حتی هنگام ترکِ سریع صفحه
 *    هم از بین نرود؛ خطا کاملا بی‌صدا نادیده گرفته می‌شود (آمار هرگز
 *    تجربه‌ی سایت را نمی‌شکند).
 *  • از sessionStorage برای جلوگیری از دوباره‌شماریِ «بازآمدن سریعِ همان
 *    صفحه» در همان لحظه (StrictMode دو اجرا) استفاده می‌شود.
 *  • بازگشت از bfcache (pageshow با persisted) ضربان فوری می‌فرستد.
 */

/** فاصله‌ی ضربان حضور — کمتر از پنجره‌ی ۵ دقیقه‌ای و throttle سرور (۳۰s) */
const PRESENCE_INTERVAL_MS = 50_000;

export function VisitBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    // مسیرهای مدیریت جزو «آمار سایت» نیستند (نه بازدید، نه حضور)
    if (pathname.startsWith("/superadmin")) return;

    // ————— ۱) ثبت بازدید صفحه —————
    // دوباره‌شماریِ فوری را می‌بندیم (دو اجرای افکت در StrictMode یا
    // ری‌مانتِ همان لحظه) ولی بازدید واقعیِ بعدی شمرده می‌شود:
    // پنجره‌ی ۱۰ ثانیه‌ای per-path —
    const key = `avid_visit_${pathname}`;
    const now = Date.now();
    let skipVisit = false;
    try {
      const last = Number(sessionStorage.getItem(key) ?? 0);
      if (Number.isFinite(last) && now - last < 10_000) {
        skipVisit = true;
      } else {
        sessionStorage.setItem(key, String(now));
      }
    } catch {
      /* بی‌خطر */
    }

    if (!skipVisit) {
      fetch("/api/stats/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: pathname }),
        keepalive: true,
      }).catch(() => {
        /* آمار هرگز تجربه‌ی سایت را نمی‌شکند */
      });
    }

    // ————— ۲) ضربان حضور (کاربران آنلاین) —————
    const ping = () => {
      fetch("/api/stats/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        keepalive: true,
      }).catch(() => {
        /* بی‌خطر */
      });
    };
    ping(); // لود صفحه = حضور همین حالا
    const timer = setInterval(ping, PRESENCE_INTERVAL_MS);

    // بازگشت از bfcache → ضربان فوری (بازه خودش ادامه دارد)
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) ping();
    };
    window.addEventListener("pageshow", onPageShow);

    return () => {
      clearInterval(timer);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [pathname]);

  return null;
}
