import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { parseJsonField } from "@/lib/exam";
import { finalizeExpiredAttempt, sheetTiming } from "@/lib/exam-attempt";
import { hasEffectiveAnswer } from "@/lib/exam-deadline";

/**
 * GET /api/panel/exams — آزمون‌های قابل مشاهده برای کاربر وارد‌شده:
 *   • آزمون‌های دوره‌هایی که کاربر در آنها ثبت‌نام کرده (فقط اعضای همان دوره)
 *   • آزمون‌های آزاد (همه)
 *   • آزمون‌های رمزدار (همه می‌بینند؛ برای شرکت باید رمز را وارد کنند)
 *   • آزمون‌های کلاس (فقط اعضای همان کلاس — بقیه اصلاً نمی‌بینند)
 * هر آزمون همراه تعداد سوال و سوابق شرکت خود کاربر است.
 *
 * ————— سوابق آزمون‌های گذشته —————
 * آزمون‌هایی که کاربر قبلاً در آنها شرکت کرده اما اکنون در فهرست دسترسی‌اش
 * نیستند (انتشار قطع شده، مهلت پایان یافته یا عضویت دوره/کلاس برداشته
 * شده) با پرچم historyOnly به فهرست اضافه می‌شوند تا سوابق، نمره و وضعیت
 * تصحیح کاربر هرگز گم نشود — فقط «شروع نوبت جدید» ممکن نیست. محتوای
 * آزمون (سوال/رمز) برای این موارد ارسال نمی‌شود؛ صرفاً عنوان و سوابق خود کاربر.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json(
        { error: "برای مشاهده‌ی آزمون‌ها، وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    // دوره‌هایی که کاربر «فراگیر» آنهاست — فقط اعضای لیست فراگیران
    // (پرداخت‌شده یا افزوده‌شده توسط مدیر) به آزمون‌های دوره‌ای می‌رسند؛
    // گروه زمانی ثبت‌نام نیز برای پیوندهای گروه‌محور نگه داشته می‌شود
    const enrollments = await db.enrollment.findMany({
      where: {
        userId: session.id,
        learnerList: true,
        status: { not: "archived" },
      },
      select: { course: true, groupId: true },
    });
    const myCourseTitles = new Set(
      enrollments.map((e) => e.course).filter((t) => t.length > 0)
    );
    const myGroupIds = new Set(
      enrollments.map((e) => e.groupId).filter((g): g is string => !!g)
    );

    // — آزمون‌های دوره‌ای — دو گروه:
    //  • پیوند چنددوره‌ای دارند (courseLinks) → فراگیرِ هر دوره/گروه زمانیِ
    //    پیوندشده آن را می‌بیند (گروه = فقط فراگیران همان گروه زمانی)
    //  • قدیمی (فقط courseId) → همان تطبیق عنوان دوره
    const courseExams = await db.exam.findMany({
      where: { published: true, accessType: "course" },
      include: {
        course: { select: { title: true } },
        courseLinks: {
          include: {
            course: { select: { title: true } },
            group: { select: { title: true, schedule: true } },
          },
        },
        _count: { select: { questions: true } },
      },
    });
    const allowedCourseExams = courseExams.filter((e) => {
      if (e.courseLinks.length > 0) {
        return e.courseLinks.some((l) =>
          l.groupId ? myGroupIds.has(l.groupId) : myCourseTitles.has(l.course.title)
        );
      }
      return e.course?.title ? myCourseTitles.has(e.course.title) : false;
    });

    // — آزمون‌های آزاد / رمزدار / کلاس —
    const otherExams = await db.exam.findMany({
      where: {
        published: true,
        OR: [
          { accessType: "open" },
          { accessType: "password" },
          {
            accessType: "class",
            class: { members: { some: { userId: session.id } } },
          },
        ],
      },
      include: {
        class: { select: { title: true } },
        _count: { select: { questions: true } },
      },
    });

    // ادغام + مرتب‌سازی مانند قبل (sortOrder سپس createdAt نزولی)
    const exams = [...allowedCourseExams, ...otherExams].sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.createdAt.getTime() - a.createdAt.getTime()
    );

    // ————— سوابق: آزمون‌های شرکت‌شده که در فهرست دسترسی نیستند —————
    // (انتشار قطع‌شده، مهلت پایان‌یافته یا عضویت دوره/کلاس برداشته‌شده)
    // این آزمون‌ها با historyOnly = true و بدون امکان شروع نوبت جدید
    // برمی‌گردند تا سوابق و نمرات کاربر هرگز از پنل حذف نشود.
    const attemptedRows = await db.examAttempt.findMany({
      where: { userId: session.id },
      select: { examId: true },
      distinct: ["examId"],
    });
    const knownIds = new Set(exams.map((e) => e.id));
    const missingHistoryIds = attemptedRows
      .map((a) => a.examId)
      .filter((id) => !knownIds.has(id));
    const historyExams = missingHistoryIds.length
      ? await db.exam
          .findMany({
            where: { id: { in: missingHistoryIds } },
            include: {
              course: { select: { title: true } },
              courseLinks: {
                include: {
                  course: { select: { title: true } },
                  group: { select: { title: true, schedule: true } },
                },
              },
              class: { select: { title: true } },
              _count: { select: { questions: true } },
            },
          })
      : [];

    // سوابق شرکت این کاربر در همین آزمون‌ها (برای نمایش نمره)
    // همه‌ی نوبت‌ها برای محدودیت شرکت؛ فقط پاسخ‌برگه‌های ثبت‌شده در بخش نمره نمایش داده می‌شوند.
    // زمان قطعی سرور — پیش از هر چیز: مبنای تایمر معکوس و قانون آزمون اجباری
    const serverNowMs = Date.now();

    const examById = new Map([...exams, ...historyExams].map((e) => [e.id, e] as const));
    const examIds = [...examById.keys()];
    // فقط برگه‌های باز را بخوان؛ محتوای فایل‌ها به فهرست ارسال نمی‌شود.
    if (examIds.length > 0) {
      const sheets = await db.examAttempt.findMany({
        where: { userId: session.id, examId: { in: examIds }, finishedAt: null },
        select: { id: true, examId: true, startedAt: true, meta: true, examSnapshot: true },
      });
      for (const sheet of sheets) {
        const exam = examById.get(sheet.examId);
        if (!exam) continue;
        const timing = sheetTiming(sheet, exam);
        if (timing.deadlineMs !== null && timing.expired(serverNowMs)) {
          await finalizeExpiredAttempt(sheet.id, timing.deadlineMs);
        }
      }
    }

    const attempts =
      examIds.length > 0
        ? await db.examAttempt.findMany({
            where: {
              userId: session.id,
              examId: { in: examIds },
            },
            orderBy: { finishedAt: "desc" },
            select: {
              id: true,
              examId: true,
              score: true,
              autoScore: true,
              totalPoints: true,
              hasEssay: true,
              finishedAt: true,
              answers: true,
              _count: { select: { answerFiles: true } },
            },
          })
        : [];

    const serializeExam = (
      e: (typeof exams)[number] & { courseLinks?: unknown[] },
      historyOnly: boolean
    ) => {
      // برچسب دوره — برای آزمون چنددوره‌ای، همه‌ی دوره/گروه‌های پیوندشده
      const courseLinks = (e as { courseLinks?: unknown[] }).courseLinks;
      let courseTitle: string | null =
        (e as { course?: { title: string } | null }).course?.title ?? null;
      if (Array.isArray(courseLinks) && courseLinks.length > 0) {
        courseTitle = courseLinks
          .map((l) => {
            const link = l as {
              course: { title: string };
              group?: { title: string } | null;
            };
            return link.group
              ? `${link.course.title} — ${link.group.title}`
              : link.course.title;
          })
          .join("، ");
      }
      // آزمون زمان‌دار — تا رسیدن لحظه‌ی شروع قابل شروع نیست (تایمر معکوس نمایش داده می‌شود)
      const notYetOpen =
        e.startsAt !== null && new Date(e.startsAt).getTime() > serverNowMs;
      // بازه‌ی ورود — پایان بازه رسیده و ورود «نوبت جدید» بسته است
      // (فقط برگه‌ای که هنوز منقضی نشده قابل ادامه است)
      const entryClosed =
        (e.mandatory && !e.endsAt) || (e.endsAt !== null && new Date(e.endsAt).getTime() <= serverNowMs);
      const examAttempts = attempts.filter((a) => a.examId === e.id);
      const finishedCount = examAttempts.filter(
        (a) => a.finishedAt !== null
      ).length;
      const hasActive = examAttempts.some((a) => a.finishedAt === null);
      // ————— آزمون اجباری —————
      // بازه بسته شده و کاربر آزمون را «نگذرانده» است: هیچ پاسخ‌برگه‌ی
      // ثبت‌شده‌ای با حداقل یک پاسخ ندارد → به‌جای نمره «مهلت پایان یافت»
      // نمایش داده می‌شود (پاسخ‌برگه‌های بازِ آزمون اجباری بالاتر بسته و
      // تصحیح شده‌اند؛ پس فقط برگه‌های ثبت‌شده معیارند).
      const mandatoryMissed =
        e.mandatory === true &&
        !!e.endsAt && entryClosed && !hasActive &&
        !examAttempts.some(
          (a) => a.finishedAt !== null && hasEffectiveAnswer(parseJsonField(a.answers, {}), a._count.answerFiles)
        );
      return {
        id: e.id,
        title: e.title,
        description: historyOnly ? "" : e.description,
        accessType: e.accessType,
        durationMinutes: e.durationMinutes,
        allowBack: e.allowBack,
        courseTitle,
        classTitle:
          (e as { class?: { title: string } | null }).class?.title ?? null,
        questionCount: e._count.questions,
        maxAttempts: e.maxAttempts,
        startsAt: e.startsAt ? new Date(e.startsAt).toISOString() : null,
        endsAt: e.endsAt ? new Date(e.endsAt).toISOString() : null,
        notYetOpen: !hasActive && notYetOpen,
        entryClosed,
        attemptCount: examAttempts.length,
        activeAttempt: hasActive,
        // آزمون اجباری — گذراندن آزمون در بازه‌ی مشخص‌شده الزامی است
        mandatory: e.mandatory === true,
        // true یعنی بازه بسته شده و کاربر بدون پاسخِ مؤثر مانده — به‌جای نمره
        // «مهلت پایان یافت» نمایش داده می‌شود
        mandatoryDeadlineMissed: mandatoryMissed,
        // آزمون «فقط سوابق»: شروع نوبت جدید ممکن نیست — صرفاً سوابق کاربر نمایش داده می‌شود
        historyOnly,
        published: e.published,
        // پاسخ‌برگه‌ی فعال همیشه قابل ادامه است (حتی با سقف دفعات تکمیل‌شده،
        // پایان بازه‌ی ورود یا قطع انتشار) — سرور هم در /start همین را اعمال
        // می‌کند؛ سقف و بازه فقط «نوبت جدید» را می‌بندند.
        canStart: hasActive || (
            !notYetOpen && !historyOnly &&
            !entryClosed &&
            finishedCount < e.maxAttempts &&
            examAttempts.length < e.maxAttempts
        ),
        myAttempts: examAttempts
          .filter((a) => a.finishedAt !== null)
          .map(({ answers: _answers, _count: _files, ...rest }) => rest),
      };
    };

    // ————— آزمون‌های قابل دسترس (پیش رو / در جریان / گذشته‌ی در دسترس) —————
    const accessible = exams.map((e) => serializeExam(e, false));
    // ————— سوابق: آزمون‌های شرکت‌شده‌ی خارج از دسترسی — مرتب بر اساس آخرین شرکت —————
    const history = historyExams.map((e) => serializeExam(e, true)).sort((a, b) => {
      const la = a.myAttempts[0]?.finishedAt ? new Date(a.myAttempts[0].finishedAt).getTime() : 0;
      const lb = b.myAttempts[0]?.finishedAt ? new Date(b.myAttempts[0].finishedAt).getTime() : 0;
      return lb - la;
    });

    return NextResponse.json(
      { serverNowMs, exams: [...accessible, ...history] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel exams GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت آزمون‌ها." },
      { status: 500 }
    );
  }
}
