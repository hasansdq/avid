import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * محدودیت پایدار نرخ درخواست‌ها (Rate Limiting) — ورود مدیر و شمارنده‌های پایه.
 *
 * «پایدار»: شمارنده‌ها در جدول RateLimitEntry دیتابیس اصلی (SQLite) ذخیره
 * می‌شوند، پس از ری‌استارت هم باقی می‌مانند و به فرآیند/حافظه وابسته نیستند —
 * بدون هیچ وابستگی زیرساختی تازه‌ای (Redis و…).
 *
 * سیاست‌های «ورود مدیر» (شکست رمز/کد) و «بررسی تکراری‌بودن شخص» در این‌جا
 * به‌صورت ثابت تعریف می‌شوند و هرگز از پنل مدیر قابل تغییر نیستند تا محدودکننده‌ی
 * امنیتی مدیر تضعیف نشود. سیاست‌های پیامک/OTP (سهمیه ارسال، فاصله ارسال مجدد،
 * تلاش تایید و محدودکننده‌ی خام) از تنظیمات پیامکی (SmsSettings) خوانده
 * می‌شوند — بخش otp-gate.ts.
 *
 * طراحی: پنجره‌ی ثابت لنگری — اولین تلاش پنجره را باز می‌کند؛ شمارنده تا
 * پایان پنجره فقط افزایش می‌یابد؛ اولین تلاشِ پس از انقضای پنجره، پنجره‌ی
 * تازه را با ۱ آغاز می‌کند. افزایش شمارنده داخل تراکنش (نوشتن SQLite
 * سریالیزه می‌شود) انجام می‌شود تا شمارشِ همزمان از دست نرود.
 *
 * خطای ذخیره‌سازی «بی‌صدا غیرفعال‌کننده» نیست: اگر شمارنده نتوانست ثبت/خوانده
 * شود، نتیجه با storageError برمی‌گردد و فراخواننده با پاسخ موقتِ ۵۰۳
 * (rateStorageError) درخواست را قابل‌تلاش‌مجدد رد می‌کند — پنجره‌ی حمله‌ی
 * همزمان با خطای ذخیره‌سازی باز نمی‌ماند.
 */

/* ---------------- سیاست‌های ثابت (امنیت مدیر — غیرقابل تنظیم) ---------------- */

export interface RatePolicy {
  max: number;
  windowMs: number;
}

export const RATE_LIMITS = {
  /** ورود مدیر — شکست‌های رمز، به‌ازای حساب (نام کاربری) */
  adminLoginUser: { max: 8, windowMs: 15 * 60_000 },
  /** ورود مدیر — شکست‌های رمز، به‌ازای IP (پوشش چرخش نام کاربری) */
  adminLoginIp: { max: 20, windowMs: 15 * 60_000 },
  /** پیش‌بررسی «تکراری‌نبودن شخص در دوره» — به‌ازای IP (فرم ثبت‌نام) */
  participantCheckIp: { max: 120, windowMs: 15 * 60_000 },
} satisfies Record<string, RatePolicy>;

export interface RateResult {
  exceeded: boolean;
  /** ثانیه تا پایان پنجره (برای پیام «بعد از N ثانیه دوباره تلاش کنید») */
  retryAfterSec: number;
  count: number;
  /** خطای ذخیره‌سازی — شمارنده ثبت/خوانده نشد؛ فراخواننده ۵۰۳ موقت بدهد */
  storageError?: boolean;
}

/* ---------------- IP کلاینت — پشت Caddy/Docker با امنیت هدرها ---------------- */

/**
 * اعتبارسنجی و نرمال‌سازی یک مقدار IP —
 *  • IPv4 با بررسی دقیق بازه‌ی هر اکتت
 *  • IPv6 ساده (شامل ::ffff: نگاشت‌شده که به IPv4 تبدیل می‌شود)
 * هر چیز دیگر (دامنه، رشته‌ی تزریقی، خالی) رد می‌شود — مقدار هدر
 * «قابل اعتماد» نیست تا وقتی شکل IP معتبر داشته باشد.
 */
function normalizeIp(raw: string): string | null {
  const ip = raw.trim();
  if (!ip || ip.length > 45) return null;

  // IPv4 نگاشت‌شده در IPv6 (::ffff:192.0.2.1) → همان IPv4
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  const candidate = mapped ? mapped[1] : ip;

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(candidate)) {
    const parts = candidate.split(".");
    for (const part of parts) {
      const n = Number(part);
      if (!Number.isInteger(n) || n < 0 || n > 255 || String(n) !== part) {
        return null;
      }
    }
    return candidate;
  }

  if (candidate.includes(":") && /^[0-9a-fA-F:.]+$/.test(candidate)) {
    return candidate.toLowerCase();
  }
  return null;
}

/**
 * IP واقعی درخواست‌کننده — پشت Caddy (و در صورت استقرار، پشت nginx/Docker).
 *
 * امنیت هدرهای پروکسی:
 *  • Caddy با «header_up X-Forwarded-For {remote_host}» و
 *    «header_up X-Real-IP {remote_host}» کل هدر را با آدرس سوکتِ دیده‌شده‌ی
 *    خودش «بازنویسی» می‌کند — از مسیر مجازی (از بیرون) قابل جعل نیستند.
 *  • اولویت با X-Real-IP است (تک‌مقداری و بازنویسی‌شده توسط Caddy).
 *  • سپس X-Forwarded-For — اما «از راست به چپ»: آخرین مقدار زنجیره توسط
 *    نزدیک‌ترین پروکسی معتمد افزوده/گذاشته شده است؛ مقدار اول زنجیره
 *    قابل‌جعل توسط کلاینت است و هرگز استفاده نمی‌شود (رفع ضعف پیاده‌سازی
 *    قبلی که مقدار اول را می‌خواند).
 *  • مقادیر نامعتبر (دامنه/رشته‌ی تزریقی) رد می‌شوند؛ بدون پروکسی → «local».
 */
export function clientIpOf(req: NextRequest): string {
  const real = normalizeIp(req.headers.get("x-real-ip") ?? "");
  if (real) return real;

  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",");
    for (let i = parts.length - 1; i >= 0; i--) {
      const ip = normalizeIp(parts[i]);
      if (ip) return ip;
    }
  }
  return "local";
}

/* ---------------- هسته‌ی شمارنده ---------------- */

/** حذف فرصت‌طلبانه‌ی ردیف‌های خیلی کهنه (جدول کوچک می‌ماند) */
async function pruneStale(): Promise<void> {
  try {
    await db.rateLimitEntry.deleteMany({
      where: { windowStart: { lt: new Date(Date.now() - 24 * 3600_000) } },
    });
  } catch {
    /* بهترین تلاش */
  }
}

function resultOf(
  entry: { count: number; windowStart: Date } | null,
  policy: RatePolicy
): RateResult {
  if (!entry) return { exceeded: false, retryAfterSec: 0, count: 0 };
  const elapsed = Date.now() - entry.windowStart.getTime();
  const retryAfterSec =
    elapsed >= policy.windowMs ? 0 : Math.ceil((policy.windowMs - elapsed) / 1000);
  return {
    exceeded: entry.count > policy.max,
    retryAfterSec: Math.max(retryAfterSec, 1),
    count: entry.count,
  };
}

/**
 * افزایش شمارنده (اتمیک) — نتیجه شامل «تجاوز از سقف» است.
 *
 * پیاده‌سازی: UPSERT تک‌دستوری با RETURNING — بدون تراکنش تعاملی.
 * چرا؟ تراکنش تعاملی Prisma روی SQLite زیر بارِ همزمان (مثلاً ۱۰۰ دانشجوی
 * هم‌زمان روی کلید IP مشترک) دچار رقابت قفل می‌شود و «database is locked»
 * می‌دهد؛ دستور واحدِ زیر در خودِ SQLite اتمیک اجرا می‌شود (نویسنده‌های
 * همزمان به‌صورت صف بومی سریال می‌شوند) پس:
 *  • ردیف نبود → ایجاد با count=1 و شروع پنجره؛
 *  • ردیف بود و پنجره‌ی کهنه → ریست به count=1 و پنجره‌ی نو؛
 *  • ردیف بود و پنجره‌ی فعال → count+1 (پنجره دست‌نخورده).
 * مقدار نهایی count/windowStart با RETURNING در همان دستور برمی‌گردد —
 * هیچ پنجره‌ی خواندن-نوشتن جداگانه‌ای برای از دست دادن نیست.
 */
export async function hitRate(key: string, policy: RatePolicy): Promise<RateResult> {
  try {
    if (Math.random() < 1 / 16) await pruneStale();
    const now = Date.now();
    const cutoff = now - policy.windowMs;
    const rows = (await db.$queryRawUnsafe(
      `INSERT INTO RateLimitEntry (key, windowStart, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN windowStart <= ? THEN 1 ELSE count + 1 END,
         windowStart = CASE WHEN windowStart <= ? THEN ? ELSE windowStart END
       RETURNING count, windowStart`,
      key,
      now,
      cutoff,
      cutoff,
      now
    )) as { count: number; windowStart: Date | string | number }[];
    const row = rows[0];
    if (!row) return { exceeded: false, retryAfterSec: 0, count: 0 };
    return resultOf(
      { count: Number(row.count), windowStart: new Date(row.windowStart) },
      policy
    );
  } catch {
    // خطای ذخیره‌سازی — محدودکننده بی‌صدا غیرفعال نمی‌شود؛ فراخواننده
    // با rateStorageError پاسخ موقت ۵۰۳ می‌دهد.
    return { exceeded: false, retryAfterSec: 0, count: 0, storageError: true };
  }
}

/** خواندنی — آیا کلید همین الان مسدود است؟ (بدون افزایش شمارنده) */
export async function checkRate(key: string, policy: RatePolicy): Promise<RateResult> {
  try {
    const entry = await db.rateLimitEntry.findUnique({ where: { key } });
    if (!entry) return { exceeded: false, retryAfterSec: 0, count: 0 };
    const elapsed = Date.now() - entry.windowStart.getTime();
    if (elapsed >= policy.windowMs) return { exceeded: false, retryAfterSec: 0, count: 0 };
    return resultOf(entry, policy);
  } catch {
    return { exceeded: false, retryAfterSec: 0, count: 0, storageError: true };
  }
}

/**
 * آزادسازی رزرو شمارنده (کاهش اتمیک، بدون رفتن زیر صفر) — برای الگوی
 * «رزرو در دروازه، تایید پس از تحویل واقعی»: سهمیه‌ی ارسال پیامک در دروازه
 * به‌صورت اتمیک رزرو می‌شود؛ اگر ارسال واقعی انجام نشد (ردشده/شکست تحویل)
 * همین‌جا آزاد می‌گردد تا «فقط پیامک‌های تحویل‌شده» سهمیه مصرف کنند —
 * و هم‌زمان هیچ پرشِ همزمانی (گذشتن از سقف) رخ ندهد.
 */
export async function releaseRate(key: string): Promise<void> {
  try {
    await db.$executeRawUnsafe(
      `UPDATE RateLimitEntry SET count = count - 1 WHERE key = ? AND count > 0`,
      key
    );
  } catch {
    /* بهترین تلاش — نبودِ ردیف هم بی‌خطر است */
  }
}

/**
 * پاک‌کردن شمارنده‌ی یک کلید — فقط توسط مدیر (رفع محدودیت) و پس از
 * «شکست تحویل پیامک» (تا قفل ارسال مجدد مانع تلاش دوباره نشود) صدا زده
 * می‌شود؛ هرگز مسیر کاربر عادی به آن دسترسی ندارد.
 */
export async function clearRate(key: string): Promise<void> {
  try {
    await db.rateLimitEntry.deleteMany({ where: { key } });
  } catch {
    /* بهترین تلاش — نبودِ ردیف هم بی‌خطر است */
  }
}

/* ---------------- پاسخ‌های استاندارد محدودیت ---------------- */

/**
 * پاسخ ۴۲۹ استاندارد محدودیت — همراه با errorKind برای تفکیک سمت کلاینت
 * (شمارش معکوس، پیام مناسب) و هدر Retry-After.
 */
export function rateLimitedResponse(
  message: string,
  opts?: { retryAfterSec?: number; errorKind?: string }
): NextResponse {
  const retryAfterSec = Math.max(1, Math.min(Math.round(opts?.retryAfterSec ?? 60), 86_400));
  return NextResponse.json(
    {
      error: message,
      errorKind: opts?.errorKind ?? "rate-limited",
      retryAfterSec,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "Cache-Control": "no-store",
      },
    }
  );
}

/* ---------------- پاسخ ۵۰۳ (خطای موقت ذخیره‌سازی محدودکننده) ---------------- */

/**
 * پاسخ خطای موقت برای وقتی که شمارنده‌ی محدودیت نتوانست در دیتابیس
 * ثبت/خوانده شود — محدودکننده «بی‌صدا غیرفعال» نمی‌شود؛ درخواست با
 * پاسخ ۵۰۳ قابل‌تلاش‌مجدد رد می‌شود.
 */
export function rateStorageError(): NextResponse {
  return NextResponse.json(
    {
      error:
        "خطای موقت در ذخیره‌سازی؛ لطفاً چند لحظه دیگر دوباره تلاش کنید.",
      errorKind: "storage",
    },
    {
      status: 503,
      headers: { "Retry-After": "10", "Cache-Control": "no-store" },
    }
  );
}
