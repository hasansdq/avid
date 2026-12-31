import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { parseCourse, bad } from "@/lib/api-helpers";
import { saveCourse } from "@/lib/course-write";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const data = parseCourse(body);
    if (typeof data === "string") return bad(data);

    const saved = await saveCourse(id, data);
    if (saved instanceof Response) return saved;
    const course = saved;
    return NextResponse.json(course);
  } catch (error) {
    console.error("course PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ویرایش دوره. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    // گروه‌های دوره با Cascade حذف می‌شوند؛ ثبت‌نام‌ها باقی می‌مانند
    // (پیوندشان SetNull می‌شود و عنوان دوره/گروه به‌صورت متن باقی می‌ماند)
    const course = await db.course
      .delete({ where: { id } })
      .catch(() => null);

    if (!course) return bad("دوره‌ای با این شناسه یافت نشد.", 404);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("course DELETE error:", error);
    return NextResponse.json(
      { error: "خطا در حذف دوره. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
