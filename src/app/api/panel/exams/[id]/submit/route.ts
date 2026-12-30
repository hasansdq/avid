import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import {
  gradeAttempt,
  parseJsonField,
  type GradingQuestion,
  type QuestionAnswer,
  type QuestionOptions,
  type QuestionType,
} from "@/lib/exam";
import {
  mapDisplayedAnswerToOriginal,
  optionPermutationForAttempt,
} from "@/lib/exam-shuffle";

import {
  sheetTiming,
  finalizeExpiredAttempt,
  effectiveAttemptMeta,
} from "@/lib/exam-attempt";
import { answerFileSelect } from "@/lib/exam-attachments";

import { readExamSnapshot } from "@/lib/exam-snapshot";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/panel/exams/[id]/submit — ثبت نهایی پاسخ‌ها و تصحیح خودکار.
 *
 * body: { attemptId, answers: { [questionId]: پاسخ } }
 * سوالات عینی خودکار تصحیح می‌شوند؛ تشریحی‌ها برای تصحیح مدیر ذخیره
 * می‌شوند و نمره‌ی نهایی (score) تا ثبت نمره توسط مدیر null می‌ماند.
 * پاسخ: نمره‌ها + برگه‌ی مرور (پاسخ کاربر و پاسخ صحیح هر سوال).
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json(
        { error: "برای ثبت پاسخ‌ها، وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    const user = await db.user.findUnique({ where: { id: session.id }, select: { status: true } });
    if (!user || user.status === "blocked") return NextResponse.json({ error: "دسترسی مجاز نیست." }, { status: 403 });
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as {
      attemptId?: unknown;
      answers?: unknown;
    } | null;

    const attemptId =
      typeof body?.attemptId === "string" ? body.attemptId : "";
    if (!attemptId) return NextResponse.json({ error: "شناسه‌ی پاسخ‌برگه لازم است." }, { status: 400 });
    if (!body?.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) {
      return NextResponse.json({ error: "پاسخ‌های ارسالی معتبر نیست." }, { status: 400 });
    }

    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true, published: true, maxAttempts: true, shuffleOptions: true, showReviewResult: true, durationMinutes: true, mandatory: true, endsAt: true } })
      .catch(() => null);
    if (!exam) {
      return NextResponse.json(
        { error: "آزمون یافت نشد." },
        { status: 404 }
      );
    }

    const attempt = await db.examAttempt.findUnique({
      where: { id: attemptId },
    });
    if (!attempt || attempt.examId !== exam.id || attempt.userId !== session.id) {
      return NextResponse.json(
        { error: "پاسخ‌برگه‌ی شما یافت نشد." },
        { status: 404 }
      );
    }
    if (attempt.finishedAt) {
      return NextResponse.json(
        { error: "این پاسخ‌برگه قبلاً ثبت شده است." },
        { status: 409 }
      );
    }

    // ————— مرز زمانی قطعی سرور (کنترل پایان زمان در ثبت پاسخ) —————
    // مدت از اسنپ‌شات لحظه‌ی شروع همین برگه محاسبه می‌شود؛ پس از پایان زمان
    // + مهلت شبکه/بیدارشدن دستگاه، ثبت رد می‌شود و برگه با پاسخ‌های ذخیره‌شده
    // (معمولاً خالی) خودکار بسته می‌شود — ثبتِ دیرهنگام دیگر ممکن نیست.
    const timing = sheetTiming(attempt, exam);
    const { deadlineMs } = timing;
    if (deadlineMs !== null && timing.expired(Date.now())) {
      await finalizeExpiredAttempt(attempt.id, deadlineMs);
      if (!await db.examAttempt.findFirst({ where: { id: attempt.id, finishedAt: { not: null } }, select: { id: true } })) {
        return NextResponse.json({ error: "زمان آزمون تمام شده است؛ ثبت پاسخ‌های ذخیره‌شده انجام نشد. دوباره تلاش کنید." }, { status: 503 });
      }
      return NextResponse.json(
        {
          error:
            "زمان این آزمون به پایان رسیده است؛ پاسخ‌های ارسالی پذیرفته نشد و پاسخ‌برگه بسته شد.",
        },
        { status: 403 }
      );
    }

    // اسنپ‌شات تنظیمات لحظه‌ی شروع — ترتیب تصادفی و فهرست سوالات همین برگه؛
    // تغییر سوییچ‌های تصادفی یا سوالات توسط مدیر حین آزمون، تصحیح این برگه
    // را خراب نمی‌کند (برگه‌های قدیمی بدون اسنپ‌شات به تنظیم فعلی برمی‌گردند)
    const attemptMeta = effectiveAttemptMeta(attempt);

    const allQuestions = await db.examQuestion.findMany({
      where: { examId: exam.id },
      orderBy: { order: "asc" },
    });
    // فقط سوالات موجود در لحظه‌ی شروع همین برگه — حذف/افزودن مدیر بی‌اثر
    const snapshotIds = Array.isArray(attemptMeta.questionIds)
      ? new Set(attemptMeta.questionIds)
      : null;
    const questions = readExamSnapshot(attempt.examSnapshot)?.questions ?? (snapshotIds
      ? allQuestions.filter((q) => snapshotIds.has(q.id))
      : allQuestions);

    // فقط پاسخ‌های متناظر با سوالات واقعی همین آزمون نگه داشته می‌شود
    const validIds = new Set(questions.map((q) => q.id));
    const rawAnswers = body.answers as Record<string, unknown>;
    const answers: Record<string, unknown> = {};
    for (const [qid, value] of Object.entries(rawAnswers)) {
      if (!validIds.has(qid)) continue;
      answers[qid] = value === undefined ? null : value;
    }

    // معکوس‌سازی ترتیب تصادفی گزینه‌ها — پاسخ چندگزینه‌ای کاربر به «اندیس اصلی»
    // برگردانده می‌شود تا تصحیح و ذخیره با گزینه‌های اصلی دیتابیس یکسان باشد.
    // سوییچِ مبنا از اسنپ‌شات لحظه‌ی شروع است — همان چیزی که کاربر دیده.
    if (attemptMeta.shuffleOptions === true) {
      for (const q of questions) {
        if (q.type !== "multiple_choice" || !(q.id in answers)) continue;
        const opts = parseJsonField<QuestionOptions>(q.options, {}) as {
          options?: unknown;
        };
        if (!Array.isArray(opts.options)) continue;
        const perm = optionPermutationForAttempt(
          opts.options.length,
          attemptId,
          q.id,
          true
        );
        answers[q.id] = mapDisplayedAnswerToOriginal(answers[q.id], perm);
      }
    }

    const gradingQuestions: GradingQuestion[] = questions.map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      points: q.points,
      options: parseJsonField<QuestionOptions>(q.options, {}),
      answer: parseJsonField<QuestionAnswer>(q.answer, {}),
    }));

    const finalized = await db.$transaction(async (tx) => {
      // Lock the exam before checking already completed attempts (including legacy abandoned sheets).
      await tx.$executeRaw`UPDATE "Exam" SET "id" = "id" WHERE "id" = ${exam.id}`;
      const current = await tx.exam.findUnique({ where: { id: exam.id }, select: { maxAttempts: true } });
      if (!current || await tx.examAttempt.count({ where: { examId: exam.id, userId: session.id, finishedAt: { not: null } } }) >= current.maxAttempts) return null;
      const nowMs = Date.now();
      if (timing.expired(nowMs)) return "expired" as const;
      const finishedAt = new Date(deadlineMs === null ? nowMs : Math.min(nowMs, deadlineMs));
      const locked = await tx.examAttempt.updateMany({ where: { id: attempt.id, userId: session.id, finishedAt: null }, data: { finishedAt } });
      if (!locked.count) return null;
      const files = await tx.examAnswerFile.findMany({ where: { attemptId: attempt.id }, select: answerFileSelect });
      const stored = await tx.examAttempt.findUniqueOrThrow({ where: { id: attempt.id }, select: { answers: true } });
      Object.assign(answers, { ...parseJsonField<Record<string, unknown>>(stored.answers, {}), ...answers });
      const grade = gradeAttempt(gradingQuestions, answers, new Set(files.map((f) => f.questionId)));
      const initialGrades: Record<string, number> = {};
      for (const g of grade.perQuestion) initialGrades[g.questionId] = g.earned;
      const updated = await tx.examAttempt.update({ where: { id: attempt.id }, data: {
        answers: JSON.stringify(answers), grades: JSON.stringify(initialGrades), autoScore: grade.autoScore,
        totalPoints: grade.totalPoints, hasEssay: grade.hasEssay, score: grade.hasEssay ? null : grade.autoScore, scoreManual: false,
      } });
      const count = await tx.examAttempt.count({ where: { userId: session.id, examId: exam.id, finishedAt: { not: null } } });
      return { grade, updated, files, showCorrectAnswers: count >= current.maxAttempts };
    });
    if (finalized === "expired") {
      if (deadlineMs !== null) await finalizeExpiredAttempt(attempt.id, deadlineMs);
      return NextResponse.json({ error: "زمان آزمون به پایان رسیده است؛ پاسخ‌های دیرهنگام پذیرفته نمی‌شوند." }, { status: 403 });
    }
    if (!finalized) return NextResponse.json({ error: "پاسخ‌برگه قبلاً ثبت شده یا سقف دفعات شرکت تکمیل شده است." }, { status: 409 });
    const { grade, updated, files, showCorrectAnswers } = finalized;

    // برگه‌ی مرور — پاسخ کاربر + پاسخ صحیح هر سوال.
    // رفع افشای نتیجه: وقتی نمایش نتیجه خاموش است، نشان درست/نادرست،
    // نمره‌ی هر سوال و پاسخ صحیح «از بک‌اند ارسال نمی‌شوند» (فقط پرچم
    // pendingReview می‌ماند تا سوال تشریحی از عینیِ مخفی تفکیک شود).
    const showReview = readExamSnapshot(attempt.examSnapshot)?.showReviewResult ?? exam.showReviewResult;
    const gradeByQuestion = new Map(
      grade.perQuestion.map((g) => [g.questionId, g])
    );
    const review = questions.map((q) => {
      const g = gradeByQuestion.get(q.id);
      const pendingReview = (g?.correct ?? null) === null;
      return {
        id: q.id,
        type: q.type,
        text: q.text,
        image: q.image,
        video: q.video,
        points: q.points,
        options: parseJsonField<QuestionOptions>(q.options, {}),
        userAnswer: answers[q.id] ?? null,
        correct: showReview ? (g?.correct ?? null) : null,
        earned: showReview ? (g?.earned ?? 0) : 0,
        pendingReview,
        answerFiles: files.filter((f) => f.questionId === q.id),
        correctAnswer:
          showReview && showCorrectAnswers
            ? parseJsonField<QuestionAnswer>(q.answer, {})
            : null,
      };
    });

    return NextResponse.json(
      {
        score: updated.score,
        autoScore: grade.autoScore,
        autoMax: grade.autoMax,
        totalPoints: grade.totalPoints,
        hasEssay: grade.hasEssay,
        finishedAt: updated.finishedAt,
        showCorrectAnswers: showReview && showCorrectAnswers,
        showReviewResult: showReview,
        review,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel exam submit error:", error);
    return NextResponse.json(
      { error: "خطا در ثبت پاسخ‌ها. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
