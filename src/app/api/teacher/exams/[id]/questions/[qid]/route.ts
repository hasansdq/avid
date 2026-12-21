import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/teacher";
import { bad } from "@/lib/api-helpers";
import {
  countLiveAttempts,
  liveAttemptsLockedMessage,
} from "@/lib/exam-attempt";

type Params = { params: Promise<{ id: string; qid: string }> };

/**
 * DELETE /api/teacher/exams/[id]/questions/[qid] — حذف لحظه‌ای یک سوال ثبت‌شده
 * از آزمون خودِ استاد (دکمه‌ی حذف در ادیتور سوالات).
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("حساب استاد یافت نشد؛ دوباره وارد شوید.", 401);

  try {
    const { id, qid } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true, creatorId: true } })
      .catch(() => null);
    if (!exam || exam.creatorId !== teacher.id)
      return bad("آزمون موردنظر یافت نشد یا متعلق به شما نیست.", 404);

    const question = await db.examQuestion
      .findUnique({ where: { id: qid }, select: { id: true, examId: true } })
      .catch(() => null);
    if (!question || question.examId !== id)
      return bad("سوالی با این شناسه در این آزمون یافت نشد.", 404);

    // قفل حذف سوال حین برگزاری
    const live = await countLiveAttempts(id);
    if (live > 0) return bad(liveAttemptsLockedMessage(live), 423);

    await db.examQuestion.delete({ where: { id: qid } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("حذف سوال آزمون استاد:", error);
    return NextResponse.json(
      { error: "خطا در حذف سوال. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
