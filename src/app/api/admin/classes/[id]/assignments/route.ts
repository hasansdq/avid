import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str } from "@/lib/api-helpers";
import { recordUploadedFile } from "@/lib/uploaded-files";
import {
  MAX_ASSIGNMENT_FILES,
  parseAssignmentFiles,
  readAssignmentForm,
  parseFormFileEntries,
  saveAssignmentFileList,
  serializeAssignmentFiles,
  unlinkAssignmentFile,
  type AssignmentFileEntry,
} from "@/lib/assignments";
import { mkdir } from "node:fs/promises";
import { ASSIGNMENTS_DIR } from "@/lib/assignments";
import { parseRichText } from "@/lib/rich/rich-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/classes/[id]/assignments — تکالیف کلاس (نزولی بر اساس ایجاد)
 * همراه با شمارنده‌ی ارسال‌های هر تکلیف.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const classRoom = await db.classRoom.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!classRoom) return bad("کلاسی با این شناسه یافت نشد.", 404);

    const assignments = await db.assignment.findMany({
      where: { classId: id },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { submissions: true } } },
    });

    return NextResponse.json(
      {
        classTitle: classRoom.title,
        assignments: assignments.map((a) => ({
          ...a,
          files: parseAssignmentFiles(a),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("class assignments GET error:", error);
    return bad("خطا در دریافت تکالیف کلاس.", 500);
  }
}

/**
 * POST /api/admin/classes/[id]/assignments — ایجاد تکلیف (multipart/form-data)
 *
 * fields:
 *  • title        (الزامی، ۲ تا ۱۲۰ نویسه)
 *  • description  (اختیاری)
 *  • dueDate      (اختیاری — YYYY-MM-DD)
 *  • file         (اختیاری — تصویر/PDF/ویدئو — چندتایی، تکرار فیلد)
 *  • files        (اختیاری — JSON [{url,name}] لینک‌های بیرونی/داخلی)
 */
export async function POST(req: NextRequest, { params }: Params) {
  const newUploads: string[] = [];
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const classRoom = await db.classRoom.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!classRoom) return bad("کلاسی با این شناسه یافت نشد.", 404);

    const form = await readAssignmentForm(req);
    if (form instanceof Response) return form;
    const title = str(form.get("title")).trim();
    // توضیحات تکلیف — متن غنی (HTML پاک‌سازی‌شده یا متن ساده)
    const parsedDescription = parseRichText(form.get("description"), {
      field: "توضیحات تکلیف",
      max: 2000,
    });
    if (!parsedDescription.ok) return bad(parsedDescription.error);
    const description = parsedDescription.value;
    if (title.length < 2 || title.length > 120) {
      return bad("عنوان تکلیف باید بین ۲ تا ۱۲۰ نویسه باشد.");
    }

    // — مهلت تحویل (اختیاری) —
    const dueRaw = str(form.get("dueDate")).trim();
    let dueDate: Date | null = null;
    if (dueRaw) {
      const ts = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? `${dueRaw}T00:00:00` : dueRaw
      );
      if (Number.isNaN(ts)) return bad("مهلت تحویل نامعتبر است.");
      dueDate = new Date(ts);
    }

    // — پیوست‌ها (اختیاری، چندتایی) — لینک‌ها + فایل‌های آپلودی —
    const entries = parseFormFileEntries(form.get("files"));
    if (typeof entries === "string") return bad(entries);
    const uploads = form
      .getAll("file")
      .filter((f): f is File => f instanceof File && f.size > 0);
    if (entries.length + uploads.length > MAX_ASSIGNMENT_FILES) {
      return bad(`حداکثر ${MAX_ASSIGNMENT_FILES} فایل برای هر تکلیف مجاز است.`);
    }

    const files: AssignmentFileEntry[] = [...entries];
    if (uploads.length > 0) {
      await mkdir(ASSIGNMENTS_DIR, { recursive: true });
      const savedList = await saveAssignmentFileList(uploads, "files");
      if (typeof savedList === "string") return bad(savedList);
      for (const saved of savedList.saved) {
        newUploads.push(saved.fileUrl);
        files.push({ url: saved.fileUrl, name: saved.fileName });
        await recordUploadedFile({
          url: saved.fileUrl,
          name: saved.fileUrl.split("/").pop() ?? saved.fileName,
          originalName: "",
          ext: (saved.fileUrl.split(".").pop() ?? "").toLowerCase(),
          mime: "",
          size: saved.size,
          section: "assignments",
          uploader: "مدیر — پیوست تکلیف",
        });
      }
    }
    const cols = serializeAssignmentFiles(files);

    const assignment = await db.assignment.create({
      data: {
        classId: id,
        title,
        description,
        dueDate,
        ...cols,
      },
      include: { _count: { select: { submissions: true } } },
    });

    newUploads.length = 0;
    return NextResponse.json(
      { ...assignment, files: parseAssignmentFiles(assignment) },
      { status: 201 }
    );
  } catch (error) {
    for (const url of newUploads) unlinkAssignmentFile(url);
    console.error("class assignments POST error:", error);
    return bad("خطا در ایجاد تکلیف. لطفاً دوباره تلاش کنید.", 500);
  }
}
