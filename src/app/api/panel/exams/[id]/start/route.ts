import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import {
  parseJsonField,
  type PanelQuestion,
  type QuestionOptions,
} from "@/lib/exam";
import {
  optionPermutationForAttempt,
  orderQuestionsForAttempt,
} from "@/lib/exam-shuffle";

import { makeExamSnapshot, readExamSnapshot } from "@/lib/exam-snapshot";
import { answerFileSelect } from "@/lib/exam-attachments";
import { getExamUploadLimits } from "@/lib/exam-attachments-server";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/panel/exams/[id]/start — شروع آزمون (ساخت پاسخ‌برگه).
 *
 * body: { password? } — برای آزمون رمزدار.
 * کنترل دسترسی:
 *   • آزاد → همه‌ی کاربران وارد‌شده
 *   • دوره → فقط اعضای همان دوره (ثبت‌نام فعال)
 *   • رمزدار → رمز صحیح
 *   • کلاس → فقط اعضای همان کلاس
 * پاسخ: { attemptId, exam, questions } — سوالات بدون پاسخ صحیح.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json(
        { error: "برای شرکت در آزمون، وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    const user = await db.user.findUnique({ where: { id: session.id }, select: { status: true } });
    if (!user || user.status === "blocked") return NextResponse.json({ error: "دسترسی مجاز نیست." }, { status: 403 });
    const { id } = await params;
    const exam = await db.exam
      .findUnique({
        where: { id },
        include: { course: true, class: { select: { id: true, title: true } } },
      })
      .catch(() => null);
    if (!exam || !exam.published) {
      return NextResponse.json(
        { error: "آزمون یافت نشد یا منتشر نشده است." },
        { status: 404 }
      );
    }

    // آزمون زمان‌دار — تا رسیدن لحظه‌ی شروع، ساخت پاسخ‌برگه ممکن نیست
    if (exam.startsAt && exam.startsAt.getTime() > Date.now()) {
      return NextResponse.json(
        {
          error: "آزمون هنوز شروع نشده است؛ لطفاً تا پایان شمارش معکوس صبر کنید.",
          startsAt: new Date(exam.startsAt).toISOString(),
        },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      password?: unknown;
    } | null;
    const password =
      typeof body?.password === "string" ? body.password.trim() : "";

    // — کنترل دسترسی —
    if (exam.accessType === "course") {
      // عضویت = «فراگیر» دوره (عضو لیست فراگیران) — پیش‌ثبت‌نامِ
      // پرداخت‌نشده به آزمون‌های دوره‌ای دسترسی ندارد
      // پیوند چنددوره‌ای: فراگیرِ هر دوره/گروه زمانیِ پیوندشده اجازه‌ی ورود دارد
      const links = await db.examCourseLink.findMany({
        where: { examId: exam.id },
        include: { course: { select: { title: true } } },
      });
      const baseWhere = {
        userId: session.id,
        learnerList: true,
        status: { not: "archived" },
      };
      let membership: { id: string } | null = null;
      if (links.length > 0) {
        const courseTitles = Array.from(
          new Set(
            links.filter((l) => !l.groupId).map((l) => l.course.title)
          )
        );
        const groupIds = Array.from(
          new Set(links.filter((l) => l.groupId).map((l) => l.groupId as string))
        );
        membership = await db.enrollment.findFirst({
          where: {
            ...baseWhere,
            ...(groupIds.length > 0 && courseTitles.length > 0
              ? { OR: [{ groupId: { in: groupIds } }, { course: { in: courseTitles } }] }
              : groupIds.length > 0
                ? { groupId: { in: groupIds } }
                : { course: { in: courseTitles } }),
          },
          select: { id: true },
        });
      } else if (exam.course) {
        membership = await db.enrollment.findFirst({
          where: {
            ...baseWhere,
            course: exam.course?.title ?? "__none__",
          },
          select: { id: true },
        });
      }
      if (!membership) {
        return NextResponse.json(
          { error: "این آزمون فقط برای اعضای دوره‌ی مرتبط است." },
          { status: 403 }
        );
      }
    } else if (exam.accessType === "class") {
      // آزمون کلاس — فقط اعضای همان کلاس می‌توانند آزمون را باز کنند
      const membership = await db.classMembership.findFirst({
        where: { userId: session.id, classId: exam.classId ?? "__none__" },
        select: { id: true },
      });
      if (!membership) {
        return NextResponse.json(
          { error: "این آزمون فقط برای اعضای کلاس مرتبط است." },
          { status: 403 }
        );
      }
    } else if (exam.accessType === "password") {
      if (!password || password !== exam.password) {
        return NextResponse.json(
          { error: "رمز آزمون اشتباه است." },
          { status: 403 }
        );
      }
    }

    // Capture question content and settings atomically with the attempt, before any display.
    const started = await db.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE "Exam" SET "id" = "id" WHERE "id" = ${exam.id}`;
      const latest = await tx.exam.findUnique({ where: { id: exam.id } });
      if (!latest?.published || (latest.startsAt && latest.startsAt.getTime() > Date.now())) return null;
      const where = { userId: session.id, examId: exam.id };
      const finishedCount = await tx.examAttempt.count({ where: { ...where, finishedAt: { not: null } } });
      if (finishedCount >= latest.maxAttempts) return null;
      const active = await tx.examAttempt.findFirst({ where: { ...where, finishedAt: null }, orderBy: { startedAt: "desc" } });
      if (active) {
        const previous = readExamSnapshot(active.examSnapshot);
        if (previous) return { attempt: active, snapshot: previous };
      } else if (await tx.examAttempt.count({ where }) >= latest.maxAttempts) return null;
      const questions = await tx.examQuestion.findMany({ where: { examId: exam.id }, orderBy: [{ order: "asc" }, { id: "asc" }] });
      if (!questions.length) return { empty: true } as const;
      const snapshot = makeExamSnapshot(latest, questions, !!active);
      const attempt = active
        ? await tx.examAttempt.update({ where: { id: active.id }, data: { examSnapshot: JSON.stringify(snapshot) } })
        : await tx.examAttempt.create({ data: { ...where, examSnapshot: JSON.stringify(snapshot) } });
      return { attempt, snapshot };
    });
    if (!started) return NextResponse.json({ error: "آزمون در دسترس نیست یا تعداد دفعات مجاز شرکت به پایان رسیده است." }, { status: 409 });
    if ("empty" in started) return NextResponse.json({ error: "این آزمون هنوز سؤال ندارد." }, { status: 409 });
    const { attempt, snapshot } = started;
    const questions = snapshot.questions;
    const [answerFiles, uploadLimits] = await Promise.all([
      db.examAnswerFile.findMany({ where: { attemptId: attempt.id }, select: answerFileSelect, orderBy: { createdAt: "asc" } }),
      getExamUploadLimits(),
    ]);

    // ترتیب نمایش سوالات — تصادفی قطعی به ازای هر پاسخ‌برگه (در ادامه/تازه‌سازی ثابت)
    const displayQuestions = orderQuestionsForAttempt(
      questions,
      attempt.id,
      snapshot.shuffleQuestions === true
    );

    const panelQuestions: PanelQuestion[] = displayQuestions.map((q) => {
      const parsedOptions = parseJsonField<QuestionOptions>(q.options, {});
      // ترتیب تصادفی گزینه‌های چهارگزینه‌ای — نگاشت قطعی با بذر پاسخ‌برگه+سوال؛
      // پاسخ صحیح (اندیس اصلی) در دیتابیس دست‌نخورده می‌ماند و هنگام ثبت
      // با همان نگاشت معکوس می‌شود.
      if (q.type === "multiple_choice" && snapshot.shuffleOptions === true) {
        const original = (parsedOptions as { options?: unknown }).options;
        if (Array.isArray(original) && original.length > 1) {
          const perm = optionPermutationForAttempt(
            original.length,
            attempt.id,
            q.id,
            true
          );
          return {
            id: q.id,
            type: q.type as PanelQuestion["type"],
            text: q.text,
            image: q.image,
            video: q.video,
            points: q.points,
            order: q.order,
            options: {
              ...(parsedOptions as Record<string, unknown>),
              options: perm.map((originalIndex) => original[originalIndex]),
            } as QuestionOptions,
          };
        }
      }
      return {
        id: q.id,
        type: q.type as PanelQuestion["type"],
        text: q.text,
        image: q.image,
        video: q.video,
        points: q.points,
        order: q.order,
        options: parsedOptions,
      };
    });

    return NextResponse.json(
      {
        attemptId: attempt.id,
        startedAt: attempt.startedAt,
        serverNowMs: Date.now(),
        answerFiles,
        uploadLimits,
        exam: {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          durationMinutes: snapshot.durationMinutes,
          allowBack: snapshot.allowBack,
          courseTitle: exam.course?.title ?? null,
          classTitle: exam.class?.title ?? null,
        },
        questions: panelQuestions,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel exam start error:", error);
    return NextResponse.json(
      { error: "خطا در شروع آزمون. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
