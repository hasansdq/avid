import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/courses/[id]/learners — «لیست فراگیران» یک دوره
 * (صفحه‌ی اختصاصی هر دوره در ماژول «دوره‌ها» — آیکون فراگیران).
 *
 * پاسخ:
 *  · course  : { id, title, type, capacity, systemCapacity, cashTuition,
 *                installmentTuition, groups: [{ id, title, schedule,
 *                capacity, enrolledCount }] }
 *  · learners: فراگیران دوره — اعضای «لیست فراگیران» (پرداخت‌شده یا
 *              افزوده‌شده توسط مدیر) و غیر بایگانی؛ همراه اقساط هرکدام
 *  · pending : پیش‌ثبت‌نام‌های «در انتظار» — ثبت‌نام‌های فرم سایت که هنوز
 *              نه پرداخت شده‌اند و نه مدیر آنها را به فراگیران افزوده
 *              است؛ مدیر می‌تواند هرکدام را با یک کلیک فراگیر کند
 *
 * فراگیر = جا اشغال‌کرده‌ی ظرفیت + دوره‌ی پنل کاربر؛ pending هیچ‌کدام.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const course = await db.course.findUnique({
      where: { id },
      include: {
        groups: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
    });
    if (!course) return bad("دوره‌ای با این شناسه یافت نشد.", 404);

    // — همه‌ی ثبت‌نام‌های فعال این دوره (تطبیق عنوان) همراه اقساط —
    const rows = await db.enrollment.findMany({
      where: { course: course.title, status: { not: "archived" } },
      orderBy: { createdAt: "asc" },
      include: { installments: { orderBy: { index: "asc" } } },
    });

    // — تفکیک فراگیران از «در انتظار» —
    const learners = rows.filter((e) => e.learnerList);
    const pending = rows.filter((e) => !e.learnerList);

    // — شمار فراگیران هر گروه زمان‌بندی (از خود فراگیران) —
    const groupCounts = new Map<string, number>();
    for (const e of learners) {
      if (e.groupId) {
        groupCounts.set(e.groupId, (groupCounts.get(e.groupId) ?? 0) + 1);
      }
    }

    return NextResponse.json(
      {
        course: {
          id: course.id,
          title: course.title,
          type: course.type,
          capacity: course.capacity,
          systemCapacity: course.systemCapacity,
          cashTuition: course.cashTuition,
          installmentTuition: course.installmentTuition,
          groups: course.groups.map((g) => ({
            id: g.id,
            title: g.title,
            schedule: g.schedule,
            capacity: g.capacity,
            enrolledCount: groupCounts.get(g.id) ?? 0,
            // بایگانی‌شده — در این صفحه فقط برای نمایش/مدیریت فراگیرانش است؛
            // افزودن فراگیر جدید به گروه بایگانی‌شده ممکن نیست
            archived: g.archived,
          })),
        },
        learners,
        pending,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("course learners GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت لیست فراگیران دوره." },
      { status: 500 }
    );
  }
}
