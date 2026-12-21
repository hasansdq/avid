import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parseOneQuestion, parseQuestionsInput } from "@/lib/exam-io";
import {
  countLiveAttempts,
  liveAttemptsLockedMessage,
} from "@/lib/exam-attempt";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/exams/[id]/questions — ثبت «لحظه‌ای» یک سوال (دکمه‌ی ثبت
 * هر سوال در ادیتور سوالات).
 *
 * body: {
 *   question: { id?, type, text, image, video, points, options, answer },
 *   orderIds: string[],  // شناسه‌ی سایر سوالات ثبت‌شده به ترتیب محلی (بدون این سوال)
 *   orderHint: number    // چند سوال ثبت‌شده قبل از این سوال در فهرست محلی هستند
 * }
 *
 * سوال جدید ساخته یا ویرایش می‌شود و ترتیب سوالات ثبت‌شده بر اساس
 * جایگاه محلی سوال بازسازی می‌شود (orderHint جای این سوال را تعیین می‌کند).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true } })
      .catch(() => null);
    if (!exam) return bad("آزمونی با این شناسه یافت نشد.", 404);

    // قفل ویرایش سوالات حین برگزاری — تغییر سوال وسط پاسخ‌دهی،
    // برگه‌ی مرور و تصحیح کاربران فعال را بی‌اعتبار می‌کند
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

    // orderIds — شناسه‌ی سوالات ثبت‌شده‌ی این آزمون به ترتیب محلی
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

      // بازسازی ترتیب سوالات ثبت‌شده — orderIds بدون این سوال + درج در orderHint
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
    console.error("exam question POST error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت سوال. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/exams/[id]/questions — ذخیره‌ی گروهی سوالات آزمون
 * شناسهٔ سؤال‌های موجود حفظ می‌شود؛ ترتیب از روی آرایه است.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true } })
      .catch(() => null);
    if (!exam) return bad("آزمونی با این شناسه یافت نشد.", 404);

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
    console.error("exam questions PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی سوالات. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
