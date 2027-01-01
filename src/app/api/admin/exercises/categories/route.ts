import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, int, bool, bad, readCourseIds } from "@/lib/api-helpers";
import { parseRichText } from "@/lib/rich/rich-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * GET /api/admin/exercises/categories — فهرست دسته‌های تمرین با شمار
 * تمرین‌ها و دوره‌های اختصاص‌یافته (برای ماژول مدیریت).
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const rows = await db.exerciseCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { items: true } },
        courseLinks: {
          select: { course: { select: { id: true, title: true, published: true } } },
        },
      },
    });
    const withCounts = rows.map((row) => {
      const { courseLinks, _count, ...rest } = row;
      return { ...rest, _count, courses: courseLinks.map((l) => l.course) };
    });
    return NextResponse.json(withCounts, NO_STORE);
  } catch (error) {
    console.error("GET /api/admin/exercises/categories error:", error);
    return NextResponse.json(
      { error: "خطا در خواندن دسته‌های تمرین." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/exercises/categories — دسته‌ی جدید
 * بدنه: { title, description?, sortOrder?, published?, courseIds? }
 */
export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const title = str(body.title);
    if (title.length < 2 || title.length > 80)
      return bad("عنوان دسته باید بین ۲ تا ۸۰ نویسه باشد.");

    const courseIds = readCourseIds(body.courseIds);
    if (!courseIds) return bad("فهرست دوره‌های اختصاص‌یافته نامعتبر است.");

    // توضیح دسته — متن غنی (HTML پاک‌سازی‌شده یا متن ساده)
    const parsedDescription = parseRichText(body.description, {
      field: "توضیح دسته",
      max: 300,
    });
    if (!parsedDescription.ok) return bad(parsedDescription.error);
    const description = parsedDescription.value;

    if (courseIds.length > 0) {
      const found = await db.course.count({ where: { id: { in: courseIds } } });
      if (found !== courseIds.length)
        return bad("یکی از دوره‌های انتخاب‌شده پیدا نشد.");
    }

    const created = await db.exerciseCategory.create({
      data: {
        title,
        description,
        // تصویر بندانگشتی دسته (اختیاری — آپلود/گالری/آدرس)
        imageUrl: str(body.imageUrl).slice(0, 500),
        sortOrder: int(body.sortOrder, 0),
        published: bool(body.published, true),
        courseLinks: { create: courseIds.map((courseId) => ({ courseId })) },
      },
      include: {
        courseLinks: { select: { course: { select: { id: true, title: true, published: true } } } },
      },
    });

    return NextResponse.json(
      { ...created, courses: created.courseLinks.map((l) => l.course) },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("POST /api/admin/exercises/categories error:", error);
    return NextResponse.json({ error: "خطا در ساخت دسته‌ی تمرین." }, { status: 500 });
  }
}
