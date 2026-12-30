import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import {
  parseJsonField,
  type PanelQuestion,
  type QuestionOptions,
} from "@/lib/exam";
import {
  mapOriginalAnswerToDisplayed,
  optionPermutationForAttempt,
  orderQuestionsForAttempt,
} from "@/lib/exam-shuffle";

import {
  sheetTiming,
  buildAttemptMeta,
  finalizeExpiredAttempt,
  effectiveAttemptMeta,
} from "@/lib/exam-attempt";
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
    if (!exam) {
      return NextResponse.json(
        { error: "آزمون یافت نشد یا منتشر نشده است." },
        { status: 404 }
      );
    }

    // ————— ادامه‌ی پاسخ‌برگه‌ی فعال —————
    // برگه‌ی فعال تا مهلت خودش قابل ادامه است؛ حتی اگر انتشار آزمون قطع شده،
    // بازه‌ی ورود بسته یا عضویت دوره/کلاس برداشته شده باشد — کاربر برگه را
    // به‌طور قانونی باز کرده و باید فرصت تمام کردنش را داشته باشد.
    // سوالات و تنظیمات از اسنپ‌شات خودِ برگه خوانده می‌شود (برگه‌های قدیمی
    // بدون اسنپ‌شات به تنظیم فعلی آزمون برمی‌گردند).
    const activeSheet = await db.examAttempt.findFirst({
      where: { userId: session.id, examId: exam.id, finishedAt: null },
      orderBy: { startedAt: "desc" },
      select: { id: true, startedAt: true, meta: true, answers: true, examSnapshot: true },
    });

    // برای نوبت جدید: آزمون باید منتشر باشد و لحظه‌ی شروع رسیده باشد
    if (!activeSheet) {
      if (!exam.published) {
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
    }

    const body = activeSheet
      ? null
      : ((await req.json().catch(() => null)) as {
          password?: unknown;
        } | null);
    const password =
      typeof body?.password === "string" ? body.password.trim() : "";

    // — کنترل دسترسی — فقط برای «نوبت جدید»؛ برگه‌ی فعال از این پس رد نمی‌شود —
    if (!activeSheet && exam.accessType === "course") {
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
      } else {
        if (!exam.course) return NextResponse.json({ error: "دسترسی مجاز نیست." }, { status: 403 });
        membership = await db.enrollment.findFirst({
          where: {
            ...baseWhere,
            course: exam.course.title,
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
    } else if (!activeSheet && exam.accessType === "class") {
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
    } else if (!activeSheet && exam.accessType === "password") {
      if (!password || password !== exam.password) {
        return NextResponse.json(
          { error: "رمز آزمون اشتباه است." },
          { status: 403 }
        );
      }
    }

    const questions = await db.examQuestion.findMany({ where: { examId: exam.id }, orderBy: { order: "asc" } });

    let attempt: typeof activeSheet | null = activeSheet;
    if (!attempt) {
      // Serialize creation on SQLite before counting; parallel starts cannot exceed the cap.
      attempt = await db.$transaction(async (tx) => {
        await tx.$executeRaw`UPDATE "Exam" SET "id" = "id" WHERE "id" = ${exam.id}`;
        const latest = await tx.exam.findUnique({ where: { id: exam.id },  });
        if (!latest) return null;
        const where = { userId: session.id, examId: exam.id };
        // رقابت هم‌زمان: نوبتی همین لحظه ساخته شد → همان ادامه داده می‌شود
        const active = await tx.examAttempt.findFirst({ where: { ...where, finishedAt: null }, orderBy: { startedAt: "desc" }, select: { id: true, startedAt: true, meta: true, answers: true, examSnapshot: true } });
        if (active) return active; // resume; never reset the timer or create a new attempt
        // نوبت جدید فقط با آزمونِ هنوز منتشرشده ساخته می‌شود
        if (!latest.published) return null;
        const finishedCount = await tx.examAttempt.count({ where: { ...where, finishedAt: { not: null } } });
        if (finishedCount >= latest.maxAttempts) return null;
        // بازه‌ی ورود بسته شده و نوبت جدیدی در جریان نیست — داخل تراکنش هم
        // چک می‌شود تا شرایط مسابقه‌ای (race) دور نزند
        if (latest.startsAt && latest.startsAt.getTime() > Date.now()) throw new Error("ENTRY_WINDOW_CLOSED");
        if (latest.mandatory && !latest.endsAt) throw new Error("MISSING_MANDATORY_END");
        if (latest.endsAt && latest.endsAt.getTime() <= Date.now())
          throw new Error("ENTRY_WINDOW_CLOSED");
        const count = await tx.examAttempt.count({ where });
        if (count >= latest.maxAttempts) return null;
        // اسنپ‌شات تنظیمات لحظه‌ی شروع — ترتیب تصادفی، مدت و فهرست سوالات
        // ثابت می‌ماند تا تغییر تنظیمات توسط مدیر حین آزمون اثری نداشته باشد
        const currentQuestions = await tx.examQuestion.findMany({ where: { examId: exam.id }, orderBy: [{ order: "asc" }, { id: "asc" }] });
        if (!currentQuestions.length) throw new Error("NO_QUESTIONS");
        return tx.examAttempt.create({
          data: {
            ...where,
            meta: buildAttemptMeta(latest, currentQuestions.map(q => q.id)),
            examSnapshot: JSON.stringify(makeExamSnapshot(latest, currentQuestions)),
          },
          select: { id: true, startedAt: true, meta: true, answers: true, examSnapshot: true },
        });
      });
    }
    if (attempt === null)
      return NextResponse.json({ error: "تعداد دفعات مجاز شرکت در این آزمون به پایان رسیده است." }, { status: 409 });

    // ————— مرز زمانی قطعی سرور —————
    // برگه‌ی فعالِ منقضی (پایان زمان + مهلت گذشته) دیگر قابل ادامه نیست؛
    // خودکار بسته می‌شود تا کاربر برای نوبت بعد آزاد شود. تایمر مدت آزمون
    // فقط برای آزمون اختیاری از بازه‌ی ورود جدا است؛ در آزمون اجباری پایان بازه قطعی است.
    const attemptMeta = effectiveAttemptMeta(attempt);
    const snapshot = readExamSnapshot(attempt.examSnapshot);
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
            "زمان این آزمون به پایان رسیده است؛ پاسخ‌برگه‌ی شما بسته شد و پاسخ جدیدی پذیرفته نمی‌شود.",
        },
        { status: 403 }
      );
    }
    const [answerFiles, uploadLimits] = await Promise.all([
      db.examAnswerFile.findMany({ where: { attemptId: attempt.id }, select: answerFileSelect, orderBy: { createdAt: "asc" } }),
      getExamUploadLimits(),
    ]);

    // ترتیب نمایش سوالات — تصادفی قطعی به ازای هر پاسخ‌برگه (در ادامه/تازه‌سازی ثابت).
    // مبنای «فعال بودن» همیشه اسنپ‌شات لحظه‌ی شروع همان برگه است (برگه‌های
    // قدیمی بدون اسنپ‌شات به تنظیم فعلی آزمون برمی‌گردند) تا تغییر سوییچ
    // مدیر حین آزمون، ترتیبِ دیده‌شده‌ی کاربر را عوض نکند.
    const snapshotQuestions = Array.isArray(attemptMeta.questionIds)
      ? questions.filter((q) => attemptMeta.questionIds!.includes(q.id))
      : questions;
    const sheetQuestions = snapshot?.questions ?? (snapshotQuestions.length > 0 ? snapshotQuestions : questions);
    const displayQuestions = orderQuestionsForAttempt(
      sheetQuestions,
      attempt.id,
      attemptMeta.shuffleQuestions === true
    );

    const panelQuestions: PanelQuestion[] = displayQuestions.map((q) => {
      const parsedOptions = parseJsonField<QuestionOptions>(q.options, {});
      // ترتیب تصادفی گزینه‌های چهارگزینه‌ای — نگاشت قطعی با بذر پاسخ‌برگه+سوال؛
      // پاسخ صحیح (اندیس اصلی) در دیتابیس دست‌نخورده می‌ماند و هنگام ثبت
      // با همان نگاشت معکوس می‌شود. سوییچِ مبنا از اسنپ‌شات برگه خوانده می‌شود.
      if (q.type === "multiple_choice" && attemptMeta.shuffleOptions === true) {
        const original = (parsedOptions as { options?: unknown }).options;
        if (Array.isArray(original) && original.length > 1) {
          const perm = optionPermutationForAttempt(
            original.length,
            attempt.id,
            q.id,
            true
          );
          // تصویر گزینه‌ها با همان جایگشت گزینه‌ها جابه‌جا می‌شود
          const originalImages = (parsedOptions as { images?: unknown })
            .images;
          const hasImages =
            Array.isArray(originalImages) &&
            originalImages.some((s) => typeof s === "string" && s.trim());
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
              ...(hasImages
                ? {
                    images: perm.map(
                      (originalIndex) =>
                        (Array.isArray(originalImages)
                          ? typeof originalImages[originalIndex] === "string"
                            ? originalImages[originalIndex]
                            : ""
                          : "")
                    ),
                  }
                : {}),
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

    // ————— پاسخ‌های ذخیره‌شده (ذخیره‌ی خودکار حین آزمون) —————
    // برای «ادامه‌ی آزمون» پس از خروج/قطعی اینترنت؛ پاسخ چندگزینه‌ای ذخیره‌شده
    // در «فضای اصلی» است و این‌جا به «فضای نمایش» (گزینه‌های به‌هم‌ریخته‌ی
    // همین کاربر) برگردانده می‌شود تا مستقیماً در ورودی‌ها نشان داده شود.
    const storedAnswers = parseJsonField<Record<string, unknown>>(
      attempt.answers,
      {}
    );
    const questionById = new Map(sheetQuestions.map((q) => [q.id, q]));
    const savedAnswers: Record<string, unknown> = {};
    for (const [qid, value] of Object.entries(storedAnswers)) {
      if (value === null || value === undefined) continue;
      const q = questionById.get(qid);
      if (!q) continue;
      if (attemptMeta.shuffleOptions === true && q.type === "multiple_choice") {
        const original = (parseJsonField<QuestionOptions>(q.options, {}) as {
          options?: unknown;
        }).options;
        if (Array.isArray(original) && original.length > 1) {
          const perm = optionPermutationForAttempt(
            original.length,
            attempt.id,
            q.id,
            true
          );
          savedAnswers[qid] = mapOriginalAnswerToDisplayed(value, perm);
          continue;
        }
      }
      savedAnswers[qid] = value;
    }

    // سوال جاریِ لحظه‌ی خروج — ادامه‌ی آزمون از همان سوال (نه لزوماً اول)
    const resumeQuestionId =
      typeof attemptMeta.lastQuestionId === "string" &&
      displayQuestions.some((q) => q.id === attemptMeta.lastQuestionId)
        ? attemptMeta.lastQuestionId
        : null;

    return NextResponse.json(
      {
        attemptId: attempt.id,
        startedAt: attempt.startedAt,
        deadlineMs,
        mandatoryEndMs: timing.mandatoryEndMs,
        answerFiles,
        uploadLimits,
        // پاسخ‌های ذخیره‌شده‌ی خودکار — برای بازیابی هنگام ادامه
        savedAnswers,
        saveRevision: attemptMeta.saveRevision ?? 0,
        // سوال جاریِ لحظه‌ی آخرین ذخیره — null یعنی از سوال اول
        resumeQuestionId,
        // زمان قطعی سرور — مبنای ساعت مقاوم پلیر (مصون از ساعت کج دستگاه)
        serverNowMs: Date.now(),
        exam: {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          // مدت از اسنپ‌شات لحظه‌ی شروع — تغییر مدت توسط مدیر حین آزمون
          // تایمرِ همین برگه را جابه‌جا نمی‌کند
          durationMinutes:
            typeof attemptMeta.durationMinutes === "number"
              ? attemptMeta.durationMinutes
              : exam.durationMinutes,
          allowBack: snapshot?.allowBack ?? exam.allowBack,
          courseTitle: exam.course?.title ?? null,
          classTitle: exam.class?.title ?? null,
          // حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — ۰ = بدون محدودیت
          minSecondsPerQuestion: snapshot?.minSecondsPerQuestion ?? exam.minSecondsPerQuestion ?? 0,
          // امکان «مرور دوباره از سوال اول» (پیش‌فرض فعال)
          allowReviewRestart: snapshot?.allowReviewRestart ?? exam.allowReviewRestart,
        },
        questions: panelQuestions,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    // بازه‌ی ورود بسته شده — نوبت جدید ممکن نیست.
    if ((error as Error)?.message === "MISSING_MANDATORY_END") {
      return NextResponse.json({ error: "برای این آزمون اجباری هنوز زمان پایان تعیین نشده است." }, { status: 409 });
    }
    if ((error as Error)?.message === "ENTRY_WINDOW_CLOSED") {
      return NextResponse.json(
        {
          error:
            "بازه‌ی ورود به این آزمون به پایان رسیده است؛ دیگر نمی‌توانید نوبت جدیدی شروع کنید.",
        },
        { status: 403 }
      );
    }
    if ((error as Error)?.message === "NO_QUESTIONS") return NextResponse.json({ error: "این آزمون هنوز سؤال ندارد." }, { status: 409 });
    console.error("panel exam start error:", error);
    return NextResponse.json(
      { error: "خطا در شروع آزمون. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
