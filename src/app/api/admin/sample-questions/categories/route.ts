import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, bool, int, str, readCourseIds } from "@/lib/api-helpers";
import { isSampleQuestionIcon } from "@/lib/sample-questions";
import { ensureSampleQuestionCategoriesSeeded } from "@/lib/sample-questions-server";
import { parseRichText } from "@/lib/rich/rich-html";

/**
 * GET  /api/admin/sample-questions/categories — همه‌ی دسته‌ها (شامل پیش‌نویس)
 *      همراه شمارنده‌ی کل/منتشرشده‌ی نمونه سوال‌ها و دوره‌های اختصاص‌یافته؛
 *      ابتدا seedها اطمینان داده می‌شوند تا پنل همیشه دسته‌های پیش‌فرض را ببیند.
 * POST /api/admin/sample-questions/categories — ایجاد دسته‌ی جدید
 *      بدنه: { title (۲..۸۰), description? (≤۳۰۰), icon?, sortOrder?, published?, courseIds? }
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    await ensureSampleQuestionCategoriesSeeded();

    const categories = await db.sampleQuestionCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { items: true } },
        // فقط برای شمارش آیتم‌های منتشرشده؛ id کفایت می‌کند
        items: { where: { published: true }, select: { id: true } },
        // دوره‌های اختصاص‌یافته — نمای «نمونه سوالات»ی دوره در پنل کاربر
        courseLinks: {
          select: { course: { select: { id: true, title: true, published: true } } },
        },
      },
    });

    const rows = categories.map(({ items, courseLinks, ...rest }) => ({
      ...rest,
      publishedItems: items.length,
      courses: courseLinks.map((l) => l.course),
    }));

    return NextResponse.json(rows, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("sample-question categories GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت دسته‌بندی‌ها." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    if (!body) return bad("بدنه‌ی درخواست نامعتبر است.");

    const title = str(body.title);
    // توضیح — متن غنی (HTML پاک‌سازی‌شده یا متن ساده)
    const parsedDescription = parseRichText(body.description, {
      field: "توضیح دسته",
      max: 300,
    });
    if (!parsedDescription.ok) return bad(parsedDescription.error);
    const description = parsedDescription.value;
    const icon = str(body.icon, "FileQuestion") || "FileQuestion";
    const sortOrder = int(body.sortOrder, 0);
    const published = bool(body.published, true);

    if (title.length < 2 || title.length > 80) {
      return bad("عنوان دسته باید بین ۲ تا ۸۰ نویسه باشد.");
    }
    if (!isSampleQuestionIcon(icon)) {
      return bad("آیکون انتخابی معتبر نیست.");
    }

    const courseIds = readCourseIds(body.courseIds);
    if (!courseIds) return bad("فهرست دوره‌های اختصاص‌یافته نامعتبر است.");
    if (courseIds.length > 0) {
      const found = await db.course.count({ where: { id: { in: courseIds } } });
      if (found !== courseIds.length)
        return bad("یکی از دوره‌های انتخاب‌شده پیدا نشد.");
    }

    const category = await db.sampleQuestionCategory.create({
      data: {
        title,
        description,
        icon,
        sortOrder,
        published,
        courseLinks: { create: courseIds.map((courseId) => ({ courseId })) },
      },
    });

    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error("sample-question categories POST error:", error);
    return NextResponse.json(
      { error: "خطا در ایجاد دسته‌بندی. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
