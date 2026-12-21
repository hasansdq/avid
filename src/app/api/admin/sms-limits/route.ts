import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str } from "@/lib/api-helpers";
import {
  listActiveLimits,
  rateKeysOfPhone,
  rateKeysOfIp,
  getOtpPolicies,
} from "@/lib/otp-gate";
import { RATE_LIMITS } from "@/lib/rate-limit";

/**
 * GET /api/admin/sms-limits — محدودیت‌های فعالِ نرخ درخواست‌ها:
 *  • همه‌ی شماره‌ها/IPها/حساب‌هایی که همین الان محدود شده‌اند؛
 *  • علت محدودیت، تعداد تلاش، سقف و زمان باقی‌مانده تا رفع خودکار؛
 *  • سیاست‌های مؤثر فعلی (از تنظیمات پیامکی) برای نمایش در فرم مدیر.
 *
 * DELETE /api/admin/sms-limits — رفع محدودیت توسط مدیر:
 *  • body { key }    → حذف یک شمارنده‌ی مشخص (کلید دقیق از فهرست GET)؛
 *  • body { phone }  → حذف همه‌ی شمارنده‌های همان شماره (سهمیه + قفل)؛
 *  • body { ip }     → حذف همه‌ی شمارنده‌های همان IP (سهمیه + خام)؛
 *  • body { all: true } → پاک‌سازی همه‌ی شمارنده‌های OTP/قفل.
 *
 * شمارنده‌های «ورود مدیر» (امنیت) هم قابل مشاهده‌اند و مدیر می‌تواند در
 * صورت تشخیص (مثلاً قفل‌شدن خودش) رفعشان کند — اما از طریق تنظیمات
 * قابل تغییر نیستند و سقف‌شان ثابت می‌ماند.
 */

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const [limits, policies] = await Promise.all([
      listActiveLimits(),
      getOtpPolicies(),
    ]);

    return NextResponse.json(
      {
        limits,
        policies: {
          otpMaxPerPhone: policies.otpRequestPhone.max,
          otpMaxPerIp: policies.otpRequestIp.max,
          otpResendSec: Math.round(policies.otpResendLock.windowMs / 1000),
          otpVerifyMaxPerPhone: policies.otpVerifyPhone.max,
          otpVerifyMaxPerIp: policies.otpVerifyIp.max,
          otpRawMaxPerIp: policies.rawRequestIp.max,
        },
        // سقف‌های ثابت امنیت مدیر — فقط برای نمایش (غیرقابل تغییر)
        adminLimits: {
          loginPerUser: RATE_LIMITS.adminLoginUser.max,
          loginPerIp: RATE_LIMITS.adminLoginIp.max,
          windowMin: Math.round(RATE_LIMITS.adminLoginUser.windowMs / 60_000),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("sms-limits GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت محدودیت‌های فعال." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const key = str(body.key);
    const phone = str(body.phone);
    const ip = str(body.ip);
    const all = body.all === true;

    if (!key && !phone && !ip && !all) {
      return bad(
        "برای رفع محدودیت، کلید شمارنده یا شماره موبایل یا IP را ارسال کنید."
      );
    }

    let removed = 0;

    if (key) {
      // فقط کلیدهای معتبرِ سامانه‌ی محدودیت پذیرفته می‌شوند — هیچ کلید
      // دلخواهی حذف نمی‌شود (جلوگیری از دستکاری شمارنده‌های نامرتبط)
      const validPrefixes = [
        "otp-req:p:",
        "otp-req:ip:",
        "otp-verify:p:",
        "otp-verify:ip:",
        "raw-otp-send:ip:",
        "raw-otp-verify:ip:",
        "otp-lock:",
        "admin-login:u:",
        "admin-login:ip:",
        "participant-check:ip:",
      ];
      if (!validPrefixes.some((p) => key.startsWith(p)) || key.length > 120) {
        return bad("کلید شمارنده معتبر نیست.");
      }
      const res = await db.rateLimitEntry.deleteMany({ where: { key } });
      removed = res.count;
    } else if (phone) {
      if (!/^09\d{9}$/.test(phone)) {
        return bad("شماره موبایل معتبر نیست (مثال: 09123456789).");
      }
      const res = await db.rateLimitEntry.deleteMany({
        where: { key: { in: rateKeysOfPhone(phone) } },
      });
      removed = res.count;
    } else if (ip) {
      if (ip.length < 3 || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip)) {
        return bad("عنوان IP معتبر نیست.");
      }
      const res = await db.rateLimitEntry.deleteMany({
        where: { key: { in: rateKeysOfIp(ip) } },
      });
      removed = res.count;
    } else if (all) {
      // پاک‌سازی همه‌ی شمارنده‌های OTP/قفل — شمارنده‌های مدیر دست نمی‌خورند
      const res = await db.rateLimitEntry.deleteMany({
        where: {
          OR: [
            { key: { startsWith: "otp-req:" } },
            { key: { startsWith: "otp-verify:" } },
            { key: { startsWith: "raw-otp-send:" } },
            { key: { startsWith: "raw-otp-verify:" } },
            { key: { startsWith: "otp-lock:" } },
          ],
        },
      });
      removed = res.count;
    }

    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    console.error("sms-limits DELETE error:", error);
    return NextResponse.json(
      { error: "خطا در رفع محدودیت." },
      { status: 500 }
    );
  }
}
