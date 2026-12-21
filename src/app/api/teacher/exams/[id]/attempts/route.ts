import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/teacher";
import { bad, float } from "@/lib/api-helpers";
import {
  gradeAttempt,
  parseJsonField,
  type GradingQuestion,
  type QuestionAnswer,
  type QuestionOptions,
  type QuestionType,
} from "@/lib/exam";

import { readExamSnapshot } from "@/lib/exam-snapshot";
import { answerFileSelect } from "@/lib/exam-attachments";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/teacher/exams/[id]/attempts — پاسخ‌برگه‌های کاربران به آزمونِ
 * خودِ استاد (همراه نام کاربر — برای تصحیح در پنل استاد).
 *
 * PATCH /api/teacher/exams/[id]/attempts — ثبت نمره‌ی پاسخ‌برگه (تصحیح تشریحی).
 * بدنه: { attemptId, grades: { [questionId]: نمره }, finalManual?: boolean, finalScore?: number }
 * سازگاری با قبل: { attemptId, score } قدیمی همچنان کار می‌کند (نمره‌ی نهایی دستی).
 */
async function ownExam(id: string, teacherId: string) {
  return db.exam
    .findUnique({ where: { id }, select: { id: true, creatorId: true } })
    .then((exam) => (exam && exam.creatorId === teacherId ? exam : null))
    .catch(() => null);
}

export async function GET(req: NextRequest, { params }: Params) {
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("حساب استاد یافت نشد؛ دوباره وارد شوید.", 401);

  try {
    const { id } = await params;
    if (!(await ownExam(id, teacher.id)))
      return bad("آزمون موردنظر یافت نشد یا متعلق به شما نیست.", 404);

    const attempts = await db.examAttempt.findMany({
      where: { examId: id },
      orderBy: { createdAt: "desc" },
      include: {
        answerFiles: { select: answerFileSelect },
        user: {
          // id برای گروه‌بندی نوبت‌های یک کاربر (شرکت‌کنندگان مکرر) در پنل
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
      },
    });

    return NextResponse.json(attempts);
  } catch (error) {
    console.error("پاسخ‌برگه‌های آزمون استاد — GET:", error);
    return NextResponse.json(
      { error: "خطا در دریافت پاسخ‌های آزمون." },
      { status: 500 }
    );
  }
}

/** گرد کردن نمره به دو رقم اعشار برای ذخیره‌سازی تمیز */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("حساب استاد یافت نشد؛ دوباره وارد شوید.", 401);

  try {
    const { id } = await params;
    if (!(await ownExam(id, teacher.id)))
      return bad("آزمون موردنظر یافت نشد یا متعلق به شما نیست.", 404);

    const body = (await req.json().catch(() => null)) as {
      attemptId?: unknown;
      grades?: unknown;
      finalManual?: unknown;
      finalScore?: unknown;
      score?: unknown; // قالب قدیمی
    } | null;

    const attemptId =
      typeof body?.attemptId === "string" ? body.attemptId : "";
    if (!attemptId) return bad("شناسه‌ی پاسخ‌برگه لازم است.");

    const attempt = await db.examAttempt
      .findUnique({ where: { id: attemptId } })
      .catch(() => null);
    if (!attempt || attempt.examId !== id)
      return bad("پاسخ‌برگه‌ای با این شناسه در این آزمون یافت نشد.", 404);

    // سوالات فعلی آزمون — برای اعتبارسنجی نمره‌ی هر سوال (۰ تا points)
    if (!attempt.finishedAt) return bad("این پاسخ‌برگه هنوز ثبت نهایی نشده است.", 409);
    const questions = readExamSnapshot(attempt.examSnapshot)?.questions ?? await db.examQuestion.findMany({
      where: { examId: id },
      orderBy: { order: "asc" },
    });
    const pointsById = new Map(questions.map((q) => [q.id, q.points]));

    // نمره‌ی خودکار هر سوال (برای پاسخ‌برگه‌های قدیمی که grades ندارند)
    const answersMap = parseJsonField<Record<string, unknown>>(
      attempt.answers,
      {}
    );
    const gradingQuestions: GradingQuestion[] = questions.map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      points: q.points,
      options: parseJsonField<QuestionOptions>(q.options, {}),
      answer: parseJsonField<QuestionAnswer>(q.answer, {}),
    }));
    const autoEarned = new Map(
      gradeAttempt(gradingQuestions, answersMap, new Set((await db.examAnswerFile.findMany({ where: { attemptId }, select: { questionId: true } })).map(f => f.questionId))).perQuestion.map((g) => [
        g.questionId,
        g.earned,
      ])
    );
    const storedGrades = parseJsonField<Record<string, number>>(
      attempt.grades,
      {}
    );

    // ————— نمره‌ی سوالات: incoming ⊃ ذخیره‌شده ⊃ خودکار —————
    const incomingRaw = body?.grades;
    const incoming: Record<string, number> = {};
    if (incomingRaw && typeof incomingRaw === "object" && !Array.isArray(incomingRaw)) {
      for (const [qid, value] of Object.entries(
        incomingRaw as Record<string, unknown>
      )) {
        if (!pointsById.has(qid))
          return bad("نمره‌ی یکی از سوالات به سوال معتبر این آزمون اشاره ندارد.");
        const v = typeof value === "number" ? value : parseFloat(String(value));
        if (!Number.isFinite(v) || v < 0)
          return bad("نمره‌ی سوال باید عددی مثبت باشد.");
        const max = pointsById.get(qid) ?? 0;
        if (v > max + 0.001)
          return bad(
            `نمره‌ی سوال نمی‌تواند بیش از نمره‌ی همان سوال (${max}) باشد.`
          );
        incoming[qid] = round2(Math.min(v, max));
      }
    } else if (incomingRaw !== undefined && incomingRaw !== null) {
      return bad("ساختار نمره‌ی سوالات معتبر نیست.");
    }

    // نمره‌ی مؤثر هر سوال = ورودی استاد > ذخیره‌شده > خودکار
    const effective: Record<string, number> = {};
    for (const q of questions) {
      effective[q.id] =
        q.id in incoming
          ? incoming[q.id]
          : q.id in storedGrades
            ? storedGrades[q.id]
            : (autoEarned.get(q.id) ?? 0);
    }
    const gradesSum = round2(
      Object.values(effective).reduce((sum, v) => sum + v, 0)
    );

    // ————— نمره‌ی نهایی: خودکار (جمع نمره‌ی سوالات) یا دستی —————
    let finalScore: number;
    let scoreManual: boolean;

    const finalManual = body?.finalManual === true;
    if (finalManual) {
      const raw = body?.finalScore;
      finalScore =
        typeof raw === "number" ? raw : parseFloat(String(raw ?? "NaN"));
      if (!Number.isFinite(finalScore) || finalScore < 0) {
        return bad("نمره‌ی نهایی معتبر نیست.");
      }
      if (finalScore > attempt.totalPoints + 0.001) {
        return bad(
          `نمره‌ی نهایی نمی‌تواند بیش از نمره‌ی کل آزمون (${attempt.totalPoints}) باشد.`
        );
      }
      scoreManual = true;
    } else if (
      typeof body?.score === "number" ||
      (typeof body?.score === "string" && body.score.trim() !== "")
    ) {
      // قالب قدیمی: { attemptId, score } — نمره‌ی نهایی دستی
      finalScore = float(body.score, -1);
      if (finalScore < 0) return bad("نمره‌ی نهایی معتبر نیست.");
      if (finalScore > attempt.totalPoints + 0.001) {
        return bad(
          `نمره‌ی نهایی نمی‌تواند بیش از نمره‌ی کل آزمون (${attempt.totalPoints}) باشد.`
        );
      }
      scoreManual = true;
    } else {
      // خودکار — از جمع نمره‌ی سوالات
      finalScore = gradesSum;
      scoreManual = false;
    }

    const updated = await db.examAttempt
      .update({
        where: { id: attempt.id },
        data: {
          grades: JSON.stringify(effective),
          score: round2(finalScore),
          scoreManual,
        },
      })
      .catch(() => null);
    if (!updated)
      return bad("ثبت نمره ممکن نشد؛ لطفاً دوباره تلاش کنید.", 500);

    return NextResponse.json(updated);
  } catch (error) {
    console.error("ثبت نمره‌ی آزمون استاد — PATCH:", error);
    return NextResponse.json(
      { error: "خطا در ثبت نمره. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
