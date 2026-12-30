import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";

type Params = { params: Promise<{ id: string; groupId: string }> };

/**
 * PATCH /api/admin/courses/[id]/groups/[groupId] — بایگانی/فعال‌سازی گروه زمان‌بندی
 *
 * بدنه: { archived: boolean }
 *  · archived:true  → بایگانی: گروه از فرم ثبت‌نام سایت و پنجره‌ی ویرایش دوره
 *                     حذف می‌شود؛ ثبت‌نام جدید در آن مسدود است ولی فراگیران و
 *                     ثبت‌نام‌های قبلی دست‌نخورده می‌مانند.
 *  · archived:false → فعال‌سازی دوباره: گروه به انتهای فهرست گروه‌های فعال
 *                     برمی‌گردد و دوباره در فرم ثبت‌نام قابل انتخاب است.
 *
 * دسترسی: مدیر. گروه باید متعلق به همان دوره باشد.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id, groupId } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body.archived !== "boolean") {
      return bad("مقدار «بایگانی» باید true یا false باشد.");
    }

    const group = await db.courseGroup.findUnique({ where: { id: groupId } });
    if (!group || group.courseId !== id) {
      return bad("گروه زمان‌بندی یافت نشد.", 404);
    }

    // فعال‌سازی دوباره → بعد از آخرین گروه فعال (نمایش در انتهای فهرست)
    let sortOrder = group.sortOrder;
    if (!body.archived) {
      const lastActive = await db.courseGroup.aggregate({
        where: { courseId: id, archived: false },
        _max: { sortOrder: true },
      });
      sortOrder = (lastActive._max.sortOrder ?? -1) + 1;
    }

    const updated = await db.courseGroup.update({
      where: { id: groupId },
      data: { archived: body.archived, sortOrder },
      select: {
        id: true,
        title: true,
        schedule: true,
        capacity: true,
        sortOrder: true,
        archived: true,
      },
    });

    return NextResponse.json({
      ok: true,
      group: updated,
      message: body.archived
        ? `گروه «${updated.title}» بایگانی شد؛ از فرم ثبت‌نام حذف شد و ثبت‌نام جدید در آن ممکن نیست.`
        : `گروه «${updated.title}» دوباره فعال شد و در فرم ثبت‌نام قابل انتخاب است.`,
    });
  } catch (error) {
    console.error("course group PATCH error:", error);
    return NextResponse.json(
      { error: "خطا در تغییر وضعیت گروه زمان‌بندی." },
      { status: 500 }
    );
  }
}
