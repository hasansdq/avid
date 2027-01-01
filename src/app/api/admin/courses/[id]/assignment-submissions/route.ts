import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parseAssignmentFiles } from "@/lib/assignments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/courses/[id]/assignment-submissions — «ارسالی‌های اخیر» دوره
 *
 * همه‌ی ارسال‌های تکالیف این دوره، مرتب بر اساس تاریخ ارسال (نو‌ترین اول)؛
 * هر ردیف: مشخصات فراگیر، عنوان تکلیف، گروه هدف، فایل، یادداشت و وضعیت
 * (unseen | approved | rejected) — برای لیست «تکالیف ارسالی» دیالوگ تکالیف دوره.
 */
export async function GET(
  req: NextRequest,
  { params }: Params
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const course = await db.course.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!course) return bad("دوره‌ای با این شناسه یافت نشد.", 404);

    const submissions = await db.assignmentSubmission.findMany({
      where: { assignment: { courseId: id } },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            group: { select: { title: true } },
          },
        },
        user: {
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
      },
    });

    return NextResponse.json(
      {
        courseTitle: course.title,
        submissions: submissions.map((s) => ({
          id: s.id,
          assignmentId: s.assignmentId,
          assignmentTitle: s.assignment.title,
          groupTitle: s.assignment.group?.title ?? null,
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
    console.error("course submissions GET error:", error);
    return bad("خطا در دریافت ارسال‌های تکالیف.", 500);
  }
}
