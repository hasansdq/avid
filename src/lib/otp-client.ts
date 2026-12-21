"use client";

import * as React from "react";

/**
 * ابزار مشترک فرم‌های ورود/ثبت‌نام برای درخواست‌های OTP —
 *  • Timeout مشخص (۲۵ ثانیه) و تفکیک خطاها: قطع اینترنت، Timeout، محدودیت
 *    نرخ، اختلال سرور و شکست سرویس پیامک — هرکدام با پیام فارسی مناسب؛
 *  • جلوگیری از درخواست همزمان/تکراری: هر فرم فقط یک درخواست در پرواز دارد
 *    (in-flight guard) — ارسال مجدد خودکار یا دوبار کلیک هرگز باعث چند
 *    پیامک یا افزایش بی‌مورد شمارنده نمی‌شود (سمت سرور هم قفل اتمیک است)؛
 *  • شمارش معکوس «زمان انتظار» که همیشه از سرور می‌آید (resendInSec در
 *    پاسخ موفق و retryAfterSec در پاسخ‌های ۴۲۹) — هرگز از مقدار ثابت
 *    سمت کلاینت استفاده نمی‌شود.
 */

/** مهلت پاسخ سرور پیش از اعلام Timeout (میلی‌ثانیه) */
const OTP_FETCH_TIMEOUT_MS = 25_000;

export type OtpClientErrorKind =
  | "network" // قطع ارتباط اینترنت / دامنه در دسترس نیست
  | "timeout" // پاسخ سرور بیش از حد انتظار طول کشید
  | "server" // اختلال سرور (۵xx)
  | "rate-limited" // سهمیه ارسال/تایید پر شده
  | "too-early" // داخل فاصله‌ی ارسال مجدد
  | "raw-limited" // محدودکننده‌ی خام درخواست‌ها
  | "storage" // خطای موقت ذخیره‌سازی
  | "sms-failed" // سرویس پیامک تحویل نداد
  | "validation" // ورودی نامعتبر
  | "blocked" // حساب مسدود
  | "otp" // کد اشتباه/منقضی (پیام خودِ سرور)
  | "credentials" // اعتبارنامه اشتباه (ورود مدیر)
  | "not-found"
  | "http"; // خطای دیگر با پیام سرور

/** خطای آماده‌ی نمایش — همیشه پیام فارسی مناسب دارد */
export class OtpClientError extends Error {
  kind: OtpClientErrorKind;
  /** ثانیه تا پایان محدودیت/انتظار (برای شمارش معکوس) — از سرور */
  retryAfterSec?: number;

  constructor(kind: OtpClientErrorKind, message: string, retryAfterSec?: number) {
    super(message);
    this.name = "OtpClientError";
    this.kind = kind;
    if (retryAfterSec !== undefined) this.retryAfterSec = retryAfterSec;
  }
}

/** بدنه‌ی پاسخ خطای سرور — errorKind از دروازه‌ی یکپارچه‌ی OTP */
interface ApiErrorBody {
  error?: string;
  errorKind?: string;
  retryAfterSec?: number;
  smsFailed?: boolean;
}

/** پیام فارسی مناسب برای هر نوع خطا (بهترین‌حالت: پیام خودِ سرور) */
export function otpErrorMessage(
  err: unknown,
  fallback = "خطایی رخ داد؛ لطفاً دوباره تلاش کنید."
): string {
  if (err instanceof OtpClientError) {
    if (err.message) return err.message;
    switch (err.kind) {
      case "network":
        return "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت خود را بررسی و دوباره تلاش کنید.";
      case "timeout":
        return "پاسخ سرور بیش از حد انتظار طول کشید؛ لطفاً دوباره تلاش کنید.";
      case "server":
        return "اختلالی در سرور پیش آمده است؛ لطفاً چند لحظه‌ی دیگر تلاش کنید.";
      case "storage":
        return "خطای موقت در ذخیره‌سازی؛ چند لحظه‌ی دیگر دوباره تلاش کنید.";
      default:
        return fallback;
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/** آیا این خطا از نوع قطعی اینترنت/شبکه است؟ (برای نمایش راهنمای اتصال) */
export function isNetworkError(err: unknown): boolean {
  return err instanceof OtpClientError && err.kind === "network";
}

/**
 * POST امن با مهلت پاسخ — خطاها را به OtpClientError با kind مناسب
 * ترجمه می‌کند تا فرم‌ها پیام فارسی درست را نشان دهند.
 */
export async function otpPost<T>(
  url: string,
  body: unknown
): Promise<T> {
  return otpRequest<T>(url, body, "POST");
}

/**
 * درخواست امن عمومی (POST/PUT) با همان ترجمه‌ی خطاها — برای مسیرهایی
 * که با PUT کار می‌کنند (مثل تایید دومرحله‌ای مدیر).
 */
export async function otpRequest<T>(
  url: string,
  body: unknown,
  method: "POST" | "PUT" = "POST"
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(OTP_FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    // تفکیک Timeout از قطع شبکه — هرکدام پیام خودش را دارد
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new OtpClientError("timeout", "");
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new OtpClientError("timeout", "");
    }
    throw new OtpClientError("network", "");
  }

  const data = (await res.json().catch(() => ({}))) as T & ApiErrorBody;

  if (!res.ok) {
    const kind = (data?.errorKind ?? "") as OtpClientErrorKind;
    const retry = typeof data?.retryAfterSec === "number" ? data.retryAfterSec : undefined;
    const message = data?.error ?? "";
    if (res.status >= 500 && !kind) {
      throw new OtpClientError("server", message || "");
    }
    if (kind) {
      throw new OtpClientError(kind, message, retry);
    }
    throw new OtpClientError("http", message || "");
  }
  return data as T;
}

/* ------------------------------------------------------------------ */
/*                     هوک شمارش معکوس زمان انتظار                     */
/* ------------------------------------------------------------------ */

/**
 * شمارش معکوس «زمان انتظار ارسال مجدد» — مقدار اولیه همیشه از سرور
 * می‌آید (resendInSec / retryAfterSec)؛ هر ثانیه یک‌بار کم می‌شود و دکمه‌ی
 * ارسال مجدد تا رسیدن به صفر غیرفعال می‌ماند.
 */
export function useOtpCountdown(): [
  remaining: number,
  start: (seconds: number) => void,
  stop: () => void
] {
  const [remaining, setRemaining] = React.useState(0);

  React.useEffect(() => {
    if (remaining <= 0) return;
    const t = setTimeout(() => setRemaining((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearTimeout(t);
  }, [remaining]);

  const start = React.useCallback((seconds: number) => {
    const s = Math.max(0, Math.round(seconds));
    setRemaining(s);
  }, []);

  const stop = React.useCallback(() => setRemaining(0), []);

  return [remaining, start, stop];
}

/** قالب‌بندی فارسی زمان باقی‌مانده — ثانیه یا دقیقه:ثانیه */
export function faCountdown(sec: number): string {
  const s = Math.max(0, sec);
  if (s < 60) return `${s} ثانیه`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r > 0 ? `${m} دقیقه و ${r} ثانیه` : `${m} دقیقه`;
}
