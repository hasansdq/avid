import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bad, str } from "@/lib/api-helpers";

/**
 * POST /api/videos/view — ثبت بازدید واقعی یک ویدئو.
 *
 * بدنه: { id } — شمارنده‌ی views یک واحد بالا می‌رود.
 * عمومی است (بدون گارد مدیر) و بی‌خطر: فقط روی شناسه‌ی معتبر
 * موجود عمل می‌کند؛ نتیجه‌اش صرفاً آمار بازدید است.
 *
 * شمارنده‌ی بازدید ویدئوها «واقعی» است: عدد از پنل مدیر قابل
 * تنظیم نیست و صرفاً با هر بار پخش ویدئو در سایت (بخش ویدئوهای
 * صفحه‌ی اول و صفحه‌ی /videos) یک واحد افزایش می‌یابد.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const id = body ? str(body.id) : "";
    if (!id) return bad("شناسه‌ی ویدئو الزامی است.");

    const updated = await db.video
      .update({
        where: { id },
        data: { views: { increment: 1 } },
      })
      .catch(() => null);

    if (!updated) return bad("ویدئو یافت نشد.", 404);
    return NextResponse.json(
      { ok: true, views: updated.views },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("video view error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت بازدید." },
      { status: 500 }
    );
  }
}
