import { learnerTargets } from "@/lib/course-assignment-access";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { recordUploadedFile } from "@/lib/uploaded-files";
import {
  MAX_ASSIGNMENT_FILES,
  parseAssignmentFiles,
  readAssignmentForm,
  saveAssignmentFileList,
  serializeAssignmentFiles,
  unlinkAssignmentFile,
  type AssignmentFileEntry,
} from "@/lib/assignments";
import { mkdir } from "node:fs/promises";
import { ASSIGNMENTS_DIR } from "@/lib/assignments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ assignmentId: string }> };

/**
 * POST /api/panel/assignments/[assignmentId]/submit — ارسال تکلیف دانش‌آموز
 * (multipart/form-data)
 *
 * fields:
 *  • note       (اختیاری — تا ۱۰۰۰ نویسه)
 *  • file       (الزامی — تصویر/PDF/ویدئو؛ چندتایی، تکرار فیلد)
 *  • keepFiles  (اختیاری — JSON [{url,name}] فایل‌های ارسال قبلی که باید
 *                بمانند؛ فقط urlهای متعلق به ارسال خود کاربر پذیرفته می‌شود)
 *
 *  • کاربر باید وارد شده باشد و عضو کلاسِ تکلیف؛ کاربر مسدود نمی‌تواند ارسال کند.
 *  • هر (تکلیف، کاربر) یک ارسال دارد — ارسال دوباره «فهرست نهایی» را جایگزین
 *    می‌کند: فایل‌های نگه‌داشته + آپلود‌های جدید؛ فایل‌های قبلیِ غایب از دیسک
 *    حذف و وضعیت به «مشاهده نشده» برمی‌گردد.
 *  • فایل‌های ارسال خصوصی‌اند و فقط مدیر و مالکشان می‌بینند.
 */
export async function POST(
  req: NextRequest,
  { params }: Params
) {
  const newUploads: string[] = [];
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
    }

    const fresh = await db.user.findUnique({
      where: { id: session.id },
      select: { status: true },
    });
    if (fresh?.status === "blocked") {
      return NextResponse.json(
        { error: "حساب شما توسط مدیر مسدود شده است." },
        { status: 403 }
      );
    }

    const { assignmentId } = await params;
    const assignment = await db.assignment.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        classId: true,
        courseId: true,
        groupId: true,
        title: true,
        course: { select: { title: true } },
      },
    });
    if (!assignment) {
      return NextResponse.json(
        { error: "تکلیف یافت نشد." },
        { status: 404 }
      );
    }

    // — دسترسی: عضویت در کلاسِ تکلیف، یا فراگیرِ دوره با تطبیق گروه هدف —
    if (assignment.classId) {
      const membership = await db.classMembership.findUnique({
        where: { userId_classId: { userId: session.id, classId: assignment.classId } },
        select: { id: true },
      });
      if (!membership) {
        return NextResponse.json(
          { error: "شما عضو کلاسِ این تکلیف نیستید." },
          { status: 403 }
        );
      }
    } else if (assignment.courseId) {
      // تکلیف گروهی → فقط فراگیران همان گروه؛ تکلیف کل دوره → همه‌ی فراگیران
      // دوره (ثبت‌نام گروه‌دار از طریق group.courseId و بدون گروه با تطبیق عنوان)
      const { courseIds, groupIds } = await learnerTargets(session.id);
      const learner = courseIds.includes(assignment.courseId) &&
        (!assignment.groupId || groupIds.includes(assignment.groupId));
      if (!learner) {
        return NextResponse.json(
          { error: "شما فراگیرِ این دوره نیستید یا این تکلیف برای گروه شما نیست." },
          { status: 403 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "تکلیف یافت نشد." },
        { status: 404 }
      );
    }

    const form = await readAssignmentForm(req);
    if (form instanceof Response) return form;
    const noteRaw = form.get("note");
    const note =
      (typeof noteRaw === "string" ? noteRaw : "").trim().slice(0, 1000);

    // — فایل‌های جدید (چندتایی) —
    const uploads = form
      .getAll("file")
      .filter((f): f is File => f instanceof File && f.size > 0);

    // — فایل‌های ارسال قبلی که باید بمانند — فقط urlهای همان ارسال مجازند —
    const existing = await db.assignmentSubmission.findUnique({
      where: { assignmentId_userId: { assignmentId, userId: session.id } },
    });
    const existingFiles = existing ? parseAssignmentFiles(existing) : [];

    const keepRaw = form.get("keepFiles");
    const keepStr =
      typeof keepRaw === "string" && keepRaw.trim() ? keepRaw : "[]";
    let keepParsed: unknown;
    try {
      keepParsed = JSON.parse(keepStr);
    } catch {
      keepParsed = null;
    }
    const kept: AssignmentFileEntry[] = [];
    if (Array.isArray(keepParsed)) {
      const allowed = new Set(existingFiles.map((f) => f.url));
      for (const e of keepParsed) {
        if (!e || typeof e !== "object") continue;
        const url =
          typeof (e as { url?: unknown }).url === "string"
            ? (e as { url: string }).url.trim()
            : "";
        if (!url || !allowed.has(url)) continue; // فقط فایل‌های خودِ این ارسال
        const meta = existingFiles.find((f) => f.url === url)!;
        kept.push({ url, name: meta.name });
      }
    }

    if (kept.length + uploads.length === 0) {
      return NextResponse.json(
        {
          error:
            "حداقل یک فایل برای تکلیف لازم است — فایل جدید اضافه کنید یا فایل قبلی را نگه دارید.",
        },
        { status: 400 }
      );
    }
    if (kept.length + uploads.length > MAX_ASSIGNMENT_FILES) {
      return NextResponse.json(
        { error: `حداکثر ${MAX_ASSIGNMENT_FILES} فایل برای هر ارسال مجاز است.` },
        { status: 400 }
      );
    }

    // — ذخیره‌ی آپلودهای جدید —
    const files: AssignmentFileEntry[] = [...kept];
    if (uploads.length > 0) {
      await mkdir(ASSIGNMENTS_DIR, { recursive: true });
      const savedList = await saveAssignmentFileList(uploads, "submissions");
      if (typeof savedList === "string") {
        return NextResponse.json({ error: savedList }, { status: 400 });
      }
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
          uploader: `${session.firstName} ${session.lastName}`.trim() || session.phone,
        });
      }
    }

    const cols = serializeAssignmentFiles(files);
    const submission = existing
      ? await db.assignmentSubmission.update({
          where: { id: existing.id, updatedAt: existing.updatedAt, filesJson: existing.filesJson, fileUrl: existing.fileUrl },
          data: { note, ...cols, status: "unseen", reviewedAt: null },
        })
      : await db.assignmentSubmission.create({
          data: { assignmentId, userId: session.id, note, ...cols },
        });
    newUploads.length = 0;

    // — فایل‌های قبلیِ غایب از فهرست نهایی → حذف از دیسک —
    const keptUrls = new Set(files.map((f) => f.url));
    for (const old of existingFiles) {
      if (!keptUrls.has(old.url)) unlinkAssignmentFile(old.url);
    }

    return NextResponse.json(
      { ...submission, files: parseAssignmentFiles(submission) },
      { status: existing ? 200 : 201 }
    );
  } catch (error) {
    for (const url of newUploads) unlinkAssignmentFile(url);
    if (error instanceof Error && "code" in error && (error.code === "P2025" || error.code === "P2002")) {
      return NextResponse.json({ error: "ارسال هم‌زمان تغییر کرده است. صفحه را دوباره بارگیری کنید." }, { status: 409 });
    }
    console.error("panel assignment submit error:", error);
    return NextResponse.json(
      { error: "خطا در ارسال تکلیف. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
