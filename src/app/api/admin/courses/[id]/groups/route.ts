import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { buildScheduleText, parseDaysOfWeek } from "@/lib/group-schedule";
import { groupFields, groupSelect, GroupError, nextGroupOrder, refreshCapacity } from "@/lib/course-write";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
  try {
    const { id } = await params;
    const data = groupFields(await req.json().catch(() => null));
    if (data.archived) return bad("گروه تازه نمی‌تواند بایگانی باشد.");
    const group = await db.$transaction(async tx => {
      const { title, sortOrder } = await nextGroupOrder(tx, id);
      const created = await tx.courseGroup.create({
        data: { courseId: id, title, sortOrder, capacity: 10, ...data,
          schedule: buildScheduleText(data.startDate ?? null, parseDaysOfWeek(data.daysOfWeek ?? ""), data.time ?? "") },
        select: groupSelect,
      });
      await refreshCapacity(tx, id);
      return created;
    });
    return NextResponse.json({ ok: true, group });
  } catch (err) {
    if (err instanceof GroupError) return bad(err.message, err.status);
    console.error("course group POST error:", err);
    return bad("خطا در ساخت گروه زمان‌بندی.", 500);
  }
}
