"use client";

import * as React from "react";

/**
 * useVideoViews — شمارنده‌ی بازدید «واقعی» ویدئوها (سمت کاربر)
 *
 * بازدید هر ویدئو دقیقاً با «رویداد پخش» ثبت می‌شود: باز کردن کارت
 * ویدئو، انتخاب ویدئو از صف لیست پخش و پخش خودکار ویدئوی بعدی —
 * هر کدام یک بازدید واقعی است (نه لود صفحه و نه hover).
 *
 * ثبت بازدید fire-and-forget است (شکستش اهمیتی ندارد — مثل نمونه
 * سوال‌ها) و شمارنده‌ی نمایشی هم‌زمان با کلیک یک واحد جلو می‌رود تا
 * کاربر بلافاصله عدد صحیح را ببیند؛ بار بعدی، مقدار از دیتابیس
 * خوانده می‌شود.
 */
export function useVideoViews() {
  /** افزایش‌های محلی این نشست — روی عدد دیتابیسی overlay می‌شود */
  const [bumps, setBumps] = React.useState<Record<string, number>>({});

  /** ثبت یک بازدید برای ویدئوی داده‌شده (فقط در رویداد واقعی پخش صدا زده می‌شود) */
  const registerView = React.useCallback((id: string | null | undefined) => {
    if (!id) return;
    setBumps((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
    void fetch("/api/videos/view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      keepalive: true,
    }).catch(() => {
      /* بازدید ثبت نشد — بی‌اهمیت؛ شمارنده‌ی نمایشی محلی همان می‌ماند */
    });
  }, []);

  /** تعداد بازدید فعلی برای نمایش = مقدار دیتابیس + افزایش‌های همین نشست */
  const viewsOf = React.useCallback(
    (video: { id: string; views: number }): number =>
      video.views + (bumps[video.id] ?? 0),
    [bumps]
  );

  return { registerView, viewsOf };
}
