import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { acceptsAnswerFiles, answerFileSelect } from "@/lib/exam-attachments";
import { readExamSnapshot } from "@/lib/exam-snapshot";
import { sheetTiming, finalizeExpiredAttempt } from "@/lib/exam-attempt";
import { answerMime, getExamUploadLimits, readAnswerFile } from "@/lib/exam-attachments-server";
export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const session = await getSessionUser(req);
    if (!session) return error("ابتدا وارد حساب کاربری شوید.", 401);
    const user = await db.user.findUnique({ where: { id: session.id }, select: { status: true } });
    if (!user || user.status === "blocked") return error("دسترسی مجاز نیست.", 403);
    const { id } = await params;
    const attemptId = req.nextUrl.searchParams.get("attemptId") ?? "";
    const questionId = req.nextUrl.searchParams.get("questionId") ?? "";
    const attempt = await db.examAttempt.findFirst({ where: { id: attemptId, examId: id, userId: session.id, finishedAt: null }, include: { exam: { select: { durationMinutes: true, mandatory: true, endsAt: true } } } });
    if (!attempt) return error("پاسخ‌برگه‌ی فعال یافت نشد.", 404);
    const snapshot = readExamSnapshot(attempt.examSnapshot);
    const timing = sheetTiming(attempt, attempt.exam);
    if (timing.expired(Date.now(), 3000)) {
      if (timing.deadlineMs !== null && timing.expired(Date.now())) await finalizeExpiredAttempt(attemptId, timing.deadlineMs);
      return error("زمان آزمون به پایان رسیده است.", 409);
    }
    const question = snapshot ? snapshot.questions.find(q => q.id === questionId) : await db.examQuestion.findFirst({ where: { id: questionId, examId: id }, select: { type: true } });
    if (!question || !acceptsAnswerFiles(question.type)) return error("این سؤال امکان ارسال فایل ندارد.", 400);
    const limits = await getExamUploadLimits();
    const maxBytes = limits.maxMb * 1024 * 1024;
    if (await db.examAnswerFile.count({ where: { attemptId } }) >= limits.maxFiles)
      return error("سقف تعداد فایل‌های این آزمون پر شده است.", 409);
    const bytes = await readAnswerFile(req, maxBytes);
    if (!bytes) return error("فایل خالی یا بیش از حجم مجاز است.", 413);
    const mime = answerMime(bytes);
    if (!mime) return error("فقط تصاویر معتبر و فایل PDF مجاز هستند.", 415);
    let name = "answer";
    try { name = decodeURIComponent(req.headers.get("x-file-name") ?? "answer").replace(/[\\/\x00-\x1f\x7f]/g, "_").slice(0, 180) || "answer"; } catch { /* fallback */ }
    const result = await db.$transaction(async (tx) => {
      // A write before counting acquires SQLite's write lock. Submit/delete use the same attempt row.
      const locked = await tx.examAttempt.updateMany({ where: { id: attemptId, examId: id, userId: session.id, finishedAt: null }, data: { userId: session.id } });
      if (!locked.count) return null;
      const currentLimits = await tx.siteSettings.findUnique({ where: { id: "main" }, select: { examUploadMaxMb: true, examUploadMaxFiles: true } });
      const maxFiles = currentLimits?.examUploadMaxFiles ?? limits.maxFiles;
      if (bytes.length > (currentLimits?.examUploadMaxMb ?? limits.maxMb) * 1024 * 1024 ||
          await tx.examAnswerFile.count({ where: { attemptId } }) >= maxFiles) return null;
      if (timing.expired(Date.now(), 3000)) return null;
      return tx.examAnswerFile.create({ data: { attemptId, questionId, name, mime, size: bytes.length, content: bytes.toString("base64") }, select: answerFileSelect });
    });
    if (!result && timing.deadlineMs !== null && timing.expired(Date.now())) {
      await finalizeExpiredAttempt(attemptId, timing.deadlineMs);
    }
    return result ? NextResponse.json(result, { status: 201 }) : error("سقف فایل‌ها پر شده یا آزمون پایان یافته است.", 409);
  } catch (e) { console.error("exam file upload:", e); return error("ارسال فایل ناموفق بود؛ دوباره تلاش کنید.", 500); }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const session = await getSessionUser(req);
    if (!session) return error("ابتدا وارد حساب کاربری شوید.", 401);
    const { id } = await params;
    const attemptId = req.nextUrl.searchParams.get("attemptId") ?? "";
    const fileId = req.nextUrl.searchParams.get("fileId") ?? "";
    const result = await db.$transaction(async (tx) => {
      const locked = await tx.examAttempt.updateMany({ where: { id: attemptId, examId: id, userId: session.id, finishedAt: null, user: { status: { not: "blocked" } } }, data: { userId: session.id } });
      if (!locked.count) return false;
      const attempt = await tx.examAttempt.findUnique({ where: { id: attemptId }, include: { exam: { select: { durationMinutes: true, mandatory: true, endsAt: true } } } });
      if (!attempt) return false;
      const timing = sheetTiming(attempt, attempt.exam);
      if (timing.expired(Date.now(), 3000)) return { expired: timing.expired(Date.now()) ? timing.deadlineMs : null };
      const deleted = await tx.examAnswerFile.deleteMany({ where: { id: fileId, attemptId } });
      return deleted.count > 0;
    });
    if (typeof result === "object") {
      if (result.expired !== null) await finalizeExpiredAttempt(attemptId, result.expired);
      return error("زمان آزمون به پایان رسیده است.", 409);
    }
    return result ? NextResponse.json({ ok: true }) : error("فایل یافت نشد یا آزمون پایان یافته است.", 404);
  } catch (e) { console.error("exam file delete:", e); return error("حذف فایل ناموفق بود.", 500); }
}
