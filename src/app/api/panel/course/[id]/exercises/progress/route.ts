import { NextRequest, NextResponse } from "next/server";
import { exerciseCourseAllowed } from "@/lib/exercise-access";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { str, bad } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * GET /api/panel/course/[id]/exercises/progress — وضعیت «انجام شده/انجام
 * نشده»ی تمرین‌های همین دوره برای خود کاربر (نیازمند ورود).
 */
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;

    const session = await getSessionUser(req);
    const user = session
      ? await db.user.findUnique({ where: { id: session.id } })
      : null;
    if (!user || user.status === "blocked") {
      return bad("برای ثبت وضعیت تمرین‌ها وارد حساب کاربری شوید.", 401);
    }
    if (!(await exerciseCourseAllowed(user.id, courseId, false))) return bad("دسترسی به تمرین‌های این دوره مجاز نیست.", 403);

    // فقط تمرین‌های قابل‌مشاهده‌ی این دوره (منتشرشده از دسته‌ی منتشرشده‌ی همین دوره)
    const rows = await db.exerciseProgress.findMany({
      where: {
        userId: user.id,
        exercise: {
          status: "published",
          category: {
            published: true,
            courseLinks: { some: { courseId } },
          },
        },
      },
      select: { exerciseId: true, done: true },
    });

    return NextResponse.json(
      { progress: rows.map((r) => ({ exerciseId: r.exerciseId, done: r.done })) },
      NO_STORE
    );
  } catch (error) {
    console.error("exercises progress GET error:", error);
    return NextResponse.json({ error: "خطا در خواندن وضعیت تمرین‌ها." }, { status: 500 });
  }
}

/**
 * PUT /api/panel/course/[id]/exercises/progress — ثبت وضعیت یک تمرین
 * بدنه: { exerciseId, done } — پیش‌فرض بدون رکورد = «انجام نشده».
 */
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;

    const session = await getSessionUser(req);
    const user = session
      ? await db.user.findUnique({ where: { id: session.id } })
      : null;
    if (!user || user.status === "blocked") {
      return bad("برای ثبت وضعیت تمرین‌ها وارد حساب کاربری شوید.", 401);
    }
    if (!(await exerciseCourseAllowed(user.id, courseId, false))) return bad("دسترسی به تمرین‌های این دوره مجاز نیست.", 403);

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const exerciseId = str(body.exerciseId).slice(0, 40);
    if (!exerciseId) return bad("شناسه‌ی تمرین ارسال نشده است.");
    if (typeof body.done !== "boolean") return bad("وضعیت تمرین نامعتبر است.");
    const done = body.done;

    // تمرین باید «منتشرشده» و از دسته‌ی منتشرشده‌ی همین دوره باشد —
    // همان قاعده‌ی نمایش؛ علامت‌گذاری روی محتوای نامرئی ممکن نیست.
    const exercise = await db.exercise.findFirst({
      where: {
        id: exerciseId,
        status: "published",
        category: {
          published: true,
          courseLinks: { some: { courseId } },
        },
      },
      select: { id: true },
    });
    if (!exercise) return bad("تمرین در این دوره پیدا نشد.", 404);

    const saved = await db.exerciseProgress.upsert({
      where: { userId_exerciseId: { userId: user.id, exerciseId } },
      update: { done },
      create: { userId: user.id, exerciseId, done },
      select: { done: true, updatedAt: true },
    });

    return NextResponse.json({ ok: true, done: saved.done }, NO_STORE);
  } catch (error) {
    console.error("exercises progress PUT error:", error);
    return NextResponse.json({ error: "خطا در ذخیره‌ی وضعیت تمرین." }, { status: 500 });
  }
}
