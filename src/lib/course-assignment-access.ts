import { db } from "@/lib/db";
import { unlinkAssignmentFile } from "@/lib/assignments";

// یک دامنهٔ دسترسی مشترک برای فهرست، پیوست‌ها و ارسال پاسخ.
export async function learnerTargets(userId: string) {
  const rows = await db.enrollment.findMany({
    where: {
      learnerList: true, status: { not: "archived" },
      OR: [{ attendeeUserId: userId }, { userId, attendeeUserId: null }],
    },
    select: { course: true, groupId: true, group: { select: { courseId: true } } },
  });
  const courses = new Set<string>();
  const groups = new Set<string>();
  const titles = new Set<string>();
  for (const row of rows) {
    if (row.group && row.groupId) {
      courses.add(row.group.courseId);
      groups.add(row.groupId);
    } else if (!row.groupId && row.course.trim()) titles.add(row.course);
  }
  if (titles.size) {
    const matches = await db.course.findMany({
      where: { title: { in: [...titles] } }, select: { title: true, id: true },
    });
    const unique = new Map<string, string | null>();
    for (const c of matches) unique.set(c.title, unique.has(c.title) ? null : c.id);
    for (const id of unique.values()) if (id) courses.add(id);
  }
  return { courseIds: [...courses], groupIds: [...groups] };
}

// پیوست یک تکلیف چندگروهی ممکن است هنوز در گروه دیگری استفاده شود.
export async function releaseAssignmentFile(url: string) {
  if (!url.startsWith("/uploads/assignments/")) return;
  const where = { OR: [{ fileUrl: url }, { filesJson: { contains: JSON.stringify(url) } }] };
  try {
    if (await db.assignment.count({ where })) return;
    if (await db.assignmentSubmission.count({ where })) return;
    unlinkAssignmentFile(url);
  } catch {
    console.warn("Assignment file cleanup deferred.");
  }
}
