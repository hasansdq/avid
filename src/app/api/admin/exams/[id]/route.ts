import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parseExamInput } from "@/lib/exam-io";
import { ExamCourseLinkError, syncExamCourseLinks } from "@/lib/exam-course-links";
import {
  countLiveAttempts,
  liveAttemptsLockedMessage,
  onlyPublicationChanged,
} from "@/lib/exam-attempt";

/** پیوند چنددوره‌ای در پاسخ‌های آزمون (عنوان دوره + گروه زمانی) */
const COURSE_LINKS_INCLUDE = {
  course: { select: { title: true } },
  group: { select: { title: true, schedule: true } },
} as const;

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/exams/[id] — آزمون با سوالات کامل (برای ادیتور سوالات)
 * PATCH /api/admin/exams/[id] — ویرایش مشخصات آزمون
 * DELETE /api/admin/exams/[id] — حذف آزمون (با سوالات و شرکت‌ها — آبشار)
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const exam = await db.exam.findUnique({
      where: { id },
      include: {
        course: { select: { title: true } },
        class: { select: { title: true } },
        courseLinks: { include: COURSE_LINKS_INCLUDE },
        questions: { orderBy: { order: "asc" } },
        _count: { select: { attempts: true } },
      },
    });
    if (!exam) return bad("آزمونی با این شناسه یافت نشد.", 404);
    // شمار پاسخ‌برگه‌های زنده — برای نشان قفل ویرایش در ادیتور سوالات
    return NextResponse.json({
      ...exam,
      _liveAttempts: await countLiveAttempts(exam.id),
    });
  } catch (error) {
    console.error("exam GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت آزمون." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const data = parseExamInput(body);
    if (typeof data === "string") return bad(data);

    // ————— قفل ویرایش حین برگزاری —————
    // تا وقتی کاربری در حال پاسخ‌دهی است، تنظیمات و سوالات تغییر نمی‌کند
    // (تصحیح و اسنپ‌شات‌ها سالم می‌مانند)؛ تنها تغییر مجاز، وضعیت انتشار است
    // تا مدیر بتواند ورود کاربران تازه را قطع کند.
    const live = await countLiveAttempts(id);
    if (live > 0) {
      const current = await db.exam
        .findUnique({ where: { id }, include: { courseLinks: true } })
        .catch(() => null);
      if (!current) return bad("آزمونی با این شناسه یافت نشد.", 404);
      if (!onlyPublicationChanged(current, data))
        return bad(liveAttemptsLockedMessage(live), 423);
      const publishedOnly = await db.exam
        .update({ where: { id }, data: { published: data.published } })
        .catch(() => null);
      if (!publishedOnly) return bad("آزمونی با این شناسه یافت نشد.", 404);
      const withPub = await db.exam.findUnique({
        where: { id },
        include: {
          course: { select: { title: true } },
          class: { select: { title: true } },
          courseLinks: { include: COURSE_LINKS_INCLUDE },
          _count: { select: { questions: true, attempts: true } },
        },
      });
      return NextResponse.json(withPub ?? publishedOnly);
    }

    if (data.courseId) {
      const course = await db.course
        .findUnique({ where: { id: data.courseId }, select: { id: true } })
        .catch(() => null);
      if (!course) return bad("دوره‌ی انتخاب‌شده یافت نشد.");
    }

    // آزمون کلاس — کلاس باید واقعی باشد
    if (data.classId) {
      const classRoom = await db.classRoom
        .findUnique({ where: { id: data.classId }, select: { id: true } })
        .catch(() => null);
      if (!classRoom) return bad("کلاس انتخاب‌شده یافت نشد.");
    }

    const exam = await db.$transaction(async (tx) => {
      const record = await tx.exam.update({
        where: { id },
        data: {
          title: data.title,
          description: data.description,
          accessType: data.accessType,
          courseId: data.accessType === "course" && data.courses.length === 0 ? data.courseId : null,
          classId: data.accessType === "class" ? data.classId : null,
          password: data.password,
          durationMinutes: data.durationMinutes,
          maxAttempts: data.maxAttempts,
          allowBack: data.allowBack,
          shuffleQuestions: data.shuffleQuestions,
          shuffleOptions: data.shuffleOptions,
          showReviewResult: data.showReviewResult,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          minSecondsPerQuestion: data.minSecondsPerQuestion,
          allowReviewRestart: data.allowReviewRestart,
          mandatory: data.mandatory,
          published: data.published,
        },
      });
      const linkError = await syncExamCourseLinks(tx, record.id,
        data.accessType === "course" ? data.courses : []);
      if (linkError) throw new ExamCourseLinkError(linkError);
      return record;
    });

    const withLinks = await db.exam.findUnique({
      where: { id: exam.id },
      include: {
        course: { select: { title: true } },
        class: { select: { title: true } },
        courseLinks: { include: COURSE_LINKS_INCLUDE },
        _count: { select: { questions: true, attempts: true } },
      },
    });
    return NextResponse.json(withLinks ?? exam);
  } catch (error) {
    if (error instanceof ExamCourseLinkError) return bad(error.message);
    console.error("exam PATCH error:", error);
    return NextResponse.json(
      { error: "خطا در ویرایش آزمون. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    // حذف حین برگزاری ممنوع — پاسخ‌برگه‌های فعالِ کاربران نابود می‌شود
    const live = await countLiveAttempts(id);
    if (live > 0) return bad(liveAttemptsLockedMessage(live), 423);
    const exam = await db.$transaction(async tx => {
      await tx.$executeRaw`UPDATE "Exam" SET "id" = "id" WHERE "id" = ${id}`;
      if (await tx.examAttempt.count({ where: { examId: id } })) return "has-attempts" as const;
      return tx.exam.delete({ where: { id } }).catch(() => null);
    });
    if (exam === "has-attempts") return bad("این آزمون پاسخ‌برگه دارد؛ برای حفظ سوابق، انتشار آن را غیرفعال کنید.", 409);
    if (!exam) return bad("آزمونی با این شناسه یافت نشد.", 404);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("exam DELETE error:", error);
    return NextResponse.json(
      { error: "خطا در حذف آزمون. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
