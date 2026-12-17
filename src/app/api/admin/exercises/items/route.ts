import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, int, bad } from "@/lib/api-helpers";
import { parseRichText } from "@/lib/rich/rich-html";
import {
  EXERCISE_MAX_FILES,
  exerciseFilesInputError,
  sanitizeExerciseFile,
  serializeExerciseFiles,
  isExerciseStatus,
  parseExerciseFiles,
} from "@/lib/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** شکل خروجی مدیریت: تمرین + نام دسته + پیوست‌های parse‌شده */
function withMeta<T extends { filesJson: string; category: { id: string; title: string } | null }>(
  row: T
) {
  const { filesJson, ...rest } = row;
  return { ...rest, files: parseExerciseFiles(filesJson) };
}

/**
 * GET /api/admin/exercises/items?categoryId= — فهرست تمرین‌ها
 * (فیلتر اختیاری بر دسته) — فقط برای ماژول مدیریت.
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const categoryId = str(req.nextUrl.searchParams.get("categoryId"));
    const rows = await db.exercise.findMany({
      where: categoryId ? { categoryId } : undefined,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      include: { category: { select: { id: true, title: true } } },
    });
    return NextResponse.json(rows.map(withMeta), NO_STORE);
  } catch (error) {
    console.error("GET /api/admin/exercises/items error:", error);
    return NextResponse.json({ error: "خطا در خواندن تمرین‌ها." }, { status: 500 });
  }
}

/**
 * POST /api/admin/exercises/items — تمرین جدید
 * بدنه: { categoryId, title, description?, status?, sortOrder?, files? }
 */
export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const categoryId = str(body.categoryId).slice(0, 40);
    if (!categoryId) return bad("دسته‌ی تمرین انتخاب نشده است.");

    const title = str(body.title);
    if (title.length < 2 || title.length > 160)
      return bad("عنوان تمرین باید بین ۲ تا ۱۶۰ نویسه باشد.");

    const status = str(body.status, "draft") || "draft";
    if (!isExerciseStatus(status))
      return bad("وضعیت تمرین باید «منتشر شده»، «پیش‌نویس» یا «منسوخ» باشد.");

    const filesError = exerciseFilesInputError(body.files);
    if (filesError) return bad(filesError);
    const files = Array.isArray(body.files)
      ? body.files
          .map((f) => sanitizeExerciseFile(f))
          .filter((f): f is NonNullable<typeof f> => f !== null)
      : [];

    const category = await db.exerciseCategory.findUnique({
      where: { id: categoryId },
      select: { id: true, title: true },
    });
    if (!category) return bad("دسته‌ی تمرین پیدا نشد.", 404);

    // توضیحات تمرین — متن غنی (HTML پاک‌سازی‌شده یا متن ساده)
    const parsedDescription = parseRichText(body.description, {
      field: "توضیحات تمرین",
      max: 3000,
    });
    if (!parsedDescription.ok) return bad(parsedDescription.error);
    const description = parsedDescription.value;

    const created = await db.exercise.create({
      data: {
        categoryId,
        title,
        description,
        status,
        sortOrder: int(body.sortOrder, 0),
        filesJson: serializeExerciseFiles(files.slice(0, EXERCISE_MAX_FILES)),
      },
      include: { category: { select: { id: true, title: true } } },
    });

    return NextResponse.json(withMeta(created), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST /api/admin/exercises/items error:", error);
    return NextResponse.json({ error: "خطا در ساخت تمرین." }, { status: 500 });
  }
}
