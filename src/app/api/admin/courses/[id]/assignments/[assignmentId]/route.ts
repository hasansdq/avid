import { releaseAssignmentFile } from "@/lib/course-assignment-access";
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

type Params = { params: Promise<{ id: string; assignmentId: string }> };

/**
 * PUT /api/admin/courses/[id]/assignments/[assignmentId] — ویرایش تکلیف دوره
 * (multipart/form-data)
 *
 * fields:
 *  • title / description / dueDate
 *  • files  (JSON [{url,name}] — فایل‌های قبلیِ نگه‌داشته + لینک‌های جدید؛
 *            فایل‌های قبلیِ غایب از این فهرست از دیسک حذف می‌شوند)
 *  • file   (چندتایی — تصویر/PDF/ویدئو؛ به انتهای فهرست اضافه می‌شود)
 *
 * DELETE — حذف تکلیف (ارسال‌هایش با Cascade حذف و فایل‌ها از دیسک پاک می‌شوند)
 */
export async function PUT(
  req: NextRequest,
  { params }: Params
) {
  const newUploads: string[] = [];
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id, assignmentId } = await params;
    const assignment = await db.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment || assignment.courseId !== id) {
      return bad("تکلیفی با این شناسه در این دوره یافت نشد.", 404);
    }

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

    const dueRaw = str(form.get("dueDate")).trim();
    let dueDate: Date | null = null;
    if (dueRaw) {
      const ts = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? `${dueRaw}T00:00:00` : dueRaw
      );
      if (Number.isNaN(ts)) return bad("مهلت تحویل نامعتبر است.");
      dueDate = new Date(ts);
    }

    // — فهرست نهایی: فایل‌های نگه‌داشته/لینک‌ها + آپلودهای جدید —
    const oldFiles = parseAssignmentFiles(assignment);
    const entries = parseFormFileEntries(form.get("files"), oldFiles);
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
          uploader: "مدیر — پیوست تکلیف دوره",
        });
      }
    }

    const updated = await db.assignment.update({
      where: { id: assignmentId, updatedAt: assignment.updatedAt, filesJson: assignment.filesJson, fileUrl: assignment.fileUrl },
      data: { title, description, dueDate, ...serializeAssignmentFiles(files) },
      include: {
        group: { select: { id: true, title: true } },
        _count: { select: { submissions: true } },
      },
    });
    newUploads.length = 0;
    // — فایل‌های قبلیِ غایب از فهرست نهایی → حذف از دیسک (فقط مسیر خصوصی خودمان) —
    const keptUrls = new Set(files.map((f) => f.url));
    for (const old of oldFiles) {
      if (!keptUrls.has(old.url)) await releaseAssignmentFile(old.url);
    }

    return NextResponse.json({
      ...updated,
      files: parseAssignmentFiles(updated),
    });
  } catch (error) {
    for (const url of newUploads) unlinkAssignmentFile(url);
    if (error instanceof Error && "code" in error && error.code === "P2025") {
      return bad("تکلیف هم‌زمان تغییر کرده است. صفحه را دوباره بارگیری کنید.", 409);
    }
    console.error("course assignment PUT error:", error);
    return bad("خطا در ویرایش تکلیف. لطفاً دوباره تلاش کنید.", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: Params
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id, assignmentId } = await params;
    const assignment = await db.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment || assignment.courseId !== id) {
      return bad("تکلیفی با این شناسه در این دوره یافت نشد.", 404);
    }

    const files = await db.$transaction(async (tx) => {
      const submissions = await tx.assignmentSubmission.findMany({ where: { assignmentId } });
      const deleted = await tx.assignment.delete({ where: { id: assignmentId } });
      return [...parseAssignmentFiles(deleted), ...submissions.flatMap(parseAssignmentFiles)];
    });
    for (const file of files) await releaseAssignmentFile(file.url);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("course assignment DELETE error:", error);
    return bad("خطا در حذف تکلیف. لطفاً دوباره تلاش کنید.", 500);
  }
}
