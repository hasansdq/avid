import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { buildScheduleText, carryLegacyTime, parseDaysOfWeek } from "@/lib/group-schedule";
import { groupFields, groupSelect, GroupError, nextGroupOrder, refreshCapacity, checkGroupRemoval } from "@/lib/course-write";

type Params = { params: Promise<{ id: string; groupId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
  try {
    const { id, groupId } = await params;
    const data = groupFields(await req.json().catch(() => null));
    if (!Object.keys(data).length) return bad("مقداری برای ویرایش ارسال نشده است.");
    const group = await db.$transaction(async tx => {
      const prev = await tx.courseGroup.findFirst({ where: { id: groupId, courseId: id } });
      if (!prev) throw new GroupError("گروه پیدا نشد.", 404);
      if (prev.archived && data.archived === false) data.sortOrder = (await nextGroupOrder(tx, id)).sortOrder;
      if ("startDate" in data || "daysOfWeek" in data || "time" in data) {
        const start = data.startDate === undefined ? prev.startDate : data.startDate;
        const days = parseDaysOfWeek(data.daysOfWeek ?? prev.daysOfWeek);
        const legacy = !prev.startDate && !prev.daysOfWeek && !prev.time ? prev.schedule : "";
        const time = data.time ?? (prev.time || carryLegacyTime(legacy));
        data.schedule = buildScheduleText(start, days, time) || (data.time === undefined ? legacy : "");
      }
      const updated = await tx.courseGroup.update({ where: { id: groupId }, data, select: groupSelect });
      if ("capacity" in data || "archived" in data) await refreshCapacity(tx, id);
      return updated;
    });
    return NextResponse.json({ ok: true, group });
  } catch (err) {
    if (err instanceof GroupError) return bad(err.message, err.status);
    console.error("course group PATCH error:", err);
    return bad("خطا در ویرایش گروه زمان‌بندی.", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
  try {
    const { id, groupId } = await params;
    await db.$transaction(async tx => {
      const group = await tx.courseGroup.findFirst({ where: { id: groupId, courseId: id } });
      if (!group) throw new GroupError("گروه پیدا نشد.", 404);
      await checkGroupRemoval(tx, groupId);
      await tx.courseGroup.delete({ where: { id: groupId } });
      await refreshCapacity(tx, id);
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof GroupError) return bad(err.message, err.status);
    console.error("course group DELETE error:", err);
    return bad("خطا در حذف گروه زمان‌بندی.", 500);
  }
}
