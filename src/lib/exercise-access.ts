import { db } from "@/lib/db";
import { getUserContentAccess } from "@/lib/playlist-access";

export async function exerciseCourseAllowed(userId: string, courseId: string, allowTeacher = true): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, role: true } });
  if (!user || user.status === "blocked") return false;
  if (allowTeacher && user.role === "teacher" && await db.course.findFirst({ where: { id: courseId, teacherId: userId }, select: { id: true } })) return true;
  return (await getUserContentAccess(userId)).courseIds.has(courseId);
}

export async function exerciseFileAllowed(userId: string, url: string): Promise<boolean> {
  const rows = await db.exercise.findMany({
    where: { status: "published", category: { published: true }, OR: [{ filesJson: { contains: url } }, { description: { contains: url } }] },
    select: { filesJson: true, description: true, category: { select: { courseLinks: { select: { courseId: true } } } } },
  });
  const { parseExerciseFiles } = await import("@/lib/exercises");
  const { Parser } = await import("htmlparser2");
  const categories = await db.exerciseCategory.findMany({ where: { published: true, description: { contains: url } }, select: { description: true, courseLinks: { select: { courseId: true } } } });
  const hasRichReference = (html: string) => {
    let match = false;
    const parser = new Parser({ onopentag(tag, attrs) { if ((tag === "img" && attrs.src === url) || (tag === "a" && attrs.href === url)) match = true; } });
    parser.end(html);
    return match;
  };
  for (const category of categories) {
    if (!hasRichReference(category.description)) continue;
    for (const link of category.courseLinks) if (await exerciseCourseAllowed(userId, link.courseId)) return true;
  }
  for (const row of rows) {
    let match = parseExerciseFiles(row.filesJson).some(f => f.url === url);
    if (!match) match = hasRichReference(row.description);
    if (!match) continue;
    for (const link of row.category.courseLinks) if (await exerciseCourseAllowed(userId, link.courseId)) return true;
  }
  return false;
}
