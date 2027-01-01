import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, int, bool, bad, readCourseIds } from "@/lib/api-helpers";
import { parseRichText } from "@/lib/rich/rich-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET/PUT/DELETE /api/admin/exercises/categories/[id] —
 * جزئیات، ویرایش (شامل هم‌زمان‌سازی دوره‌های اختصاص‌یافته) و حذف دسته.
 * حذف دسته، تمرین‌های آن را آبشاری پاک می‌کند (categoryId Cascade).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const row = await db.exerciseCategory.findUnique({
      where: { id },
      include: {
        _count: { select: { items: true } },
        courseLinks: {
          select: { course: { select: { id: true, title: true, published: true } } },
        },
      },
    });
    if (!row) return bad("دسته‌ی تمرین پیدا نشد.", 404);
    const { courseLinks, _count, ...rest } = row;
    return NextResponse.json(
      { ...rest, _count, courses: courseLinks.map((l) => l.course) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("GET /api/admin/exercises/categories/[id] error:", error);
    return NextResponse.json({ error: "خطا در خواندن دسته‌ی تمرین." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    // — فیلدهای ساده (ویرایش جزئی) —
    const data: Record<string, unknown> = {};
    if ("title" in body) {
      const title = str(body.title);
      if (title.length < 2 || title.length > 80)
        return bad("عنوان دسته باید بین ۲ تا ۸۰ نویسه باشد.");
      data.title = title;
    }
    if ("description" in body) {
      const parsed = parseRichText(body.description, { field: "توضیح دسته", max: 300 });
      if (!parsed.ok) return bad(parsed.error);
      data.description = parsed.value;
    }
    // تصویر بندانگشتی دسته (اختیاری — رشته‌ی خالی = حذف تصویر)
    if ("imageUrl" in body) data.imageUrl = str(body.imageUrl).slice(0, 500);
    if ("sortOrder" in body) data.sortOrder = int(body.sortOrder, 0);
    if ("published" in body) data.published = bool(body.published, true);

    // — دوره‌های اختصاص‌یافته (فقط وقتی کلید ارسال شده باشد) —
    let courseIds: string[] | undefined;
    if ("courseIds" in body) {
      const parsed = readCourseIds(body.courseIds);
      if (parsed === null) return bad("فهرست دوره‌های اختصاص‌یافته نامعتبر است.");
      if (parsed.length > 0) {
        const found = await db.course.count({ where: { id: { in: parsed } } });
        if (found !== parsed.length)
          return bad("یکی از دوره‌های انتخاب‌شده پیدا نشد.");
      }
      courseIds = parsed;
    }

    if (Object.keys(data).length === 0 && courseIds === undefined)
      return bad("هیچ فیلد قابل ویرایشی ارسال نشده است.");

    const exists = await db.exerciseCategory.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return bad("دسته‌ی تمرین پیدا نشد.", 404);

    await db.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.exerciseCategory.update({ where: { id }, data });
      }
      if (courseIds !== undefined) {
        await tx.exerciseCategoryCourse.deleteMany({ where: { categoryId: id } });
        if (courseIds.length > 0) {
          await tx.exerciseCategoryCourse.createMany({
            data: courseIds.map((courseId) => ({ categoryId: id, courseId })),
          });
        }
      }
    });

    const updated = await db.exerciseCategory.findUnique({
      where: { id },
      include: {
        _count: { select: { items: true } },
        courseLinks: { select: { course: { select: { id: true, title: true, published: true } } } },
      },
    });
    if (!updated) return bad("دسته‌ی تمرین پیدا نشد.", 404);
    const { courseLinks, _count, ...rest } = updated;
    return NextResponse.json(
      { ...rest, _count, courses: courseLinks.map((l) => l.course) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("PUT /api/admin/exercises/categories/[id] error:", error);
    return NextResponse.json({ error: "خطا در ویرایش دسته‌ی تمرین." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const deleted = await db.exerciseCategory
      .delete({ where: { id }, select: { id: true } })
      .catch(() => null);
    if (!deleted) return bad("دسته‌ی تمرین پیدا نشد.", 404);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DELETE /api/admin/exercises/categories/[id] error:", error);
    return NextResponse.json({ error: "خطا در حذف دسته‌ی تمرین." }, { status: 500 });
  }
}
