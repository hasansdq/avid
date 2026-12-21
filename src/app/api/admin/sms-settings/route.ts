import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str } from "@/lib/api-helpers";
import {
  getSmsSettings,
  invalidateSmsSettingsCache,
} from "@/lib/sms";
import { POLICY_BOUNDS } from "@/lib/otp-gate";

/**
 * GET /api/admin/sms-settings — تنظیمات پنل پیامک (ملی پیامک)
 * PUT /api/admin/sms-settings — ذخیره‌ی بخشی از تنظیمات
 *
 * اعتبارسنجی (با ادغام مقادیر فعلی):
 *  • provider ∈ none | rest | console
 *  • rest    → نام کاربری/رمز یا کلید API الزامی است
 *  • console → کلید API کنسول الزامی است
 *  • خط فرستنده (وقتی سرویس فعال است) باید ۸ تا ۱۵ رقم باشد
 *  • شناسه‌ی پترن OTP فقط رقم یا خالی
 *  • محدودیت‌های نرخ OTP: ۶ فیلد عددی با محدوده‌ی امن (POLICY_BOUNDS) —
 *    سهمیه‌ی ارسال شماره/IP در ساعت، فاصله‌ی ارسال مجدد (ثانیه)، سهمیه‌ی
 *    تلاش تایید شماره/IP در ۱۵ دقیقه و محدودکننده‌ی خام هر IP در ساعت.
 *    شمارنده‌های «ورود مدیر» (امنیت) جدا و از این‌جا قابل تغییر نیستند.
 */

const PROVIDERS = new Set(["none", "rest", "console"]);

/** پاک‌سازی رشته‌ی اختیاری: trim + سقف طول */
function clean(v: unknown, max: number): string | undefined {
  return typeof v === "string" ? v.trim().slice(0, max) : undefined;
}

/** خواندن و اعتبارسنجی یک فیلد محدودیت نرخ (عدد صحیح داخل محدوده‌ی امن) */
function parseLimitField(
  body: Record<string, unknown>,
  field: keyof typeof POLICY_BOUNDS,
  current: number
): { ok: true; value?: number } | { ok: false; error: string } {
  if (!(field in body)) return { ok: true };
  const raw = body[field];
  const n =
    typeof raw === "number" ? raw : typeof raw === "string" ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n)) {
    return { ok: false, error: "مقدار محدودیت باید عدد صحیح باشد." };
  }
  const bound = POLICY_BOUNDS[field];
  if (n < bound.min || n > bound.max) {
    return {
      ok: false,
      error: `مقدار این محدودیت باید بین ${bound.min} تا ${bound.max} باشد.`,
    };
  }
  if (n === current) return { ok: true }; // بدون تغییر — ارسال نشود
  return { ok: true, value: Math.round(n) };
}

const LIMIT_FIELDS: {
  field: keyof typeof POLICY_BOUNDS;
  label: string;
}[] = [
  { field: "otpMaxPerPhone", label: "سهمیه ارسال پیامک هر شماره" },
  { field: "otpMaxPerIp", label: "سهمیه ارسال پیامک هر IP" },
  { field: "otpResendSec", label: "فاصله ارسال مجدد پیامک" },
  { field: "otpVerifyMaxPerPhone", label: "سهمیه تلاش تایید هر شماره" },
  { field: "otpVerifyMaxPerIp", label: "سهمیه تلاش تایید هر IP" },
  { field: "otpRawMaxPerIp", label: "محدودکننده خام هر IP" },
];

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const settings = await getSmsSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("sms-settings GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت تنظیمات پیامک." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    if (!body) return bad("درخواست نامعتبر است.");

    const current = await getSmsSettings();

    // — نوع اتصال —
    let provider: string | undefined;
    if ("provider" in body) {
      provider = str(body.provider);
      if (!PROVIDERS.has(provider)) {
        return bad("نوع اتصال باید «none»، «rest» یا «console» باشد.");
      }
    }
    const nextProvider = provider ?? current.provider;

    // — رشته‌های اختیاری (trim + سقف) —
    const username = clean(body.username, 100);
    const password = clean(body.password, 100);
    const apiKey = clean(body.apiKey, 100);
    const consoleApiKey = clean(body.consoleApiKey, 100);
    const fromNumber = clean(body.fromNumber, 20);

    // — شناسه‌ی پترن OTP: فقط رقم یا خالی —
    let otpBodyId: string | undefined;
    if ("otpBodyId" in body) {
      otpBodyId = clean(body.otpBodyId, 20) ?? "";
      if (otpBodyId && !/^\d+$/.test(otpBodyId)) {
        return bad("شناسه‌ی پترن OTP باید فقط رقم باشد.");
      }
    }

    // — امضای انتهای پیامک‌ها —
    const signature = clean(body.signature, 60);

    // — اعتبارسنجی مقادیر نهایی (ارسالی + فعلی) —
    const nextUsername = username ?? current.username;
    const nextPassword = password ?? current.password;
    const nextApiKey = apiKey ?? current.apiKey;
    const nextConsoleApiKey = consoleApiKey ?? current.consoleApiKey;
    const nextFromNumber = fromNumber ?? current.fromNumber;

    if (nextProvider === "rest") {
      // طبق مستندات رسمی: username همیشه الزامی است و password همان رمز
      // عبور پنل یا «کلید API» وب‌سرویس (کلید API جایگزین رمز عبور می‌شود)
      if (!(nextUsername && (nextPassword || nextApiKey))) {
        return bad(
          "برای وب‌سرویس REST، نام کاربری و رمز عبور (یا کلید API) الزامی است."
        );
      }
    }
    if (nextProvider === "console") {
      if (!nextConsoleApiKey) {
        return bad("برای کنسول ملی پیامک، کلید API کنسول الزامی است.");
      }
    }
    if (nextProvider !== "none" && !/^\d{8,15}$/.test(nextFromNumber)) {
      return bad("شماره‌ی خط فرستنده باید ۸ تا ۱۵ رقم باشد.");
    }

    const data: {
      provider?: string;
      username?: string;
      password?: string;
      apiKey?: string;
      consoleApiKey?: string;
      fromNumber?: string;
      otpBodyId?: string;
      signature?: string;
      otpMaxPerPhone?: number;
      otpMaxPerIp?: number;
      otpResendSec?: number;
      otpVerifyMaxPerPhone?: number;
      otpVerifyMaxPerIp?: number;
      otpRawMaxPerIp?: number;
    } = {
      ...(provider !== undefined ? { provider } : {}),
      ...(username !== undefined ? { username } : {}),
      ...(password !== undefined ? { password } : {}),
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(consoleApiKey !== undefined ? { consoleApiKey } : {}),
      ...(fromNumber !== undefined ? { fromNumber } : {}),
      ...(otpBodyId !== undefined ? { otpBodyId } : {}),
      ...(signature !== undefined ? { signature } : {}),
    };

    // — محدودیت‌های نرخ OTP (۶ فیلد عددی با محدوده‌ی امن) —
    for (const { field } of LIMIT_FIELDS) {
      const parsed = parseLimitField(body, field, current[field]);
      if (!parsed.ok) {
        return bad(parsed.error);
      }
      if (parsed.value !== undefined) {
        data[field] = parsed.value;
      }
    }

    if (Object.keys(data).length === 0) {
      return bad("هیچ فیلد قابل ویرایشی ارسال نشده است.");
    }

    await db.smsSettings.update({ where: { id: "main" }, data });

    // کش ماژول پیامک فوراً تازه شود
    invalidateSmsSettingsCache();

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("sms-settings PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی تنظیمات پیامک." },
      { status: 500 }
    );
  }
}
