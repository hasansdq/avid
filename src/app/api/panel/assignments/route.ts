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
      const list = byClass.get(a.classId) ?? [];
      list.push(a);
      byClass.set(a.classId, list);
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
