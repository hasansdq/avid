import { NextRequest } from "next/server";

/**
 * ابزارهای استقرار پشت پروکسی معکوس (Apache/nginx — DirectAdmin).
 *
 * Next.js پشت پروکسی فقط «Host» را می‌بیند؛ برای تشخیص HTTPS و ساخت
 * آدرس‌های بیرونی (مثل callback درگاه پرداخت) باید هدرهای استاندارد
 * «X-Forwarded-Proto» و «X-Forwarded-Host» را خودمان بخوانیم —
 * این هدرها توسط Apache (mod_proxy) و nginx تنظیم می‌شوند.
 */

/** آیا درخواست از طریق HTTPS به پروکسی رسیده است؟ */
export function requestSecure(req: NextRequest): boolean {
  const proto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (proto) return proto === "https";
  return req.nextUrl.protocol === "https:";
}

/* ------------------------------------------------------------------ */
/*  SITE_URL / allowed origins (CSRF + socket + payment return URL)     */
/* ------------------------------------------------------------------ */

/**
 * مبدا رسمی سایت — SITE_URL (مثلاً https://academy.example.com).
 * وقتی تنظیم شود، آدرس بازگشت درگاه پرداخت و ریدایرکت‌های پس از پرداخت
 * از همین مقدار ساخته می‌شوند — دیگر به هدرهای قابل‌جعلِ درخواست
 * (Host / X-Forwarded-Host / X-Forwarded-Proto) متکی نیستیم.
 */
export function officialOrigin(): string | null {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin; // بدون مسیر/اسلش انتهایی و با حذف پورت پیش‌فرض
  } catch {
    return null;
  }
}

/** مبداهای اضافه‌ی مجاز (ALLOWED_ORIGINS — جداشده با ویرگول) */
export function extraAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS ?? "";
  const out: string[] = [];
  for (const piece of raw.split(",")) {
    const t = piece.trim();
    if (!t) continue;
    try {
      out.push(new URL(t).origin);
    } catch {
      /* ورودی نامعتبر نادیده گرفته می‌شود */
    }
  }
  return out;
}

/** نرمال‌سازی یک مبدا برای مقایسه (حروف کوچک، بدون اسلش انتهایی) */
export function normalizeOrigin(raw: string): string {
  let t = raw.trim().toLowerCase();
  if (!t) return "";
  if (t.endsWith("/")) t = t.slice(0, -1);
  try {
    const u = new URL(t);
    return u.origin;
  } catch {
    return t;
  }
}

/**
 * الگوهای مبدای مجاز با وایلدکارت — از ALLOWED_ORIGINS.
 * مثال: «https://*.space-z.ai» همه‌ی زیردامنه‌های space-z.ai با همان
 * پروتکل را می‌پذیرد. «*» فقط جایگزینِ «یک بخشِ کامل hostname» می‌شود
 * (نه پیشوند/پسوند آزاد) — یعنی https://*.space-z.ai با
 * https://evil.space-z.ai مطابق است اما با https://space-z.ai.evil.com
 * یا https://space-z.ai نه.
 */
export function allowedOriginPatterns(): string[] {
  const raw = process.env.ALLOWED_ORIGINS ?? "";
  const out: string[] = [];
  for (const piece of raw.split(",")) {
    const t = piece.trim();
    if (t.includes("*")) out.push(t);
  }
  return out;
}

/** تطبیق یک مبدای مشخص با الگوی وایلدکارت */
export function originMatchesPattern(pattern: string, origin: string): boolean {
  try {
    const p = new URL(pattern);
    const o = new URL(origin);
    if (p.protocol !== o.protocol || p.port !== o.port) return false;
    const ph = p.hostname.toLowerCase().split(".");
    const oh = o.hostname.toLowerCase().split(".");
    if (ph.length !== oh.length) return false;
    return ph.every((part, i) => part === "*" || part === oh[i]);
  } catch {
    return false;
  }
}

/**
 * تطبیق «هم‌میزبان» بدون توجه به پروتکل — hostname مبدأ در برابر Host درخواست
 * (یا X-Forwarded-Host پروکسی). پشت پروکسیِ قطع‌کننده‌ی TLS — مثل دامنه‌ی
 * پیش‌نمایش پلتفرم (https://preview-…space-z.ai) که به اپِ http می‌رسد —
 * مبدأ مرورگر https است اما X-Forwarded-Proto از پروکسی داخلی http
 * می‌آید؛ مقایسه‌ی schema-حساس مبدأ را به‌نادرست می‌بندد. معیار «هم‌میزان»
 * همان hostname است — همان چیزی که سرویس‌های سوکت (sameHostOrigin) هم
 * استفاده می‌کنند. کوکی‌های مرورگر فقط برای همان میزبانِ مقصد ارسال
 * می‌شوند، پس تطبیق hostname از CSRF جعل‌ناپذیر است (سایت مهاجم نمی‌تواند
 * هم‌زمان Host مبدأ و کوکی سایت قربانی را بفرستد).
 */
export function originHostMatchesRequest(
  req: NextRequest,
  origin: string
): boolean {
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host");
  if (!host) return false;
  try {
    const o = new URL(origin);
    const originHost =
      o.hostname.toLowerCase() + (o.port ? `:${o.port}` : "");
    const requestHost = host.toLowerCase();
    return (
      originHost === requestHost ||
      originHost === requestHost.replace(/:443$/, "").replace(/:80$/, "")
    );
  } catch {
    return false;
  }
}

/**
 * فهرست مبداهای مجاز برای همین درخواست:
 *  ۱) SITE_URL — مبدا رسمی
 *  ۲) ALLOWED_ORIGINS اضافی
 *  ۳) مبدا خودِ درخواست (Host/پروکسی) — یعنی درخواست‌های هم‌مبدأ
 *  ۴) در محیط غیر production: localhost/127.0.0.1 و مبدا سرور توسعه
 */
export function allowedOriginsFor(req: NextRequest): string[] {
  const list: string[] = [];
  const official = officialOrigin();
  if (official) list.push(official);
  list.push(...extraAllowedOrigins());
  list.push(normalizeOrigin(forwardedOrigin(req)));
  if (req.nextUrl.origin) list.push(normalizeOrigin(req.nextUrl.origin));
  if (process.env.NODE_ENV !== "production") {
    list.push("http://localhost:3000", "http://127.0.0.1:3000");
  }
  return Array.from(new Set(list.filter(Boolean)));
}

/**
 * آیا این مبدأ برای همین درخواست مجاز است؟ — فهرست دقیق (بالا) به‌علاوه‌ی
 * الگوهای وایلدکارت ALLOWED_ORIGINS (مثل https://*.space-z.ai برای دامنه‌ی
 * پیش‌نمایش پلتفرم پشت پروکسی که پروتکل https مبدأ را به اپ نمی‌رساند)،
 * به‌علاوه‌ی «هم‌میزان» بدون توجه به پروتکل (hostname مبدأ = Host درخواست
 * — پروکسیِ قطع‌کننده‌ی TLS دامنه‌ی پیش‌نمایش را پوشش می‌دهد).
 */
export function originAllowedFor(req: NextRequest, origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (allowedOriginsFor(req).includes(normalized)) return true;
  if (allowedOriginPatterns().some((p) => originMatchesPattern(p, normalized)))
    return true;
  return normalized.startsWith("https://") && originHostMatchesRequest(req, normalized);
}

/**
 * مبدا بیرونی درخواست — با احترام به هدرهای پروکسی.
 * برای ساخت URL های بازگشت (callback درگاه، ریدایرکت‌ها) پشت DirectAdmin.
 */
export function forwardedOrigin(req: NextRequest): string {
  // SITE_URL (مبدا رسمی) بر هدرهای درخواست اولویت دارد — آدرس بازگشت
  // پرداخت دیگر به هدرهای دلخواه/قابل‌جعلِ درخواست متکی نیست.
  const official = officialOrigin();
  if (official) return official;
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host");
  if (!host) return req.nextUrl.origin;
  const proto =
    req.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase() ||
    (req.nextUrl.protocol === "https:" ? "https" : "http");
  return `${proto}://${host}`;
}
