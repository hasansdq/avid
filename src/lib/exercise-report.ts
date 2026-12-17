import { db } from "@/lib/db";

export async function getExerciseReport(courseId: string) {
  const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true, title: true, teacherId: true } });
  if (!course) return null;
  const [enrollments, exercises] = await Promise.all([
    db.enrollment.findMany({ where: {
      learnerList: true, status: { not: "archived" },
      OR: [{ group: { courseId } }, { groupId: null, course: course.title }],
    }, select: { userId: true, attendeeUserId: true } }),
    db.exercise.findMany({ where: { status: "published", category: { published: true, courseLinks: { some: { courseId } } } }, select: { id: true, title: true } }),
  ]);
  const userIds = [...new Set(enrollments.flatMap(e => [e.userId, e.attendeeUserId]).filter((id): id is string => !!id))];
  const users = await db.user.findMany({ where: { id: { in: userIds }, status: { not: "blocked" } }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] });
  const counts = exercises.length && userIds.length ? await db.exerciseProgress.groupBy({ by: ["userId"], where: { userId: { in: userIds }, exerciseId: { in: exercises.map(e => e.id) }, done: true }, _count: { _all: true } }) : [];
  const doneByUser = new Map(counts.map(c => [c.userId, c._count._all]));
  return { courseId: course.id, courseTitle: course.title, total: exercises.length,
    students: users.map(u => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim(), done: doneByUser.get(u.id) ?? 0, total: exercises.length })),
    unlinkedEnrollments: enrollments.filter(e => !e.userId && !e.attendeeUserId).length,
  };
}
