import { learnerTargets } from "@/lib/course-assignment-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { parseAssignmentFiles } from "@/lib/assignments";

/**
 * GET /api/panel/assignments — تکالیف کلاس‌های کاربر واردشده
 *
 * پاسخ: کلاس‌های عضو (جدیدترین عضویت اول) و تکالیف هر کلاس (جدیدترین اول)
 * همراه با «ارسالِ خودِ کاربر» برای نمایش وضعیت در پنل:
 *   • بدون ارسال → mySubmission = null
 *   • وضعیت ارسال: unseen (مشاهده نشده) | approved (تایید شد) | rejected (رد شد)
 *
 * پیوست تکلیف و فایل ارسال مسیر خصوصی‌اند (/uploads/assignments/…) که با
 * rewrite به روتی گره‌دار می‌رسند — کاربر از پنل مستقیم قابل مشاهده است.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
    }

    // — کاربر مسدود تکالیف نمی‌بیند (هماهنگ با گیت عضویت کلاس) —
    const fresh = await db.user.findUnique({
      where: { id: session.id },
      select: { status: true },
    });
    if (fresh?.status === "blocked") {
      return NextResponse.json(
        { error: "حساب شما توسط مدیر مسدود شده است." },
        { status: 403 }
      );
    }

    const memberships = await db.classMembership.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        classRoom: {
          select: { id: true, title: true, description: true },
        },
      },
    });

    const classIds = memberships.map((m) => m.classRoom.id);

    // تکالیف همه‌ی کلاس‌های عضو در یک کوئری + ارسال خود کاربر
    const assignments = classIds.length
      ? await db.assignment.findMany({
          where: { classId: { in: classIds } },
          orderBy: { createdAt: "desc" },
          include: {
            submissions: {
              where: { userId: session.id },
              select: {
                id: true,
                note: true,
                fileUrl: true,
                fileName: true,
                filesJson: true,
                status: true,
                reviewedAt: true,
                createdAt: true,
              },
            },
          },
        })
      : [];

    const byClass = new Map<string, typeof assignments>();
    for (const a of assignments) {
      if (!a.classId) continue;
      const list = byClass.get(a.classId) ?? [];
      list.push(a);
      byClass.set(a.classId, list);
    }

    // — تکالیف دوره‌ای: دوره‌هایی که کاربر «فراگیر» آن‌هاست (خودش یا شخص دیگر) —
    // پیوند ثبت‌نام به دوره: ثبت‌نامِ گروه‌دار از طریق group.courseId و ثبت‌نامِ
    // بدون گروه از طریق تطبیق عنوان (الگوی enrollmentScope بقیه‌ی APIهای پنل).
    // تکلیف کل دوره (groupId=null) یا تکلیف گروهِ ثبت‌نامِ او نمایش داده می‌شود.
    const { courseIds, groupIds } = await learnerTargets(session.id);
    const courseAssignments = courseIds.length
      ? await db.assignment.findMany({
          where: {
            classId: null, courseId: { in: courseIds },
            OR: [{ groupId: null }, { groupId: { in: groupIds } }],
          },
          orderBy: { createdAt: "desc" },
          include: {
            course: { select: { id: true, title: true } },
            group: { select: { id: true, title: true } },
            submissions: {
              where: { userId: session.id },
              select: {
                id: true,
                note: true,
                fileUrl: true,
                fileName: true,
                filesJson: true,
                status: true,
                reviewedAt: true,
                createdAt: true,
              },
            },
          },
        })
      : [];

    const byCourse = new Map<string, typeof courseAssignments>();
    for (const a of courseAssignments) {
      if (!a.courseId) continue;
      const list = byCourse.get(a.courseId) ?? [];
      list.push(a);
      byCourse.set(a.courseId, list);
    }

    return NextResponse.json(
      {
        classes: memberships.map((m) => ({
          id: m.classRoom.id,
          title: m.classRoom.title,
          description: m.classRoom.description,
          joinedAt: m.createdAt,
          assignments: (byClass.get(m.classRoom.id) ?? []).map((a) => ({
            id: a.id,
            title: a.title,
            description: a.description,
            dueDate: a.dueDate,
            fileUrl: a.fileUrl,
            fileName: a.fileName,
            files: parseAssignmentFiles(a),
            createdAt: a.createdAt,
            mySubmission: a.submissions[0]
              ? {
                  ...a.submissions[0],
                  files: parseAssignmentFiles(a.submissions[0]),
                }
              : null,
          })),
        })),
        // — تکالیف دوره‌ای — هر دوره با عنوان و تکالیف قابل مشاهده‌ی کاربر —
        courses: courseAssignments.length
          ? [...byCourse.entries()].map(([courseId, list]) => ({
              id: courseId,
              title: list[0].course?.title ?? "",
              assignments: list.map((a) => ({
                id: a.id,
                title: a.title,
                description: a.description,
                dueDate: a.dueDate,
                fileUrl: a.fileUrl,
                fileName: a.fileName,
                files: parseAssignmentFiles(a),
                groupTitle: a.group?.title ?? null,
                createdAt: a.createdAt,
                mySubmission: a.submissions[0]
                  ? {
                      ...a.submissions[0],
                      files: parseAssignmentFiles(a.submissions[0]),
                    }
                  : null,
              })),
            }))
          : [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel assignments GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت تکالیف." },
      { status: 500 }
    );
  }
}
