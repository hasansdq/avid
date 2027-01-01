import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { isSubmissionStatus } from "@/lib/assignments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{ id: string; submissionId: string }>;
};

/**
 * PUT /api/admin/courses/[id]/assignment-submissions/[submissionId]
 *
 * body: { status: "unseen" | "approved" | "rejected" }
 *
 * تغییر وضعیت ارسال تکلیف (مشاهده نشده / تایید شد / رد شد) — ارسال باید
 * متعلق به تکلیفی از همین دوره باشد.
 */
export async function PUT(
  req: NextRequest,
  { params }: Params
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id, submissionId } = await params;
    const submission = await db.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: { select: { courseId: true } } },
    });
    if (!submission || submission.assignment.courseId !== id) {
      return bad("ارسالی با این شناسه در این دوره یافت نشد.", 404);
    }

    const body = (await req.json().catch(() => null)) as {
      status?: unknown;
    } | null;
    if (!isSubmissionStatus(body?.status)) {
      return bad("وضعیت باید یکی از «unseen»، «approved» یا «rejected» باشد.");
    }

    const updated = await db.assignmentSubmission.update({
      where: { id: submissionId },
      data: { status: body.status, reviewedAt: new Date() },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("course submission status PUT error:", error);
    return bad("خطا در تغییر وضعیت ارسال. لطفاً دوباره تلاش کنید.", 500);
  }
}
