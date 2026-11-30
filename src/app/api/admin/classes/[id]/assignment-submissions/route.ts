import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parseAssignmentFiles } from "@/lib/assignments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/classes/[id]/assignment-submissions — «ارسالی‌های اخیر» کلاس
 *
 * همه‌ی ارسال‌های تکالیف این کلاس، مرتب بر اساس تاریخ ارسال (نو‌ترین اول)؛
 * هر ردیف: مشخصات دانش‌آموز، عنوان تکلیف، فایل، یادداشت و وضعیت
 * (unseen | approved | rejected) — برای لیست «تکالیف ارسالی» دیالوگ کلاس.
 */
export async function GET(
  req: NextRequest,
  { params }: Params
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const classRoom = await db.classRoom.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!classRoom) return bad("کلاسی با این شناسه یافت نشد.", 404);

    const submissions = await db.assignmentSubmission.findMany({
      where: { assignment: { classId: id } },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        assignment: { select: { id: true, title: true } },
        user: {
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
      },
    });

    return NextResponse.json(
      {
        classTitle: classRoom.title,
        submissions: submissions.map((s) => ({
          id: s.id,
          assignmentId: s.assignmentId,
          assignmentTitle: s.assignment.title,
          user: s.user,
          note: s.note,
          fileUrl: s.fileUrl,
          fileName: s.fileName,
          files: parseAssignmentFiles(s),
          status: s.status,
          reviewedAt: s.reviewedAt,
          createdAt: s.createdAt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("class submissions GET error:", error);
    return bad("خطا در دریافت ارسال‌های تکالیف.", 500);
  }
}
