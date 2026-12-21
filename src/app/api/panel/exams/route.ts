import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";

/**
 * GET /api/panel/exams — آزمون‌های قابل مشاهده برای کاربر وارد‌شده:
 *   • آزمون‌های دوره‌هایی که کاربر در آنها ثبت‌نام کرده (فقط اعضای همان دوره)
 *   • آزمون‌های آزاد (همه)
 *   • آزمون‌های رمزدار (همه می‌بینند؛ برای شرکت باید رمز را وارد کنند)
 *   • آزمون‌های کلاس (فقط اعضای همان کلاس — بقیه اصلاً نمی‌بینند)
 * هر آزمون همراه تعداد سوال و سوابق شرکت خود کاربر است.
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

    // سوابق شرکت این کاربر در همین آزمون‌ها (برای نمایش نمره)
    // همه‌ی نوبت‌ها برای محدودیت شرکت؛ فقط پاسخ‌برگه‌های ثبت‌شده در بخش نمره نمایش داده می‌شوند.
    const examIds = exams.map((e) => e.id);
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
            },
          })
        : [];

    // زمان قطعی سرور — برای تایمر معکوس مقاوم در برابر اختلاف ساعت دستگاه
    const serverNowMs = Date.now();
    return NextResponse.json(
      {
        serverNowMs,
        exams: exams.map((e) => {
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
          // (پاسخ‌برگه‌ی فعال همیشه قابل ادامه است)
          const entryClosed =
            e.endsAt !== null && new Date(e.endsAt).getTime() <= serverNowMs;
          const examAttempts = attempts.filter((a) => a.examId === e.id);
          const finishedCount = examAttempts.filter(
            (a) => a.finishedAt !== null
          ).length;
          const hasActive = examAttempts.some((a) => a.finishedAt === null);
          return {
            id: e.id,
            title: e.title,
            description: e.description,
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
            notYetOpen,
            entryClosed,
            attemptCount: examAttempts.length,
            activeAttempt: hasActive,
            // بازه‌ی بسته: فقط ادامه‌ی پاسخ‌برگه‌ی فعال ممکن است — نه نوبت جدید
            canStart:
              !notYetOpen &&
              finishedCount < e.maxAttempts &&
              (hasActive || (!entryClosed && examAttempts.length < e.maxAttempts)),
            myAttempts: examAttempts.filter(
              (a) => a.finishedAt !== null
            ),
          };
        }),
      },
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
