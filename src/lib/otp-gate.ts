import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSmsSettings } from "@/lib/sms";
import { findActiveOtp, deleteActiveOtp, type OtpPurpose } from "@/lib/user-auth";
import {
  clientIpOf,
  checkRate,
  clearRate,
  hitRate,
  releaseRate,
  rateLimitedResponse,
  rateStorageError,
  type RatePolicy,
} from "@/lib/rate-limit";

/**
 * دروازه‌ی یکپارچه‌ی محدودیت نرخ برای «همه‌ی» مسیرهای ارسال و تایید OTP —
 * ورود/ثبت‌نام کاربر، ورود پنل، مرحله‌ی دوم ورود مدیر و تایید شماره‌ی مدیر.
 *
 * سیاست‌ها (پیش‌فرض، قابل تنظیم از پنل مدیر ← ماژول پیامکی ← تب محدودیت‌ها):
 *  • سهمیه ارسال پیامک هر شماره: ۱۰ مرتبه در ساعت
 *  • سهمیه ارسال پیامک هر IP: ۲۰۰ مرتبه در ساعت
 *  • فاصله‌ی ارسال مجدد پیامک: ۶۰ ثانیه (قفل اتمیک به‌ازای شماره)
 *  • تلاش تایید کد هر شماره: ۲۰ مرتبه در ۱۵ دقیقه
 *  • تلاش تایید کد هر IP: ۳۰۰ مرتبه در ۱۵ دقیقه
 *  • محدودکننده‌ی مستقل درخواست‌های خام هر IP: ۶۰۰ در ساعت (ارسال) —
 *    همه‌ی درخواست‌ها حتی ردشده/نامعتبر را می‌شمارد تا سوءاستفاده قطع شود؛
 *    سهمیه‌ی واقعی پیامک را مصرف نمی‌کند.
 *
 * اصل «مصرف‌نشدن سهمیه برای درخواست‌های بی‌نتیجه»:
 *  درخواست‌های زودهنگام (داخل فاصله‌ی ارسال مجدد)، تکراری (قفل همزمانی)،
 *  ردشده (اعتبارسنجی/سهمیه/حساب مسدود) و شکست تحویل سرویس پیامک، هرگز
 *  شمارنده‌ی سهمیه‌ی ارسال را افزایش نمی‌دهند — سهمیه فقط با «تحویل واقعی
 *  پیامک» (یا صدور کد در حالت نمایشی توسعه) مصرف می‌شود.
 *
 * امنیت مدیر: شمارنده‌های شکستِ «ورود مدیر» (به‌ازای حساب و IP) جدا و
 * ثابت‌اند (RATE_LIMITS در rate-limit.ts) و این دروازه به آن‌ها دست نمی‌زند.
 */

/* ------------------------------------------------------------------ */
/*                     سیاست‌ها — از تنظیمات پیامکی                    */
/* ------------------------------------------------------------------ */

export interface OtpPolicies {
  /** سهمیه ارسال پیامک — هر شماره (پنجره: ۱ ساعت) */
  otpRequestPhone: RatePolicy;
  /** سهمیه ارسال پیامک — هر IP (پنجره: ۱ ساعت) */
  otpRequestIp: RatePolicy;
  /** فاصله‌ی ارسال مجدد (قفل اتمیک، max=1) */
  otpResendLock: RatePolicy;
  /** تلاش تایید کد — هر شماره (پنجره: ۱۵ دقیقه) */
  otpVerifyPhone: RatePolicy;
  /** تلاش تایید کد — هر IP (پنجره: ۱۵ دقیقه) */
  otpVerifyIp: RatePolicy;
  /** محدودکننده‌ی خام — هر IP (پنجره: ۱ ساعت) */
  rawRequestIp: RatePolicy;
}

/** محدوده‌های مجاز تنظیم مدیر — پایین‌تر از این مقادیر امنیت به خطر می‌افتد */
export const POLICY_BOUNDS = {
  otpMaxPerPhone: { min: 1, max: 100 },
  otpMaxPerIp: { min: 5, max: 10_000 },
  otpResendSec: { min: 30, max: 3_600 },
  otpVerifyMaxPerPhone: { min: 3, max: 200 },
  otpVerifyMaxPerIp: { min: 10, max: 10_000 },
  otpRawMaxPerIp: { min: 100, max: 100_000 },
} as const;

const HOUR_MS = 60 * 60_000;
const QUARTER_MS = 15 * 60_000;

function clampBound(
  value: number,
  bound: { min: number; max: number },
  fallback: number
): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(Math.max(Math.round(value), bound.min), bound.max);
}

/** سیاست‌های مؤثر از تنظیمات پیامکی (با همان کش ۱۰ ثانیه‌ایِ ماژول پیامک) */
export async function getOtpPolicies(): Promise<OtpPolicies> {
  let s: {
    otpMaxPerPhone: number;
    otpMaxPerIp: number;
    otpResendSec: number;
    otpVerifyMaxPerPhone: number;
    otpVerifyMaxPerIp: number;
    otpRawMaxPerIp: number;
  };
  try {
    const settings = await getSmsSettings();
    s = {
      otpMaxPerPhone: clampBound(
        settings.otpMaxPerPhone,
        POLICY_BOUNDS.otpMaxPerPhone,
        10
      ),
      otpMaxPerIp: clampBound(settings.otpMaxPerIp, POLICY_BOUNDS.otpMaxPerIp, 200),
      otpResendSec: clampBound(
        settings.otpResendSec,
        POLICY_BOUNDS.otpResendSec,
        60
      ),
      otpVerifyMaxPerPhone: clampBound(
        settings.otpVerifyMaxPerPhone,
        POLICY_BOUNDS.otpVerifyMaxPerPhone,
        20
      ),
      otpVerifyMaxPerIp: clampBound(
        settings.otpVerifyMaxPerIp,
        POLICY_BOUNDS.otpVerifyMaxPerIp,
        300
      ),
      otpRawMaxPerIp: clampBound(
        settings.otpRawMaxPerIp,
        POLICY_BOUNDS.otpRawMaxPerIp,
        600
      ),
    };
  } catch {
    // خطای خواندن تنظیمات → پیش‌فرض‌های امن (هرگز مسیر را باز نمی‌گذارد)
    s = {
      otpMaxPerPhone: 10,
      otpMaxPerIp: 200,
      otpResendSec: 60,
      otpVerifyMaxPerPhone: 20,
      otpVerifyMaxPerIp: 300,
      otpRawMaxPerIp: 600,
    };
  }
  return {
    otpRequestPhone: { max: s.otpMaxPerPhone, windowMs: HOUR_MS },
    otpRequestIp: { max: s.otpMaxPerIp, windowMs: HOUR_MS },
    otpResendLock: { max: 1, windowMs: s.otpResendSec * 1000 },
    otpVerifyPhone: { max: s.otpVerifyMaxPerPhone, windowMs: QUARTER_MS },
    otpVerifyIp: { max: s.otpVerifyMaxPerIp, windowMs: QUARTER_MS },
    rawRequestIp: { max: s.otpRawMaxPerIp, windowMs: HOUR_MS },
  };
}

/* ------------------------------------------------------------------ */
/*        انواع مشترک پاسخ — تفکیک خطا برای فرم‌های سایت               */
/* ------------------------------------------------------------------ */

export type OtpErrorKind =
  | "raw-limited" // محدودکننده‌ی خام درخواست‌ها (IP)
  | "rate-limited" // سهمیه‌ی ارسال/تایید پر شده
  | "too-early" // داخل فاصله‌ی ارسال مجدد
  | "storage"; // خطای موقت ذخیره‌سازی

export interface OtpGateRejection {
  status: number;
  error: string;
  errorKind: OtpErrorKind;
  retryAfterSec: number;
}

/** قالب‌بندی زمان انتظار به فارسی — ثانیه یا دقیقه+ثانیه */
export function faWaitTime(totalSec: number): string {
  const sec = Math.max(1, Math.round(totalSec));
  if (sec < 90) return `${sec} ثانیه`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) {
    return rem > 0 ? `${min} دقیقه و ${rem} ثانیه` : `${min} دقیقه`;
  }
  const hr = Math.floor(min / 60);
  const minRem = min % 60;
  return minRem > 0 ? `${hr} ساعت و ${minRem} دقیقه` : `${hr} ساعت`;
}

/** ساخت پاسخ JSON از ردِ دروازه — با هدر Retry-After و بدون کش */
export function otpGateResponse(rejection: OtpGateRejection): NextResponse {
  const retryAfterSec = Math.max(1, Math.min(rejection.retryAfterSec, 86_400));
  return NextResponse.json(
    {
      error: rejection.error,
      errorKind: rejection.errorKind,
      retryAfterSec,
    },
    {
      status: rejection.status,
      headers: {
        "Retry-After": String(retryAfterSec),
        "Cache-Control": "no-store",
      },
    }
  );
}

/* ------------------------------------------------------------------ */
/*      ۱) محدودکننده‌ی خام — همه‌ی درخواست‌ها، حتی نامعتبرها          */
/* ------------------------------------------------------------------ */

/**
 * دروازه‌ی «درخواست خام» — در ابتدای هر مسیر ارسال/تایید OTP و پیش از هر
 * اعتبارسنجی صدا زده می‌شود؛ «همه‌ی» درخواست‌ها (معتبر، نامعتبر، ردشده،
 * زودهنگام و تکراری) را به‌ازای IP می‌شمارد تا بار مستقیم روی دیتابیس و
 * سرویس پیامک محدود بماند. این شمارنده مستقل است و سهمیه‌ی ارسال پیامک
 * را مصرف نمی‌کند (بند ۲ سیاست).
 */
export async function otpRawGate(
  scope: "send" | "verify",
  ip: string
): Promise<OtpGateRejection | null> {
  const policies = await getOtpPolicies();
  const raw = await hitRate(`raw-otp-${scope}:ip:${ip}`, policies.rawRequestIp);
  if (raw.storageError) {
    return {
      status: 503,
      error: "خطای موقت در ذخیره‌سازی؛ لطفاً چند لحظه دیگر دوباره تلاش کنید.",
      errorKind: "storage",
      retryAfterSec: 10,
    };
  }
  if (raw.exceeded) {
    return {
      status: 429,
      error: `تعداد درخواست‌های ارسالی از این شبکه بیش از حد مجاز است؛ حدود ${faWaitTime(
        raw.retryAfterSec
      )} دیگر دوباره تلاش کنید.`,
      errorKind: "raw-limited",
      retryAfterSec: raw.retryAfterSec,
    };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*        ۲) دروازه‌ی ارسال — سهمیه + قفل فاصله‌ی ارسال مجدد           */
/* ------------------------------------------------------------------ */

/**
 * دروازه‌ی ارسال کد — پس از اعتبارسنجی ورودی‌ها و پیش از صدور/ارسال کد:
 *  ۱) «رزرو اتمیک» سهمیه‌ی ارسال (شماره + IP) — شمارنده همان‌جا اتمیک
 *     افزایش می‌یابد و از سقف عبور نکند (برخلاف بررسیِ فقط-خواندنی که زیر
 *     بار همزمان می‌توانست از سقف بگذرد). اگر درخواست در همین مرحله رد
 *     شود یا ارسال واقعی انجام نگیرد، رزرو با releaseRate آزاد می‌گردد —
 *     پس «فقط پیامک تحویل‌شده» سهمیه مصرف می‌کند (بند ۲ سیاست)؛
 *  ۲) قفل اتمیک فاصله‌ی ارسال مجدد به‌ازای شماره (پیشگیری از ارسال‌های
 *     همزمان/تکراری — دو درخواست هم‌زمان فقط یکی را عبور می‌دهد).
 *
 * نتیجه‌ی null یعنی مجاز؛ در غیر این صورت فراخواننده باید همان‌جا
 * otpGateResponse(rejection) را برگرداند.
 */
export async function otpSendGate(
  phone: string,
  ip: string
): Promise<OtpGateRejection | null> {
  const policies = await getOtpPolicies();
  const phoneKey = `otp-req:p:${phone}`;
  const ipKey = `otp-req:ip:${ip}`;

  // — رزرو اتمیک سهمیه‌ی شماره —
  const byPhone = await hitRate(phoneKey, policies.otpRequestPhone);
  if (byPhone.storageError) {
    return storageRejection();
  }
  if (byPhone.exceeded) {
    // درخواست ردشده سهمیه نمی‌سوزاند — رزرو آزاد می‌شود
    await releaseRate(phoneKey);
    return {
      status: 429,
      error: `سهمیه‌ی ارسال پیامک برای این شماره موبایل در یک ساعت گذشته پر شده است؛ حدود ${faWaitTime(
        byPhone.retryAfterSec
      )} دیگر دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.`,
      errorKind: "rate-limited",
      retryAfterSec: byPhone.retryAfterSec,
    };
  }

  // — رزرو اتمیک سهمیه‌ی IP —
  const byIp = await hitRate(ipKey, policies.otpRequestIp);
  if (byIp.storageError) {
    await releaseRate(phoneKey);
    return storageRejection();
  }
  if (byIp.exceeded) {
    await releaseRate(phoneKey);
    await releaseRate(ipKey);
    return {
      status: 429,
      error: `سهمیه‌ی ارسال پیامک از این شبکه (IP) پر شده است؛ حدود ${faWaitTime(
        byIp.retryAfterSec
      )} دیگر دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.`,
      errorKind: "rate-limited",
      retryAfterSec: byIp.retryAfterSec,
    };
  }

  // — قفل اتمیک فاصله‌ی ارسال مجدد — هر شماره در هر فاصله فقط یک پیامک —
  // دو درخواست هم‌زمان: اولی قفل را می‌گیرد (count=1) و دومی رد می‌شود
  // (count=2 > max=1)؛ درنتیجه هرگز دو پیامک هم‌زمان ارسال نمی‌شود.
  const lock = await hitRate(`otp-lock:${phone}`, policies.otpResendLock);
  if (lock.storageError) {
    await releaseRate(phoneKey);
    await releaseRate(ipKey);
    return storageRejection();
  }
  if (lock.exceeded) {
    // زودهنگام — قفل شمرده می‌شود (عمداً، تا چرخش سریع بسته بماند) اما
    // رزرو سهمیه آزاد می‌شود؛ چون پیامکی ارسال نشده است
    await releaseRate(phoneKey);
    await releaseRate(ipKey);
    return {
      status: 429,
      error: `کد تایید قبلی برای این شماره ارسال شده است؛ حدود ${faWaitTime(
        lock.retryAfterSec
      )} دیگر دوباره درخواست دهید.`,
      errorKind: "too-early",
      retryAfterSec: lock.retryAfterSec,
    };
  }

  return null;
}

/** پاسخ ردِ خطای ذخیره‌سازی (مشترک دروازه‌ها) */
function storageRejection(): OtpGateRejection {
  return {
    status: 503,
    error: "خطای موقت در ذخیره‌سازی؛ لطفاً چند لحظه دیگر دوباره تلاش کنید.",
    errorKind: "storage",
    retryAfterSec: 10,
  };
}

/** نتیجه‌ی ارسال برای commit سهمیه */
export type OtpSendOutcomeKind =
  | "delivered" // پیامک واقعاً تحویل مخابرات شد → مصرف سهمیه
  | "demo" // حالت نمایشی توسعه: کد صادر و برگردانده شد → مصرف سهمیه
  | "failed"; // سرویس پیامک تحویل نداد → بدون مصرف سهمیه + رفع قفل

/**
 * ثبت نتیجه‌ی ارسال — پس از تلاش واقعی ارسال صدا زده می‌شود:
 *  • delivered/demo → سهمیه‌ها از قبل «رزرو» شده‌اند و نهایی می‌شوند؛
 *  • failed → سرویس پیامک تحویل نداد: قفل ارسال فوراً رفع و رزرو سهمیه‌های
 *    شماره/IP آزاد می‌شود تا کاربر بدون انتظارِ ۶۰ ثانیه بتواند دوباره
 *    تلاش کند و سهمیه‌ای مصرف نشده باشد (پیامکی دریافت نکرده است).
 */
export async function otpSendCommit(
  phone: string,
  ip: string,
  outcome: OtpSendOutcomeKind
): Promise<void> {
  if (outcome === "failed") {
    await clearRate(`otp-lock:${phone}`);
    await releaseRate(`otp-req:p:${phone}`);
    await releaseRate(`otp-req:ip:${ip}`);
  }
  // delivered/demo → رزروها نهایی‌اند (در دروازه اتمیک شمرده شدند)
}

/* ------------------------------------------------------------------ */
/*        ۳) دروازه‌ی تایید — سهمیه‌ی تلاش به‌ازای شماره و IP          */
/* ------------------------------------------------------------------ */

/**
 * دروازه‌ی تایید کد — پیش از بررسی کد صدا زده می‌شود:
 *  • اگر کدِ فعالی برای این شماره/هدف وجود ندارد، هیچ شمرده نمی‌شود
 *    (چیزی برای تایید وجود ندارد؛ خودِ تابع تایید خطای مناسب می‌دهد)؛
 *  • در غیر این صورت «هر تلاش واقعی» به‌صورت اتمیک در شمارنده‌ی شماره و
 *    IP ثبت می‌شود و عبور از سقف همان‌جا ۴۲۹ می‌دهد — تلاش‌های موفق و
 *    ناموفق هر دو شمرده می‌شوند (تلاش واقعی است)، اما درخواست‌های بدون
 *    کد فعال (منقضی/حذف‌شده) سهمیه را مصرف نمی‌کنند.
 */
export async function otpVerifyGate(
  phone: string,
  purpose: OtpPurpose,
  ip: string
): Promise<OtpGateRejection | null> {
  const policies = await getOtpPolicies();

  // بدون کد فعال، تلاشی برای شمردن نیست — تابع تایید خودش خطا می‌دهد
  const active = await findActiveOtp(phone, purpose).catch(() => null);
  if (!active) return null;

  // تلاش واقعی → شمارش اتمیک (افزایش + بررسی سقف در یک عملیات)
  const byPhone = await hitRate(
    `otp-verify:p:${phone}`,
    policies.otpVerifyPhone
  );
  const byIp = await hitRate(`otp-verify:ip:${ip}`, policies.otpVerifyIp);
  if (byPhone.storageError || byIp.storageError) {
    return {
      status: 503,
      error: "خطای موقت در ذخیره‌سازی؛ لطفاً چند لحظه دیگر دوباره تلاش کنید.",
      errorKind: "storage",
      retryAfterSec: 10,
    };
  }
  if (byPhone.exceeded || byIp.exceeded) {
    const r = byPhone.exceeded ? byPhone : byIp;
    const reason = byPhone.exceeded
      ? "تلاش‌های تایید کد برای این شماره موبایل بیش از حد مجاز بوده است"
      : "تلاش‌های تایید کد از این شبکه (IP) بیش از حد مجاز بوده است";
    return {
      status: 429,
      error: `${reason}؛ حدود ${faWaitTime(
        r.retryAfterSec
      )} دیگر دوباره تلاش کنید یا کد جدید درخواست دهید.`,
      errorKind: "rate-limited",
      retryAfterSec: r.retryAfterSec,
    };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*            ۴) درخواست ارسال «کامل» — الگوی مشترک مسیرها            */
/* ------------------------------------------------------------------ */

/**
 * جریان کاملِ «ارسال کد OTP» — تمام مسیرها (ورود/ثبت‌نام کاربر، پنل،
 * دومرحله‌ای مدیر و تایید شماره‌ی مدیر) از همین تابع استفاده می‌کنند تا
 * سیاست‌ها در همه‌جا یکسان اعمال شود:
 *
 *   const flow = await otpSendFlow(req, phone, purpose);
 *   if (flow.rejection) return otpGateResponse(flow.rejection);
 *   if (flow.existing && !force) → کد فعال موجود است (نباید رخ دهد؛
 *        قفل ارسال مجدد این حالت را از قبل مسدود می‌کند)
 *   const { code } = await issueOtp(phone, purpose);
 *   const sms = await sendOtpSms(phone, code);
 *   const outcome = sms.delivered ? "delivered" : (sms.provider === "none" ? "demo" : "failed");
 *   if (outcome === "failed") await deleteActiveOtp(phone);
 *   await otpSendCommit(phone, flow.ip, outcome);
 *
 * نکته: rawGate داخل این تابع است تا هیچ مسیری نتواند فراموشش کند.
 */
export async function otpSendFlow(
  req: NextRequest,
  phone: string
): Promise<
  | { ok: false; rejection: OtpGateRejection }
  | { ok: true; ip: string; resendInSec: number; expiresInSec: number }
> {
  const ip = clientIpOf(req);

  // ۱) محدودکننده‌ی خام — همه‌ی درخواست‌ها (حتی نامعتبر/ردشده) را می‌شمارد
  const raw = await otpRawGate("send", ip);
  if (raw) return { ok: false, rejection: raw };

  // ۲) سهمیه + قفل ارسال
  const gate = await otpSendGate(phone, ip);
  if (gate) return { ok: false, rejection: gate };

  const policies = await getOtpPolicies();
  return {
    ok: true,
    ip,
    resendInSec: Math.round(policies.otpResendLock.windowMs / 1000),
    expiresInSec: 300,
  };
}

/** نتیجه‌ی ارسال را به outcome دروازه‌ای تبدیل می‌کند (کمکی مشترک) */
export function smsOutcomeOf(sms: {
  delivered: boolean;
  provider: string;
}): OtpSendOutcomeKind {
  if (sms.delivered) return "delivered";
  if (sms.provider === "none") {
    // حالت نمایشی: فقط در محیط توسعه (و بدون غیرفعال‌سازی صریح OTP_DEV_CODE)
    // «ارسال نمایشی» شمرده می‌شود؛ در production نبودِ سرویس = شکست تحویل.
    const visible =
      process.env.NODE_ENV !== "production" && process.env.OTP_DEV_CODE !== "0";
    return visible ? "demo" : "failed";
  }
  return "failed";
}

/* ------------------------------------------------------------------ */
/*     ۵) ابزار گزارش محدودیت‌های فعال (پنل مدیر — api/admin/sms-limits) */
/* ------------------------------------------------------------------ */

export interface ActiveLimitRow {
  /** کلید شمارنده در RateLimitEntry */
  key: string;
  /** برچسب فارسی نوع محدودیت */
  label: string;
  /** موضوع محدودیت: شماره موبایل / IP / نام کاربری مدیر */
  subject: string;
  /** نوع موضوع برای فیلتر و رفع محدودیت دسته‌ای */
  scope: "phone" | "ip" | "user";
  /** تعداد تلاش‌های ثبت‌شده در پنجره‌ی فعلی */
  count: number;
  /** سقف مجاز */
  max: number;
  /** ثانیه تا پایان پنجره (رفع خودکار) */
  remainingSec: number;
  /** علت فارسی برای نمایش به مدیر */
  reason: string;
}

/** نگاشت پیشوند کلیدها به متادیتای گزارش — ترتیب مهم است (otp-lock قبل از otp-) */
const LIMIT_KEY_PATTERNS: {
  prefix: string;
  label: string;
  scope: "phone" | "ip" | "user";
  policy: (p: OtpPolicies) => RatePolicy | null;
  reason: string;
  /** قفل/شمارنده‌ی «در انتظار» — فعال با count >= 1 (نه فقط تجاوز از سقف) */
  waitingOnly?: boolean;
}[] = [
  {
    prefix: "otp-lock:",
    label: "فاصله‌ی ارسال مجدد پیامک",
    scope: "phone",
    policy: (p) => p.otpResendLock,
    reason: "کد تایید برای این شماره ارسال شده و فاصله‌ی ارسال مجدد هنوز تمام نشده است.",
    waitingOnly: true,
  },
  {
    prefix: "otp-req:p:",
    label: "سهمیه ارسال پیامک — شماره موبایل",
    scope: "phone",
    policy: (p) => p.otpRequestPhone,
    reason: "سهمیه‌ی ارسال پیامک این شماره در یک ساعت گذشته تکمیل شده است.",
  },
  {
    prefix: "otp-req:ip:",
    label: "سهمیه ارسال پیامک — IP",
    scope: "ip",
    policy: (p) => p.otpRequestIp,
    reason: "سهمیه‌ی ارسال پیامک از این IP در یک ساعت گذشته تکمیل شده است.",
  },
  {
    prefix: "otp-verify:p:",
    label: "تلاش تایید کد — شماره موبایل",
    scope: "phone",
    policy: (p) => p.otpVerifyPhone,
    reason: "تلاش‌های تایید کد این شماره در ۱۵ دقیقه‌ی گذشته بیش از حد مجاز بوده است.",
  },
  {
    prefix: "otp-verify:ip:",
    label: "تلاش تایید کد — IP",
    scope: "ip",
    policy: (p) => p.otpVerifyIp,
    reason: "تلاش‌های تایید کد از این IP در ۱۵ دقیقه‌ی گذشته بیش از حد مجاز بوده است.",
  },
  {
    prefix: "raw-otp-send:ip:",
    label: "درخواست خام ارسال کد — IP",
    scope: "ip",
    policy: (p) => p.rawRequestIp,
    reason: "تعداد درخواست‌های ارسال کد از این IP بیش از حد مجاز بوده است.",
  },
  {
    prefix: "raw-otp-verify:ip:",
    label: "درخواست خام تایید کد — IP",
    scope: "ip",
    policy: (p) => p.rawRequestIp,
    reason: "تعداد درخواست‌های تایید کد از این IP بیش از حد مجاز بوده است.",
  },
  {
    prefix: "admin-login:u:",
    label: "ورود مدیر — حساب کاربری",
    scope: "user",
    policy: () => null, // سیاست ثابت — از RATE_LIMITS خوانده می‌شود
    reason: "تلاش‌های ناموفق ورود مدیر برای این حساب بیش از حد مجاز بوده است.",
  },
  {
    prefix: "admin-login:ip:",
    label: "ورود مدیر — IP",
    scope: "ip",
    policy: () => null,
    reason: "تلاش‌های ناموفق ورود مدیر از این IP بیش از حد مجاز بوده است.",
  },
];

/** کلیدهای شمارنده‌ی مرتبط با یک شماره موبایل (برای رفع دسته‌ای) */
export function rateKeysOfPhone(phone: string): string[] {
  return [
    `otp-req:p:${phone}`,
    `otp-verify:p:${phone}`,
    `otp-lock:${phone}`,
  ];
}

/** کلیدهای شمارنده‌ی مرتبط با یک IP (برای رفع دسته‌ای) */
export function rateKeysOfIp(ip: string): string[] {
  return [
    `otp-req:ip:${ip}`,
    `otp-verify:ip:${ip}`,
    `raw-otp-send:ip:${ip}`,
    `raw-otp-verify:ip:${ip}`,
    `admin-login:ip:${ip}`,
  ];
}

/**
 * فهرست محدودیت‌های «فعال» — ردیف‌هایی که یا از سقف گذشته‌اند (blocked)
 * یا در حالت انتظارِ فاصله‌ی ارسال مجددند. سیاست‌های ثابت مدیر از
 * RATE_LIMITS و بقیه از تنظیمات پیامکی خوانده می‌شوند.
 */
export async function listActiveLimits(): Promise<ActiveLimitRow[]> {
  const { RATE_LIMITS } = await import("@/lib/rate-limit");
  const policies = await getOtpPolicies();
  const now = Date.now();

  let entries: { key: string; count: number; windowStart: Date }[] = [];
  try {
    entries = await db.rateLimitEntry.findMany({
      where: { windowStart: { gte: new Date(now - 24 * 3600_000) } },
      select: { key: true, count: true, windowStart: true },
    });
  } catch {
    return [];
  }

  const rows: ActiveLimitRow[] = [];
  for (const entry of entries) {
    const pattern = LIMIT_KEY_PATTERNS.find((p) =>
      entry.key.startsWith(p.prefix)
    );
    if (!pattern) continue;

    const policy = pattern.policy
      ? pattern.policy(policies)
      : pattern.prefix === "admin-login:u:"
        ? RATE_LIMITS.adminLoginUser
        : RATE_LIMITS.adminLoginIp;
    if (!policy) continue;

    const elapsed = now - entry.windowStart.getTime();
    if (elapsed >= policy.windowMs) continue; // پنجره تمام شده — محدودیتی نیست
    const remainingSec = Math.ceil((policy.windowMs - elapsed) / 1000);

    const isActive = pattern.waitingOnly
      ? entry.count >= 1 // قفل ارسال: در طول فاصله فعال است
      : entry.count > policy.max; // تجاوز از سقف

    if (!isActive) continue;

    rows.push({
      key: entry.key,
      label: pattern.label,
      subject: entry.key.slice(pattern.prefix.length) || "—",
      scope: pattern.scope,
      count: entry.count,
      max: policy.max,
      remainingSec,
      reason: pattern.reason,
    });
  }

  // بیشترین زمان باقی‌مانده اول
  rows.sort((a, b) => b.remainingSec - a.remainingSec);
  return rows;
}
