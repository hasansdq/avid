import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/teacher";
import { bad } from "@/lib/api-helpers";
import { parseOneQuestion, parseQuestionsInput } from "@/lib/exam-io";
import {
  countLiveAttempts,
  liveAttemptsLockedMessage,
} from "@/lib/exam-attempt";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/teacher/exams/[id]/questions — ثبت «لحظه‌ای» یک سوال در آزمونِ
 * خودِ استاد (دکمه‌ی ثبت هر سوال در ادیتور سوالات).
 *
 * body: { question: {id?, ...}, orderIds: string[], orderHint: number }
 * (توضیح کامل در نسخه‌ی مدیر: src/app/api/admin/exams/[id]/questions)
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("حساب استاد یافت نشد؛ دوباره وارد شوید.", 401);

  try {
    const { id } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true, creatorId: true } })
      .catch(() => null);
    if (!exam || exam.creatorId !== teacher.id)
      return bad("آزمون موردنظر یافت نشد یا متعلق به شما نیست.", 404);

    // قفل ویرایش سوالات حین برگزاری
    const live = await countLiveAttempts(id);
    if (live > 0) return bad(liveAttemptsLockedMessage(live), 423);

    const body = (await req.json().catch(() => null)) as {
      question?: unknown;
      orderIds?: unknown;
      orderHint?: unknown;
      /** جایگاه واقعی سوال در فهرست — فقط برای شماره‌ی پیام خطا */
      position?: unknown;
    } | null;
    if (!body || typeof body !== "object")
      return bad("داده‌ی ارسالی معتبر نیست.");

    const position = Number.isFinite(body.position)
      ? Math.max(1, Math.trunc(Number(body.position)))
      : 1;
    const row = parseOneQuestion(body.question, position);
    if (typeof row === "string") return bad(row);

    const orderIds = Array.isArray(body.orderIds)
      ? body.orderIds.filter(
          (v): v is string => typeof v === "string" && v.length > 0
        )
      : [];
    const orderHint = Number.isFinite(body.orderHint)
      ? Math.max(0, Math.trunc(Number(body.orderHint)))
      : 0;

    const savedQuestion = await db.$transaction(async (tx) => {
      const existingIds = new Set(
        (
          await tx.examQuestion.findMany({
            where: { examId: id },
            select: { id: true },
          })
        ).map((q) => q.id)
      );

      let questionId: string;
      if (row.id) {
        if (!existingIds.has(row.id))
          throw new Error("QUESTION_NOT_IN_EXAM");
        const { id: _qid, ...data } = row;
        await tx.examQuestion.update({
          where: { id: row.id },
          data: { ...data, order: 0 },
        });
        questionId = row.id;
      } else {
        const { id: _qid, ...data } = row;
        const created = await tx.examQuestion.create({
          data: { ...data, examId: id, order: 0 },
        });
        questionId = created.id;
      }

      // بازسازی ترتیب سوالات ثبت‌شده — درج این سوال در جایگاه محلی‌اش
      const finalOrder = orderIds.filter(
        (qid) => existingIds.has(qid) && qid !== questionId
      );
      const insertAt = Math.min(orderHint, finalOrder.length);
      finalOrder.splice(insertAt, 0, questionId);
      for (let i = 0; i < finalOrder.length; i++) {
        await tx.examQuestion.update({
          where: { id: finalOrder[i] },
          data: { order: i + 1 },
        });
      }
      return questionId;
    });

    const question = await db.examQuestion.findUnique({
      where: { id: savedQuestion },
    });
    return NextResponse.json({ ok: true, question });
  } catch (error) {
    if ((error as Error)?.message === "QUESTION_NOT_IN_EXAM")
      return bad("شناسه‌ی سؤال متعلق به این آزمون نیست.", 409);
    console.error("سوالات آزمون استاد — POST:", error);
    return NextResponse.json(
      { error: "خطا در ثبت سوال. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/teacher/exams/[id]/questions — ذخیره‌ی گروهی سوالات آزمون خودِ
 * استاد (در بخش «ساخت آزمون» پنل استاد). شناسهٔ سؤال‌های موجود حفظ می‌شود؛ ترتیب از روی آرایه است.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("حساب استاد یافت نشد؛ دوباره وارد شوید.", 401);

  try {
    const { id } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true, creatorId: true } })
      .catch(() => null);
    if (!exam || exam.creatorId !== teacher.id)
      return bad("آزمون موردنظر یافت نشد یا متعلق به شما نیست.", 404);

    // قفل ویرایش سوالات حین برگزاری
    const live = await countLiveAttempts(id);
    if (live > 0) return bad(liveAttemptsLockedMessage(live), 423);

    const body = await req.json().catch(() => null);
    const rows = parseQuestionsInput(body);
    if (typeof rows === "string") return bad(rows);

    // Retain existing question IDs when editing so historical answers and attachments stay linked.
    const saved = await db.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE "Exam" SET "id" = "id" WHERE "id" = ${id}`;
      const existing = new Set((await tx.examQuestion.findMany({ where: { examId: id }, select: { id: true } })).map(q => q.id));
      const retained = rows.flatMap(q => q.id ? [q.id] : []);
      if (retained.some(qid => !existing.has(qid))) return false;
      await tx.examQuestion.deleteMany({ where: { examId: id, id: { notIn: retained } } });
      for (const { id: qid, ...data } of rows) {
        if (qid) await tx.examQuestion.update({ where: { id: qid }, data });
        else await tx.examQuestion.create({ data: { ...data, examId: id } });
      }
      return true;
    });
    if (!saved) return bad("شناسه‌ی سؤال متعلق به این آزمون نیست یا تغییر کرده است.", 409);

    const questions = await db.examQuestion.findMany({
      where: { examId: id },
      orderBy: { order: "asc" },
    });
    return NextResponse.json({ ok: true, questions });
  } catch (error) {
    console.error("سوالات آزمون استاد — PUT:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی سوالات. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
