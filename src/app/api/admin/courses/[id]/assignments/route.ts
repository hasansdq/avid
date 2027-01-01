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
 * GET /api/admin/courses/[id]/assignments — تکالیف دوره (نزولی بر اساس ایجاد)
 * همراه با عنوان گروه هدف و شمارنده‌ی ارسال‌های هر تکلیف.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const course = await db.course.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!course) return bad("دوره‌ای با این شناسه یافت نشد.", 404);

    const assignments = await db.assignment.findMany({
      where: { courseId: id },
      orderBy: { createdAt: "desc" },
      include: {
        group: { select: { id: true, title: true } },
        _count: { select: { submissions: true } },
      },
    });

    return NextResponse.json(
      {
        courseTitle: course.title,
        assignments: assignments.map((a) => ({
          ...a,
          files: parseAssignmentFiles(a),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("course assignments GET error:", error);
    return bad("خطا در دریافت تکالیف دوره.", 500);
  }
}

/**
 * POST /api/admin/courses/[id]/assignments — ایجاد تکلیف دوره (multipart/form-data)
 *
 * fields:
 *  • title        (الزامی، ۲ تا ۱۲۰ نویسه)
 *  • description  (اختیاری — متن غنی)
 *  • dueDate      (اختیاری — YYYY-MM-DD)
 *  • file         (اختیاری — تصویر/PDF/ویدئو — چندتایی، تکرار فیلد)
 *  • files        (اختیاری — JSON [{url,name}] لینک‌های بیرونی/داخلی)
 *  • groupIds     (اختیاری — JSON آرایه‌ی شناسه‌ی گروه‌های زمانی هدف؛
 *                  خالی/نبودن = تکلیف برای کل دوره)
 *
 * «ارسال انتخابی به گروه‌ها»: برای هر گروه انتخاب‌شده یک تکلیف مستقل با
 * محتوای یکسان ساخته می‌شود (groupId آن گروه)؛ بدون گروه انتخاب‌شده،
 * یک تکلیف با groupId=null برای همه‌ی فراگیران دوره ساخته می‌شود.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const newUploads: string[] = [];
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const course = await db.course.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!course) return bad("دوره‌ای با این شناسه یافت نشد.", 404);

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

    // — گروه‌های زمانی هدف (اختیاری — انتخابی) —
    let groupIds: string[] = [];
    const targetFields = form.getAll("groupIds");
    if (targetFields.length > 1 || (targetFields.length && (typeof targetFields[0] !== "string" || !targetFields[0].trim()))) return bad("فهرست گروه‌های هدف نامعتبر است.");
    const groupsRaw = str(targetFields[0]).trim();
    if (groupsRaw) {
      try {
        const parsed: unknown = JSON.parse(groupsRaw);
        if (!Array.isArray(parsed) || parsed.length > 20 ||
            parsed.some(g => typeof g !== "string" || !g.trim()) ||
            new Set(parsed).size !== parsed.length) return bad("فهرست گروه‌های هدف نامعتبر است.");
        groupIds = parsed;
      } catch {
        return bad("فهرست گروه‌های هدف نامعتبر است.");
      }
    }
    // هر گروه باید متعلق به همین دوره باشد
    if (groupIds.length > 0) {
      const valid = await db.courseGroup.count({
        where: { id: { in: groupIds }, courseId: id, archived: false },
      });
      if (valid !== groupIds.length) {
        return bad("یکی از گروه‌های انتخاب‌شده به این دوره تعلق ندارد.");
      }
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
          uploader: "مدیر — پیوست تکلیف دوره",
        });
      }
    }
    const cols = serializeAssignmentFiles(files);

    // — یک تکلیف برای کل دوره، یا یک تکلیف مستقل برای هر گروه انتخاب‌شده —
    const targets: (string | null)[] =
      groupIds.length > 0 ? groupIds : [null];
    const created = await db.$transaction(targets.map(groupId =>
      db.assignment.create({
        data: { courseId: id, groupId, title, description, dueDate, ...cols },
        select: { id: true, groupId: true },
      })
    ));

    newUploads.length = 0;
    return NextResponse.json(
      {
        ok: true,
        created: created.length,
        assignments: created,
      },
      { status: 201 }
    );
  } catch (error) {
    for (const url of newUploads) unlinkAssignmentFile(url);
    console.error("course assignments POST error:", error);
    return bad("خطا در ایجاد تکلیف دوره. لطفاً دوباره تلاش کنید.", 500);
  }
}
