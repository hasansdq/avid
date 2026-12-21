import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import {
  countLiveAttempts,
  liveAttemptsLockedMessage,
} from "@/lib/exam-attempt";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/exams/[id]/questions/reorder — ذخیره‌ی ترتیب جدید سوالات
 * پس از کشیدن و رها کردن در ادیتور سوالات.
 *
 * body: { ids: string[] } — شناسه‌ی سوالات ثبت‌شده به ترتیب جدید؛
 * سوالات ثبت‌نشده (بدون شناسه) نادیده گرفته می‌شوند و هنگام ثبت، جایگاه
 * خود را می‌گیرند.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const exam = await db.exam
      .findUnique({ where: { id }, select: { id: true } })
      .catch(() => null);
    if (!exam) return bad("آزمونی با این شناسه یافت نشد.", 404);

    // قفل تغییر ترتیب سوالات حین برگزاری
    const live = await countLiveAttempts(id);
    if (live > 0) return bad(liveAttemptsLockedMessage(live), 423);

    const body = (await req.json().catch(() => null)) as {
      ids?: unknown;
    } | null;
    const ids = Array.isArray(body?.ids)
      ? (body?.ids as unknown[]).filter(
          (v): v is string => typeof v === "string" && v.length > 0
        )
      : null;
    if (!ids) return bad("فهرست ترتیب سوالات معتبر نیست.");

    await db.$transaction(async (tx) => {
      const existing = new Set(
        (
          await tx.examQuestion.findMany({
            where: { examId: id },
            select: { id: true },
          })
        ).map((q) => q.id)
      );
      let order = 0;
      for (const qid of ids) {
        if (!existing.has(qid)) continue;
        order += 1;
        await tx.examQuestion.update({
          where: { id: qid },
          data: { order },
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("exam questions reorder error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی ترتیب سوالات." },
      { status: 500 }
    );
  }
}
