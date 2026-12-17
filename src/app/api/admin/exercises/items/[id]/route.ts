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

type Params = { params: Promise<{ id: string }> };

function withMeta<T extends { filesJson: string; category: { id: string; title: string } | null }>(
  row: T
) {
  const { filesJson, ...rest } = row;
  return { ...rest, files: parseExerciseFiles(filesJson) };
}

/**
 * GET/PUT/DELETE /api/admin/exercises/items/[id] —
 * جزئیات، ویرایش جزئی (شامل پیوست‌ها) و حذف تمرین.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(_req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const row = await db.exercise.findUnique({
      where: { id },
      include: { category: { select: { id: true, title: true } } },
    });
    if (!row) return bad("تمرین پیدا نشد.", 404);
    return NextResponse.json(withMeta(row), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/admin/exercises/items/[id] error:", error);
    return NextResponse.json({ error: "خطا در خواندن تمرین." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const data: Record<string, unknown> = {};

    if ("categoryId" in body) {
      const categoryId = str(body.categoryId).slice(0, 40);
      if (!categoryId) return bad("دسته‌ی تمرین انتخاب نشده است.");
      const category = await db.exerciseCategory.findUnique({
        where: { id: categoryId },
        select: { id: true },
      });
      if (!category) return bad("دسته‌ی تمرین پیدا نشد.", 404);
      data.categoryId = categoryId;
    }
    if ("title" in body) {
      const title = str(body.title);
      if (title.length < 2 || title.length > 160)
        return bad("عنوان تمرین باید بین ۲ تا ۱۶۰ نویسه باشد.");
      data.title = title;
    }
    if ("description" in body) {
      const parsed = parseRichText(body.description, { field: "توضیحات تمرین", max: 3000 });
      if (!parsed.ok) return bad(parsed.error);
      data.description = parsed.value;
    }
    if ("status" in body) {
      const status = str(body.status) || "draft";
      if (!isExerciseStatus(status))
        return bad("وضعیت تمرین باید «منتشر شده»، «پیش‌نویس» یا «منسوخ» باشد.");
      data.status = status;
    }
    if ("sortOrder" in body) data.sortOrder = int(body.sortOrder, 0);

    if ("files" in body) {
      const filesError = exerciseFilesInputError(body.files);
      if (filesError) return bad(filesError);
      const files = Array.isArray(body.files)
        ? body.files
            .map((f) => sanitizeExerciseFile(f))
            .filter((f): f is NonNullable<typeof f> => f !== null)
        : [];
      data.filesJson = serializeExerciseFiles(files.slice(0, EXERCISE_MAX_FILES));
    }

    if (Object.keys(data).length === 0)
      return bad("هیچ فیلد قابل ویرایشی ارسال نشده است.");

    const updated = await db.exercise
      .update({
        where: { id },
        data,
        include: { category: { select: { id: true, title: true } } },
      })
      .catch(() => null);
    if (!updated) return bad("تمرین پیدا نشد.", 404);

    return NextResponse.json(withMeta(updated), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("PUT /api/admin/exercises/items/[id] error:", error);
    return NextResponse.json({ error: "خطا در ویرایش تمرین." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const deleted = await db.exercise
      .delete({ where: { id }, select: { id: true } })
      .catch(() => null);
    if (!deleted) return bad("تمرین پیدا نشد.", 404);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DELETE /api/admin/exercises/items/[id] error:", error);
    return NextResponse.json({ error: "خطا در حذف تمرین." }, { status: 500 });
  }
}
