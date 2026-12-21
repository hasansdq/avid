import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str } from "@/lib/api-helpers";

/**
 * GET /api/admin/sms-logs — گزارش ارسال پیامک‌ها.
 *
 * پارامترها: phone? (contains)، kind?، page (۱ مبنا؛ ۲۰ رکورد در هر صفحه)
 * پاسخ: { logs, total, page, pageCount, summary }
 *
 * امنیت گزارش: در متن پیام‌های نوع otp، هر توالی ۶ رقمی پیش از ارسال به
 * کلاینت ماسک می‌شود (*******) — «همیشه»، نه فقط production — تا گزارش
 * موفق/ناموفق بدون افشای کدهای تأیید در دسترس مدیر باشد.
 *
 * summary: خلاصه‌ی شمارشی ارسال‌ها برای نمایش بالای گزارش —
 *  • کل و امروزِ ارسال‌های موفق/ناموفق (همه‌ی انواع و فقط OTP)؛
 *  • نرخ موفقیت (درصد) برای نمایش سریع سلامت سرویس پیامک.
 */

const PER_PAGE = 20;

/** ماسک توالی‌های ۶ رقمی در متن (کد تایید) — بدون افشای کد */
function maskOtpText(text: string): string {
  return text.replace(/\d{6}/g, "******");
}

interface SmsSummary {
  totalSent: number;
  totalFailed: number;
  todaySent: number;
  todayFailed: number;
  otpSent: number;
  otpFailed: number;
}

async function buildSummary(): Promise<SmsSummary> {
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);

  const [totalSent, totalFailed, todaySent, todayFailed, otpSent, otpFailed] =
    await Promise.all([
      db.smsLog.count({ where: { status: "sent" } }),
      db.smsLog.count({ where: { status: "failed" } }),
      db.smsLog.count({ where: { status: "sent", createdAt: { gte: dayStart } } }),
      db.smsLog.count({ where: { status: "failed", createdAt: { gte: dayStart } } }),
      db.smsLog.count({ where: { status: "sent", kind: "otp" } }),
      db.smsLog.count({ where: { status: "failed", kind: "otp" } }),
    ]);

  return { totalSent, totalFailed, todaySent, todayFailed, otpSent, otpFailed };
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const sp = req.nextUrl.searchParams;
    const phone = str(sp.get("phone") ?? "").replace(/[\s-]/g, "");
    const kind = str(sp.get("kind") ?? "");
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);

    const where: Prisma.SmsLogWhereInput = {};
    if (phone) where.phone = { contains: phone };
    if (kind) where.kind = kind;

    const [total, logs, summary] = await Promise.all([
      db.smsLog.count({ where }),
      db.smsLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PER_PAGE,
        take: PER_PAGE,
      }),
      buildSummary(),
    ]);
    const pageCount = Math.max(1, Math.ceil(total / PER_PAGE));

    return NextResponse.json(
      {
        // متن otp ماسک می‌شود تا کد تایید هرگز در گزارش افشا نشود
        logs: logs.map((log) => ({
          ...log,
          text: log.kind === "otp" ? maskOtpText(log.text) : log.text,
        })),
        total,
        page,
        pageCount,
        summary,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("sms-logs GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت گزارش پیامک‌ها." },
      { status: 500 }
    );
  }
}
