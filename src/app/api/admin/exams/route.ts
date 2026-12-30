import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parseExamInput } from "@/lib/exam-io";
import { ExamCourseLinkError, syncExamCourseLinks } from "@/lib/exam-course-links";
import { isAttemptExpired } from "@/lib/exam-attempt";

/** پیوند چنددوره‌ای در پاسخ‌های آزمون (عنوان دوره + گروه زمانی) */
const COURSE_LINKS_INCLUDE = {
  course: { select: { title: true } },
  group: { select: { title: true, schedule: true } },
} as const;

/**
 * GET /api/admin/exams — لیست آزمون‌ها (با عنوان دوره/کلاس و تعداد سوال/شرکت‌ها)
 * POST /api/admin/exams — ایجاد آزمون (به‌صورت خودکار یک‌بار در بانک آزمون‌ها ذخیره می‌شود)
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const exams = await db.exam.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      include: {
        course: { select: { title: true } },
        class: { select: { title: true } },
        courseLinks: { include: COURSE_LINKS_INCLUDE },
        _count: { select: { questions: true, attempts: true } },
      },
    });
    // شمار «در حال انجام آزمون» — فقط پاسخ‌برگه‌های زنده (بدون پایان و داخل
    // مهلت زمانی)؛ برگه‌ی منقضیِ رهاشده نه در حال پاسخ‌دهی است نه ویرایش را قفل می‌کند
    const nowMs = Date.now();
    const unfinished = await db.examAttempt.findMany({
      where: { finishedAt: null },
      select: { examId: true, startedAt: true, meta: true, examSnapshot: true, finishedAt: true },
    });
    const activeMap = new Map<string, number>();
    for (const a of unfinished) {
      const examRow = exams.find((e) => e.id === a.examId);
      if (!examRow) continue;
      if (!isAttemptExpired(a, examRow, nowMs)) {
        activeMap.set(a.examId, (activeMap.get(a.examId) ?? 0) + 1);
      }
    }
    return NextResponse.json(
      exams.map((e) => ({
        ...e,
        _activeAttempts: activeMap.get(e.id) ?? 0,
      }))
    );
  } catch (error) {
    console.error("exams GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت آزمون‌ها." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    const data = parseExamInput(body);
    if (typeof data === "string") return bad(data);

    // آزمون دوره — دوره باید واقعی باشد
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
      const record = await tx.exam.create({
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
    return NextResponse.json(withLinks ?? exam, { status: 201 });
  } catch (error) {
    if (error instanceof ExamCourseLinkError) return bad(error.message);
    console.error("exam POST error:", error);
    return NextResponse.json(
      { error: "خطا در ایجاد آزمون. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
