import type { Prisma } from "@prisma/client";
import type { ExamCourseTarget } from "@/lib/exam-io";

/**
 * پیوند چنددوره‌ای آزمون — اعتبارسنجی و همگام‌سازی کامل (جایگزینی همه‌ی
 * پیوندهای قبلی). رشته‌ی برگشتی یعنی خطای فارسی؛ null یعنی موفق.
 *
 * هر پیوند = دوره + گروه زمانی اختیاری (null = تمام فراگیران دوره).
 * گروه زمانی باید متعلق به همان دوره باشد.
 */
export async function syncExamCourseLinks(
  tx: Prisma.TransactionClient,
  examId: string,
  courses: ExamCourseTarget[]
): Promise<string | null> {
  if (courses.length === 0) {
    await tx.examCourseLink.deleteMany({ where: { examId } });
    return null;
  }

  const courseIds = Array.from(new Set(courses.map((c) => c.courseId)));
  const validCourses = await tx.course.findMany({
    where: { id: { in: courseIds } },
    select: { id: true, groups: { select: { id: true } } },
  });
  const groupMap = new Map(
    validCourses.map((c) => [c.id, new Set(c.groups.map((g) => g.id))])
  );

  for (const c of courses) {
    if (!groupMap.has(c.courseId)) return "دوره‌ی انتخاب‌شده یافت نشد.";
    if (c.groupId && !groupMap.get(c.courseId)?.has(c.groupId))
      return "گروه زمانی انتخاب‌شده به این دوره تعلق ندارد.";
  }

  await tx.examCourseLink.deleteMany({ where: { examId } });
  await tx.examCourseLink.createMany({
      data: courses.map((c) => ({
        examId,
        courseId: c.courseId,
        groupId: c.groupId,
      })),
    });
  return null;
}

export class ExamCourseLinkError extends Error {}
