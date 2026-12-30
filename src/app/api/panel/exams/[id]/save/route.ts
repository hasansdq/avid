import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { parseJsonField, type QuestionOptions } from "@/lib/exam";
import {
  mapDisplayedAnswerToOriginal,
  optionPermutationForAttempt,
} from "@/lib/exam-shuffle";

import {
  sheetTiming,
  finalizeExpiredAttempt,
  parseAttemptMeta,
  effectiveAttemptMeta,
} from "@/lib/exam-attempt";

import { readExamSnapshot } from "@/lib/exam-snapshot";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/panel/exams/[id]/save — ذخیره‌ی خودکار پاسخ‌ها حین آزمون.
 *
 * body: { attemptId, answers: { [questionId]: پاسخ }, currentQuestionId? }
 * پاسخ‌برگه‌ی «در جریان» (بدون پایان) به‌روز می‌شود تا با خروج کاربر،
 * بستن تب یا قطعی اینترنت، پاسخ‌های تا آن لحظه محفوظ بماند و
 * «ادامه‌ی آزمون» از همان‌جا (پاسخ‌ها + سوال جاری) ممکن شود.
 *
 * امنیت: مالکیت پاسخ‌برگه، باز نبودن آن و مرز زمانی سرور کنترل می‌شود؛
 * پاسخ‌های چندگزینه‌ای مانند ثبت نهایی به «اندیس اصلی» نگاشت می‌شوند تا
 * با گزینه‌های به‌هم‌ریخته ذخیره/تصحیح یکدست بماند. نتیجه‌ی آزمون
 * (نمره‌ها) دست‌نخورده می‌ماند و فقط هنگام ثبت نهایی محاسبه می‌شود.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json(
        { error: "برای ذخیره‌ی پاسخ‌ها، وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    const user = await db.user
      .findUnique({ where: { id: session.id }, select: { status: true } })
      .catch(() => null);
    if (!user || user.status === "blocked")
      return NextResponse.json({ error: "دسترسی مجاز نیست." }, { status: 403 });

    const { id } = await params;
    const body = (await req.json().catch(() => null)) as {
      attemptId?: unknown;
      answers?: unknown;
      currentQuestionId?: unknown;
      revision?: unknown;
    } | null;

    const attemptId =
      typeof body?.attemptId === "string" ? body.attemptId : "";
    if (!attemptId)
      return NextResponse.json({ error: "شناسه‌ی پاسخ‌برگه لازم است." }, { status: 400 });
    if (!body?.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) {
      return NextResponse.json({ error: "پاسخ‌های ارسالی معتبر نیست." }, { status: 400 });
    }

    const exam = await db.exam
      .findUnique({
        where: { id },
        select: { id: true, durationMinutes: true, mandatory: true, endsAt: true },
      })
      .catch(() => null);
    if (!exam) {
      return NextResponse.json({ error: "آزمون یافت نشد." }, { status: 404 });
    }

    const attempt = await db.examAttempt
      .findUnique({ where: { id: attemptId } })
      .catch(() => null);
    if (!attempt || attempt.examId !== exam.id || attempt.userId !== session.id) {
      return NextResponse.json(
        { error: "پاسخ‌برگه‌ی شما یافت نشد." },
        { status: 404 }
      );
    }
    if (attempt.finishedAt) {
      // برگه بسته شده — خطا نیست؛ بیدِ تأخیری (sendBeacon) ممکن است برسد
      return NextResponse.json(
        { error: "این پاسخ‌برگه ثبت نهایی شده است." },
        { status: 409 }
      );
    }

    // ————— مرز زمانی قطعی سرور —————
    // پس از پایان زمان + مهلت، ذخیره رد می‌شود و برگه با پاسخ‌های
    // ذخیره‌شده تا همان لحظه خودکار بسته می‌شود (ثبتِ دیرهنگام ممکن نیست)
    const timing = sheetTiming(attempt, exam);
    const { deadlineMs } = timing;
    if (deadlineMs !== null && timing.expired(Date.now())) {
      await finalizeExpiredAttempt(attempt.id, deadlineMs);
      if (!await db.examAttempt.findFirst({ where: { id: attempt.id, finishedAt: { not: null } }, select: { id: true } })) {
        return NextResponse.json({ error: "زمان آزمون تمام شده است؛ ثبت پاسخ‌های ذخیره‌شده انجام نشد. دوباره تلاش کنید." }, { status: 503 });
      }
      return NextResponse.json(
        { error: "زمان این آزمون به پایان رسیده است؛ پاسخ‌برگه بسته شد." },
        { status: 403 }
      );
    }

    // اسنپ‌شات لحظه‌ی شروع — حذف/افزودن سوال توسط مدیر حین آزمون بی‌اثر
    const meta = effectiveAttemptMeta(attempt);
    const allQuestions = await db.examQuestion.findMany({
      where: { examId: exam.id },
      orderBy: { order: "asc" },
    });
    const snapshotIds = Array.isArray(meta.questionIds)
      ? new Set(meta.questionIds)
      : null;
    const questions = readExamSnapshot(attempt.examSnapshot)?.questions ?? (snapshotIds
      ? allQuestions.filter((q) => snapshotIds.has(q.id))
      : allQuestions);

    // فقط پاسخ‌های متناظر با سوالات واقعی همین برگه (کلاینت نقشه‌ی کامل می‌فرستد)
    const validIds = new Set(questions.map((q) => q.id));
    const rawAnswers = body.answers as Record<string, unknown>;
    const answers: Record<string, unknown> = {};
    for (const [qid, value] of Object.entries(rawAnswers)) {
      if (!validIds.has(qid)) continue;
      answers[qid] = value === undefined ? null : value;
    }

    // معکوس‌سازی ترتیب تصادفی گزینه‌ها — ذخیره در «فضای اصلی» مانند ثبت نهایی
    if (meta.shuffleOptions === true) {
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

    // سوال جاری — برای ادامه‌ی دقیق پس از خروج؛ فقط اگر به همین برگه مربوط باشد
    const rawCurrentQid = body?.currentQuestionId;
    const currentQuestionId =
      typeof rawCurrentQid === "string" && validIds.has(rawCurrentQid)
        ? rawCurrentQid
        : null;

    const revision = typeof body.revision === "number" && Number.isSafeInteger(body.revision) && body.revision > 0 ? body.revision : null;
    const updated = await db.$transaction(async (tx) => {
      // قفل ردیف — ذخیره و ثبت نهایی هم‌زمان دور هم نزنند
      await tx.$executeRaw`UPDATE "ExamAttempt" SET "id" = "id" WHERE "id" = ${attemptId}`;
      const current = await tx.examAttempt.findUnique({
        where: { id: attemptId },
        select: { finishedAt: true, meta: true, answers: true },
      });
      if (!current || current.finishedAt !== null) return null;
      if (timing.expired(Date.now())) return "expired" as const;
      // اسنپ‌شات دست‌نخورده می‌ماند؛ فقط «سوال جاری» به آن افزوده/به‌روز می‌شود
      const existing = parseAttemptMeta(current.meta);
      if (revision !== null && revision <= (existing.saveRevision ?? 0)) return false;
      const nextMeta = JSON.stringify({ ...existing, ...(currentQuestionId ? { lastQuestionId: currentQuestionId } : {}), saveRevision: revision ?? (existing.saveRevision ?? 0) + 1 });
      await tx.examAttempt.update({
        where: { id: attemptId },
        data: {
          answers: JSON.stringify({ ...parseJsonField<Record<string, unknown>>(current.answers, {}), ...answers }),
          ...(nextMeta ? { meta: nextMeta } : {}),
        },
      });
      return true;
    });
    if (updated === "expired" && deadlineMs !== null) {
      await finalizeExpiredAttempt(attempt.id, deadlineMs);
      return NextResponse.json({ error: "زمان آزمون به پایان رسیده است." }, { status: 403 });
    }
    if (!updated) {
      return NextResponse.json(
        { error: "این پاسخ‌برگه ثبت نهایی شده است." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { ok: true, savedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel exam save error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی پاسخ‌ها." },
      { status: 500 }
    );
  }
}
