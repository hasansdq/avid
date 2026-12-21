"use client";

import { useEffect } from "react";

/**
 * نگه‌داشتن اجباری روشنِ صفحه در حین آزمون — حتی وقتی لمس/کلیکی انجام
 * نمی‌شود (پیشگیری از خاموشی/قفل صفحه در موبایل و دسکتاپ).
 *
 * سازوکار: Screen Wake Lock API (کروم/اج/اندروید و سافاری ۱۶.۴+ از جمله iOS).
 *  • قفل هنگام مخفی‌شدن تب خودکار آزاد می‌شود — با بازگشتِ دیده‌شدن دوباره
 *    گرفته می‌شود (document.visibilitychange).
 *  • مرورگرهای بدون پشتیبانی: بی‌اثر و بی‌خطا (best-effort).
 *
 * @param active true یعنی صفحه باید روشن بماند (مثلاً phase === "exam")
 */
export function useKeepAwake(active: boolean): void {
  useEffect(() => {
    if (!active) return;

    type WakeLockSentinel = {
      release: () => Promise<void>;
      released: boolean;
      addEventListener?: (
        type: string,
        listener: () => void
      ) => void;
    };
    type WakeLockNavigator = Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinel> };
    };

    let lock: WakeLockSentinel | null = null;
    let disposed = false;

    const acquire = async () => {
      if (disposed || lock) return;
      try {
        const nav = navigator as WakeLockNavigator;
        if (!nav.wakeLock) return; // مرورگر پشتیبانی نمی‌کند
        lock = await nav.wakeLock.request("screen");
        // آزادشدن توسط سیستم (مثلاً باتری کم) → با دیده‌شدن تب دوباره گرفته می‌شود
        lock.addEventListener?.("release", () => {
          lock = null;
        });
      } catch {
        // رد درخواست (مثلاً تب مخفی) — بی‌صدا رد می‌شود
        lock = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      const current = lock;
      lock = null;
      if (current && !current.released) {
        void current.release().catch(() => undefined);
      }
    };
  }, [active]);
}
