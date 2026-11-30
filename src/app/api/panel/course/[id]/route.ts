import { NextRequest, NextResponse } from "next/server";
import type { Course, Prisma, User } from "@prisma/client";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { ownsCourse } from "@/lib/teacher";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/panel/course/[id] — صفحه‌ی مستقل و قابل‌اشتراک هر دوره:
 *
 * این مسیر برای همه (حتی مهمانِ خارج از حساب) باز است و «اطلاعات عمومی
 * دوره» را برمی‌گرداند؛ بخش‌های شخصی فقط برای بیننده‌ی شناسایی‌شده:
 *
 *  • viewer — وضعیت بیننده (ورود/نقش/مالکیت دوره)
 *  • enrollment — ثبت‌نامِ خودِ کاربر در همین دوره همراه اقساط و حضور و
 *    غیاب (همان غنی‌سازی /api/panel/me) — فقط وقتی در دوره ثبت‌نام کرده
 *    باشد
 *  • teacher — فقط برای استادِ مالکِ دوره: خلاصه‌ی مالی (پرداخت‌های نقدی
 *    و اقساط همان دوره یک‌جا)، قالب اقساط و لیست ثبت‌نام‌شدگان با
 *    جزئیات پرداخت هرکدام
 *
 * دوره‌ی منتشرنشده فقط برای استاد مالک یا دانشجوی همان دوره در دسترس است.
 */
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    // دوره با قالب اقساط و جلسات حضور و غیاب — برای همه‌ی نماها لازم است
    const course = await db.course.findUnique({
      where: { id },
      include: {
        installmentTemplate: { orderBy: { index: "asc" } },
        attendanceSessions: { orderBy: { index: "asc" } },
      },
    });
    if (!course) {
      return NextResponse.json(
        { error: "دوره پیدا نشد." },
        { status: 404 }
      );
    }

    // — بیننده: نشست فعلی؛ کاربر مسدود مثل مهمان رفتار می‌شود (بدون داده‌ی شخصی) —
    const session = await getSessionUser(req);
    let user: User | null = null;
    if (session) {
      const found = await db.user.findUnique({ where: { id: session.id } });
      if (found && found.status !== "blocked") user = found;
    }

    const viewer = {
      loggedIn: !!user,
      role: user ? (user.role as "student" | "teacher") : null,
      // استادِ مالک دوره؟ (teacherId تطبیق)
      isOwner:
        !!user && user.role === "teacher" && ownsCourse(course, user.id),
    };

    // ثبت‌نام‌های قدیمیِ بدون گروه فقط عنوان دوره را دارند. اگر عنوان
    // مشترک باشد، تنها گروه متصل به شناسه‌ی دوره انتساب قطعی می‌دهد.
    const sameTitleCourse = user
      ? await db.course.findFirst({
          where: { title: course.title, id: { not: course.id } },
          select: { id: true },
        })
      : null;
    const enrollmentScope: Prisma.EnrollmentWhereInput = {
      OR: [
        { group: { courseId: course.id } },
        ...(sameTitleCourse ? [] : [{ course: course.title, groupId: null }]),
      ],
    };

    // — ثبت‌نام خود کاربر در همین دوره (جدیدترین) با اقساط و حضور و غیاب —
    const mine = user
      ? await db.enrollment.findFirst({
          where: { ...enrollmentScope, userId: user.id, learnerList: true, status: { not: "archived" } },
          orderBy: { createdAt: "desc" },
          include: { installments: { orderBy: { index: "asc" } } },
        })
      : null;

    if (!course.published && !viewer.isOwner && !mine) {
      return NextResponse.json(
        { error: "دوره پیدا نشد." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    // حضور و غیاب: رکوردهای همین ثبت‌نام روی جلسات همین دوره
    const myRecords = mine
      ? await db.attendanceRecord.findMany({
          where: { enrollmentId: mine.id },
          include: { session: { select: { courseId: true, index: true } } },
        })
      : [];
    const presentBySession = new Map(
      myRecords.map((r) => [
        `${r.session.courseId}:${r.session.index}`,
        r.present,
      ])
    );

    const enrollment = mine
      ? {
          ...mine,
          // دوره‌ی متناظر توسط مدیر «پایان یافته» اعلام شده است
          courseFinished: course.finished,
          attendance: {
            // تعداد کل جلسات دوره از تعریف دوره
            courseSessions: course.sessions,
            sessions: course.attendanceSessions.map((s) => ({
              index: s.index,
              active: s.active,
              heldAt: s.heldAt,
              // null یعنی حضور/غیاب این جلسه هنوز ثبت نشده است
              present:
                presentBySession.get(`${course.id}:${s.index}`) ?? null,
            })),
          },
        }
      : null;

    // — استاد مالک: مالی همان دوره یک‌جا (نقدی + اقساط همه‌ی ثبت‌نام‌شدگان) —
    const teacher = viewer.isOwner
      ? await buildTeacherView(course, enrollmentScope)
      : null;

    return NextResponse.json(
      {
        course: {
          id: course.id,
          title: course.title,
          description: course.description,
          category: course.category,
          type: course.type,
          level: course.level,
          instructor: course.instructor,
          hours: course.hours,
          sessions: course.sessions,
          cashTuition: course.cashTuition,
          installmentTuition: course.installmentTuition,
          capacity: course.capacity,
          schedule: course.schedule,
          icon: course.icon,
          imageUrl: course.imageUrl,
          theme: course.theme,
          tag: course.tag,
          published: course.published,
          finished: course.finished,
          createdAt: course.createdAt,
          updatedAt: course.updatedAt,
        },
        viewer,
        enrollment,
        teacher,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("course page GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت اطلاعات دوره." },
      { status: 500 }
    );
  }
}

/**
 * نمای مالی استادِ مالک برای یک دوره — «برنامه‌ی اقساط یا پرداخت‌های نقدی
 * همان دوره یک‌جا»: جمع‌بندی نقدی/اقساطی، قالب اقساط دوره و هر
 * ثبت‌نام‌شده با پرداخت خودش.
 */
async function buildTeacherView(
  course: Course & { installmentTemplate: { index: number; dueDate: Date }[] },
  enrollmentScope: Prisma.EnrollmentWhereInput
) {
  const all = await db.enrollment.findMany({
    where: enrollmentScope,
    orderBy: { createdAt: "desc" },
    include: { installments: { orderBy: { index: "asc" } } },
  });

  // جمع‌بندی نقدی و اقساطی همین دوره
  let cashPaidCount = 0;
  let cashPaidAmount = 0;
  let cashPendingCount = 0;
  let cashPendingAmount = 0;
  let installmentPaidCount = 0;
  let installmentPaidAmount = 0;
  let installmentPendingCount = 0;
  let installmentPendingAmount = 0;
  const students = new Set<string>();

  for (const e of all) {
    if (e.userId) students.add(e.userId);
    if (e.paymentMethod === "cash") {
      if (e.paymentStatus === "paid") {
        cashPaidCount += 1;
        cashPaidAmount += e.paymentAmount ?? 0;
      } else {
        // در انتظار یا ناموفق — هنوز پرداخت‌نشده
        cashPendingCount += 1;
        cashPendingAmount += e.paymentAmount ?? 0;
      }
    }
    for (const inst of e.installments) {
      if (inst.status === "paid") {
        installmentPaidCount += 1;
        installmentPaidAmount += inst.amount;
      } else {
        installmentPendingCount += 1;
        installmentPendingAmount += inst.amount;
      }
    }
  }

  return {
    summary: {
      enrolleesCount: all.length,
      studentsCount: students.size,
      cashPaidCount,
      cashPaidAmount,
      cashPendingCount,
      cashPendingAmount,
      installmentPaidCount,
      installmentPaidAmount,
      installmentPendingCount,
      installmentPendingAmount,
    },
    // قالب/برنامه‌ی اقساط خود دوره (سررسید هر قسط)
    installmentPlan: course.installmentTemplate.map((t) => ({
      index: t.index,
      dueDate: t.dueDate,
    })),
    // هر ثبت‌نام‌شده با پرداخت خودش — نقدی یا اقساط
    enrollees: all.map((e) => ({
      id: e.id,
      firstName: e.firstName,
      lastName: e.lastName,
      phone: e.phone,
      status: e.status,
      groupTitle: e.groupTitle,
      paymentMethod: e.paymentMethod,
      paymentAmount: e.paymentAmount,
      paymentStatus: e.paymentStatus,
      paymentRefId: e.paymentRefId,
      paidAt: e.paidAt,
      discountCode: e.discountCode,
      discountAmount: e.discountAmount,
      grade: e.grade,
      createdAt: e.createdAt,
      installments: e.installments.map((i) => ({
        id: i.id,
        index: i.index,
        amount: i.amount,
        dueDate: i.dueDate,
        status: i.status,
        paidAt: i.paidAt,
      })),
    })),
  };
}
