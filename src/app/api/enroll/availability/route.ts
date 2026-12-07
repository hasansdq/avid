import { NextRequest, NextResponse } from "next/server";
import { getPublicAvailability } from "@/lib/course-availability";
import { toPublicAvailability } from "@/lib/availability";
import { getSessionUser } from "@/lib/user-auth";

/**
 * GET /api/enroll/availability — وضعیت ظرفیت دوره‌های منتشرشده.
 *
 * پاسخ: { "عنوان دوره": { capacity, full, systemsFull, groups? }, ... }
 * «باقیمانده» و «ثبت‌نام‌شده» عمداً ارسال نمی‌شوند — ظرفیت باقیمانده
 * به کاربر نمایش داده نمی‌شود؛ فرانت فقط با پرچمِ «تکمیل» رابط را قفل
 * می‌کند و اعمال نهایی همیشه سمت سرور است.
 * ظرفیت صفر یعنی «بدون محدودیت» (full همیشه false است).
 *
 * systemsFull — تعداد انتخاب‌های «خیر – لپتاپ ندارم» به فیلد «تعداد
 * سیستم‌های موجود» دوره رسیده است؛ ثبت‌نام جدید فقط با لپ‌تاپ شخصی
 * ممکن است. برای کاربرِ واردشده، جایگاه سیستمِ خودِ او (ثبت‌نام قبلی)
 * از شمارش کنار گذاشته می‌شود تا ثبت‌نام مجدد خودش را مسدود نکند —
 * هماهنگ با اعمال نهایی /api/enroll.
 */
export async function GET(req: NextRequest) {
  try {
    // کاربرِ واردشده (در صورت وجود) — برای کنارگذاشتن جایگاه خودش
    const user = await getSessionUser(req).catch(() => null);
    const availability = await getPublicAvailability(user?.id);
    // بدون کش سخت — وضعیت ظرفیت باید تازه باشد
    return NextResponse.json(toPublicAvailability(availability), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("availability GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت وضعیت ظرفیت دوره‌ها." },
      { status: 500 }
    );
  }
}
