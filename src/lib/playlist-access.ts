import { db } from "@/lib/db";

/**
 * دسترسی محتوای ویدئوها بر پایه‌ی اختصاص لیست پخش به دوره/کلاس —
 * (سمت سرور؛ در /api/videos و صفحه‌ی اول استفاده می‌شود)
 *
 * قاعده: لیست پخشی که به حداقل یک دوره یا کلاس اختصاص یافته «محدود»
 * است و فقط فراگیران همان دوره‌ها/کلاس‌ها آن را می‌بینند؛ لیست بدون
 * اختصاص تابعِ فقط فیلد visibility (مهمان/کاربر/هر دو) است.
 */

export interface ContentAccess {
  courseIds: Set<string>;
  classIds: Set<string>;
}

/** کلاس‌ها و دوره‌های کاربر — فراگیرِ فهرستِ یادگیرندگان یا عضوِ کلاس */
export async function getUserContentAccess(
  userId: string
): Promise<ContentAccess> {
  const [enrollments, memberships] = await Promise.all([
    db.enrollment.findMany({
      where: {
        learnerList: true,
        status: { not: "archived" },
        OR: [{ userId }, { attendeeUserId: userId }],
      },
      select: {
        course: true,
        groupId: true,
        group: { select: { courseId: true } },
      },
    }),
    db.classMembership.findMany({
      where: { userId },
      select: { classId: true },
    }),
  ]);

  const courseIds = new Set<string>();
  const titlesWithoutGroup: string[] = [];
  for (const row of enrollments) {
    if (row.group?.courseId) courseIds.add(row.group.courseId);
    else if (row.course) titlesWithoutGroup.push(row.course);
  }
  if (titlesWithoutGroup.length > 0) {
    const courses = await db.course.findMany({
      where: { title: { in: titlesWithoutGroup } },
      select: { id: true },
    });
    for (const c of courses) courseIds.add(c.id);
  }

  return {
    courseIds,
    classIds: new Set(memberships.map((m) => m.classId)),
  };
}

export interface PlaylistLinkInfo {
  courseLinks: { courseId: string }[];
  classLinks: { classId: string }[];
}

/**
 * آیا کاربر به این لیست پخش دسترسی دارد؟
 * لیست بدون پیوند = آزاد (بازگرداندن true؛ visibility جداگانه اعمال می‌شود).
 */
export function playlistAccessible(
  playlist: PlaylistLinkInfo,
  access: ContentAccess | null
): boolean {
  const restricted =
    playlist.courseLinks.length > 0 || playlist.classLinks.length > 0;
  if (!restricted) return true;
  if (!access) return false;
  return (
    playlist.courseLinks.some((l) => access.courseIds.has(l.courseId)) ||
    playlist.classLinks.some((l) => access.classIds.has(l.classId))
  );
}

import type { Prisma } from "@prisma/client";

/** شرط prisma برای «لیست‌های بدون محدودیت دوره/کلاس» — صفحه‌ی اول */
export const UNRESTRICTED_PLAYLIST_WHERE: Prisma.PlaylistWhereInput = {
  AND: [{ courseLinks: { none: {} } }, { classLinks: { none: {} } }],
};
