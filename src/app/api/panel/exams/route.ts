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
    // (پرداخت‌شده یا افزوده‌شده توسط مدیر) به آزمون‌های دوره‌ای می‌رسند
    const enrollments = await db.enrollment.findMany({
      where: {
        userId: session.id,
        learnerList: true,
        status: { not: "archived" },
      },
      select: { course: true },
    });
    const myCourseTitles = Array.from(
      new Set(enrollments.map((e) => e.course).filter((t) => t.length > 0))
    );

    const exams = await db.exam.findMany({
      where: {
        published: true,
        OR: [
          { accessType: "open" },
          { accessType: "password" },
          {
            accessType: "course",
            course: { title: { in: myCourseTitles } },
          },
          // آزمون کلاس — فقط اعضای همان کلاس
          {
            accessType: "class",
            class: { members: { some: { userId: session.id } } },
          },
        ],
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        title: true,
        description: true,
        accessType: true,
        durationMinutes: true,
        allowBack: true,
        maxAttempts: true,
        course: { select: { title: true } },
        class: { select: { title: true } },
        _count: { select: { questions: true } },
      },
    });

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

    return NextResponse.json(
      {
        exams: exams.map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          accessType: e.accessType,
          durationMinutes: e.durationMinutes,
          allowBack: e.allowBack,
          courseTitle: e.course?.title ?? null,
          classTitle: e.class?.title ?? null,
          questionCount: e._count.questions,
          maxAttempts: e.maxAttempts,
          attemptCount: attempts.filter((a) => a.examId === e.id).length,
          activeAttempt: attempts.filter((a) => a.examId === e.id && a.finishedAt !== null).length < e.maxAttempts && attempts.some((a) => a.examId === e.id && a.finishedAt === null),
          canStart: attempts.filter((a) => a.examId === e.id && a.finishedAt !== null).length < e.maxAttempts && (attempts.some((a) => a.examId === e.id && a.finishedAt === null) || attempts.filter((a) => a.examId === e.id).length < e.maxAttempts),
          myAttempts: attempts.filter((a) => a.examId === e.id && a.finishedAt !== null && a.totalPoints > 0),
        })),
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
