import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";

type Params = { params: Promise<{ id: string; qid: string }> };

/**
 * DELETE /api/admin/exams/[id]/questions/[qid] — حذف لحظه‌ای یک سوال ثبت‌شده
 * (دکمه‌ی حذف در ادیتور سوالات؛ بلافاصله در دیتابیس اعمال می‌شود تا با
 * بسته‌شدن ناخواسته‌ی پنجره چیزی از بین نرود یا باقی نماند).
 */
export async function DELETE(
  req: NextRequest,
  { params }: Params
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id, qid } = await params;
    const question = await db.examQuestion
      .findUnique({ where: { id: qid }, select: { id: true, examId: true } })
      .catch(() => null);
    if (!question || question.examId !== id)
      return bad("سوالی با این شناسه در این آزمون یافت نشد.", 404);

    await db.examQuestion.delete({ where: { id: qid } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("exam question DELETE error:", error);
    return NextResponse.json(
      { error: "خطا در حذف سوال. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
