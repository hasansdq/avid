/**
 * بنر تخفیف زمان‌دار — ثابت‌ها و ابزارهای مشترک (client-safe)
 *
 * کمپین‌های بنر بالای هدر سایت: صفحات نمایش، وضعیت‌های زمانی و
 * تبدیل تاریخ جلالی (به وقت تهران) ↔ UTC قطعی.
 * تهران از سال ۱۴۰۱ دیگر ساعت تابستانی ندارد → آفست ثابت +03:30.
 */

import { toJalali, toGregorian, JALALI_MONTHS } from "@/lib/jalali";

/* ------------------------------ صفحات ------------------------------ */

/** کلید صفحات عمومی که بنر می‌تواند در آن‌ها نمایش داده شود */
export const PROMO_PAGES = [
  { key: "home", label: "صفحه نخست" },
  { key: "courses", label: "دوره‌ها (ثبت‌نام)" },
  { key: "course", label: "صفحه‌ی جزئیات هر دوره" },
  { key: "videos", label: "ویدئوها" },
  { key: "samples", label: "نمونه سوالات" },
] as const;

export type PromoPageKey = (typeof PROMO_PAGES)[number]["key"];

/** صفحات پیش‌فرض نمایش بنر */
export const DEFAULT_PROMO_PAGES: PromoPageKey[] = ["home", "courses"];

/** صفحاتی که بنر هرگز در آن‌ها نمایش داده نمی‌شود (مدیر/پرداخت/کلاس/پنل) */
export const PROMO_FORBIDDEN_PATHS = [
  "/superadmin",
  "/enroll",
  "/panel",
  "/stream",
  "/join",
  "/certificate",
];

/** کلید صفحه از مسیر فعلی — null یعنی این صفحه بنر ندارد */
export function promoPageKeyOfPath(pathname: string): PromoPageKey | null {
  const p = pathname.split("?")[0] ?? pathname;
  if (p === "/" || p === "") return "home";
  if (p === "/register") return "courses";
  if (p === "/videos") return "videos";
  if (p === "/samples") return "samples";
  if (p.startsWith("/course/")) return "course";
  return null;
}

/** خواندن امن فهرست صفحات از JSON ستون pages */
export function parsePromoPages(json: string): PromoPageKey[] {
  try {
    const parsed: unknown = JSON.parse(json || "[]");
    if (!Array.isArray(parsed)) return [];
    const valid = new Set(PROMO_PAGES.map((x) => x.key as string));
    return parsed.filter(
      (x): x is PromoPageKey => typeof x === "string" && valid.has(x)
    );
  } catch {
    return [];
  }
}

/** سریال‌سازی امن فهرست صفحات به JSON ستون pages */
export function serializePromoPages(pages: PromoPageKey[]): string {
  const valid = new Set(PROMO_PAGES.map((x) => x.key as string));
  return JSON.stringify([...new Set(pages.filter((p) => valid.has(p)))]);
}

/* ------------------------------ وضعیت ------------------------------ */

export type PromoStatus = "draft" | "scheduled" | "active" | "expired";

export const PROMO_STATUS_LABELS: Record<PromoStatus, string> = {
  draft: "پیش‌نویس",
  scheduled: "زمان‌بندی‌شده",
  active: "فعال",
  expired: "منقضی",
};

/** محاسبه‌ی وضعیت از روی رکورد و زمان مرجع */
export function promoStatusOf(
  banner: { published: boolean; startsAt: Date | string; endsAt: Date | string },
  now: Date = new Date()
): PromoStatus {
  if (!banner.published) return "draft";
  const start = new Date(banner.startsAt).getTime();
  const end = new Date(banner.endsAt).getTime();
  if (now.getTime() < start) return "scheduled";
  if (now.getTime() >= end) return "expired";
  return "active";
}

/* --------------------- تهران (UTC+03:30) ↔ UTC --------------------- */

/** آفست ثابت تهران بر حسب دقیقه — بدون ساعت تابستانی */
export const TEHRAN_OFFSET_MINUTES = 210;

export interface JalaliDateTimeParts {
  jy: number;
  jm: number;
  jd: number;
  hour: number;
  minute: number;
}

/** اجزای جلالی + ساعت «به وقت تهران» از یک لحظه‌ی قطعی */
export function utcToTehranParts(utc: Date): JalaliDateTimeParts {
  // انتقال به وقت تهران با آفست ثابت
  const tehran = new Date(utc.getTime() + TEHRAN_OFFSET_MINUTES * 60_000);
  // اجزای UTCِ همان لحظه‌ی شیفت‌شده = اجزای دیواری تهران
  const j = toJalali(new Date(tehran.getUTCFullYear(), tehran.getUTCMonth(), tehran.getUTCDate()));
  return {
    jy: j.jy,
    jm: j.jm,
    jd: j.jd,
    hour: tehran.getUTCHours(),
    minute: tehran.getUTCMinutes(),
  };
}

/** اجزای جلالی + ساعت «به وقت تهران» → لحظه‌ی قطعی UTC */
export function tehranPartsToUtc(parts: JalaliDateTimeParts): Date {
  const g = toGregorian(parts.jy, parts.jm, parts.jd);
  // دیوار تهران به UTC: منهای آفست
  return new Date(
    Date.UTC(
      g.getFullYear(),
      g.getMonth(),
      g.getDate(),
      parts.hour,
      parts.minute,
      0,
      0
    ) - TEHRAN_OFFSET_MINUTES * 60_000
  );
}

/** نمایش شمسی + ساعت برای پنل — مثل «۲۴ آبان ۱۴۰۵ · ۱۴:۳۰» */
export function formatTehranJalali(utc: Date): string {
  const p = utcToTehranParts(utc);
  // تبدیل رقم بدون جداکننده‌ی هزارگان — سال ۱۴۰۵ نباید «۱٬۴۰۵» شود
  const fa = (n: number) =>
    String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const hh = String(p.hour).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const mm = String(p.minute).padStart(2, "0").replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  return `${fa(p.jd)} ${JALALI_MONTHS[p.jm - 1]} ${fa(p.jy)} · ${hh}:${mm}`;
}

/* --------------------------- اعتبارسنجی --------------------------- */

/** بازه‌های مجاز ارتفاع بنر (پیکسل) — با پیش‌نمایش خوانا */
export const PROMO_DESKTOP_HEIGHT_MIN = 40;
export const PROMO_DESKTOP_HEIGHT_MAX = 88;
export const PROMO_MOBILE_HEIGHT_MIN = 56;
export const PROMO_MOBILE_HEIGHT_MAX = 120;
/** باکس تصویر دسکتاپ (پیکسل) */
export const PROMO_IMAGE_WIDTH_MIN = 80;
export const PROMO_IMAGE_WIDTH_MAX = 320;
export const PROMO_IMAGE_HEIGHT_MIN = 24;
export const PROMO_IMAGE_HEIGHT_MAX = 80;
/** باکس تصویر موبایل (پیکسل) — ۰ یعنی بدون تصویر در موبایل */
export const PROMO_MOBILE_IMAGE_WIDTH_MIN = 48;
export const PROMO_MOBILE_IMAGE_WIDTH_MAX = 200;
export const PROMO_MOBILE_IMAGE_HEIGHT_MIN = 24;
export const PROMO_MOBILE_IMAGE_HEIGHT_MAX = 100;
/** بزرگ‌نمایی خود تصویر داخل باکس (درصد) */
export const PROMO_IMAGE_SCALE_MIN = 100;
export const PROMO_IMAGE_SCALE_MAX = 250;
/** نحوه‌ی جا شدن تصویر در باکس */
export const PROMO_IMAGE_FITS = ["cover", "contain", "fill"] as const;
export type PromoImageFit = (typeof PROMO_IMAGE_FITS)[number];

/** اندازه‌ی مجاز متن‌ها (پیکسل) */
export const PROMO_TEXT_SIZE_MIN = 10;
export const PROMO_TEXT_SIZE_MAX = 22;

/** رنگ hex معتبر (#rgb یا #rrggbb) */
export function isValidHexColor(v: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}

/** هم‌پوشانی بازه‌ی زمانی دو کمپین */
export function rangesOverlap(
  a: { startsAt: Date | string; endsAt: Date | string },
  b: { startsAt: Date | string; endsAt: Date | string }
): boolean {
  const a1 = new Date(a.startsAt).getTime();
  const a2 = new Date(a.endsAt).getTime();
  const b1 = new Date(b.startsAt).getTime();
  const b2 = new Date(b.endsAt).getTime();
  return a1 < b2 && b1 < a2;
}

/* ------------------------- تایمر فارسی ------------------------- */

/** زمان باقی‌مانده به اجزای روز/ساعت/دقیقه/ثانیه (فرار از منفی) */
export function remainingParts(
  endMs: number,
  nowMs: number
): { days: number; hours: number; minutes: number; seconds: number } {
  const diff = Math.max(0, endMs - nowMs);
  const seconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
  };
}

/** تبدیل عدد به رقم فارسی دوجانبی */
export function faNum(n: number): string {
  return n.toLocaleString("fa-IR");
}
