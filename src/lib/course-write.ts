import { faDigits } from "@/lib/fa";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { bad, type CourseInput } from "@/lib/api-helpers";
import { buildScheduleText, carryLegacyTime, parseDaysOfWeek, readDaysOfWeek, parseStartDateInput, normalizeTime } from "@/lib/group-schedule";

export class GroupError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export const groupSelect = {
  id: true, title: true, schedule: true, capacity: true, sortOrder: true,
  archived: true, startDate: true, daysOfWeek: true, time: true,
} as const;

/** حذف فقط گروه آزاد؛ حذف رابطه‌ی گروه به‌صورت آبشاری پیوند آزمون را هم حذف می‌کند. */
export async function checkGroupRemoval(tx: Prisma.TransactionClient, groupId: string) {
  const linked = await tx.courseGroup.findUnique({
    where: { id: groupId },
    select: { _count: { select: { enrollments: true, examLinks: true, assignments: true } } },
  });
  if (!linked) throw new GroupError("گروه پیدا نشد.", 404);
  if (linked._count.enrollments || linked._count.examLinks || linked._count.assignments) {
    throw new GroupError("این گروه سابقهٔ ثبت‌نام، آزمون یا تکلیف دارد؛ به‌جای حذف، آن را بایگانی کنید.");
  }
}

/** ظرفیت گروه‌های فعال، بدون احتساب بایگانی؛ صفر به معنی نامحدود است. */
export async function refreshCapacity(tx: Prisma.TransactionClient, courseId: string) {
  const active = await tx.courseGroup.findMany({
    where: { courseId, archived: false }, select: { capacity: true },
  });
  const capacity = active.reduce((n, g) => n + g.capacity, 0);
  await tx.course.update({ where: { id: courseId }, data: { capacity } });
}

/** ویرایش دوره، گروه‌ها و قالب اقساط یک عملیات است؛ خطا کل تغییرات را برمی‌گرداند. */
export async function saveCourse(id: string, input: CourseInput, teacherId?: string) {
  const { groups, ...courseData } = input;
  try {
    return await db.$transaction(async (tx) => {
      const course = await tx.course.findFirst({
        where: { id, ...(teacherId ? { teacherId } : {}) }, include: { groups: true },
      });
      if (!course) throw new GroupError("دوره یافت نشد.", 404);
      const stored = new Map(course.groups.map((g) => [g.id, g]));
      const incoming = new Set(groups.map((g) => g.id).filter(Boolean));
      for (const g of groups) {
        if (g.id && !stored.has(g.id)) throw new GroupError("گروه به این دوره تعلق ندارد یا حذف شده است.");
      }
      for (const g of course.groups) {
        if (g.archived || incoming.has(g.id)) continue;
        await checkGroupRemoval(tx, g.id);
        await tx.courseGroup.delete({ where: { id: g.id } });
      }
      for (const g of groups) {
        const prev = g.id ? stored.get(g.id) : undefined;
        const archived = !!prev && (teacherId ? prev.archived : g.archived === true);
        const structured = g.startDate !== undefined || g.daysOfWeek !== undefined || g.time !== undefined;
        const startDate = g.startDate === undefined ? prev?.startDate ?? null : g.startDate;
        const daysOfWeek = g.daysOfWeek ?? prev?.daysOfWeek ?? "";
        const time = g.time ?? prev?.time ?? "";
        let schedule = g.schedule;
        if (structured) {
          const legacy = prev && !prev.time && !prev.daysOfWeek && !prev.startDate ? prev.schedule : "";
          const hours = time || carryLegacyTime(legacy);
          schedule = buildScheduleText(startDate, parseDaysOfWeek(daysOfWeek), hours)
            || (legacy && !startDate && !daysOfWeek && !time ? legacy : "");
        } else if (prev && (prev.startDate || prev.daysOfWeek || prev.time)) {
          // فرم قدیمی استاد متن نمایشی را می‌فرستد؛ تنظیمات ساخت‌یافته مرجع هستند.
          schedule = prev.schedule;
        }
        const data = { title: g.title, capacity: g.capacity, sortOrder: g.sortOrder,
          archived, schedule, startDate, daysOfWeek, time };
        if (prev) await tx.courseGroup.update({ where: { id: prev.id }, data });
        else await tx.courseGroup.create({ data: { ...data, courseId: id } });
      }
      const saved = await tx.course.update({ where: { id }, data: courseData });
      await tx.courseInstallment.deleteMany({ where: { courseId: id } });
      return saved;
    }, { timeout: 15000 });
  } catch (error) {
    if (error instanceof GroupError) return bad(error.message, error.status);
    throw error;
  }
}

export function groupFields(raw: unknown) {
  const fail = (msg: string): never => { throw new GroupError(msg, 400); };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("بدنه درخواست نامعتبر است.");
  const body = raw as Record<string, unknown>;
  const data: { title?: string; capacity?: number; archived?: boolean; startDate?: Date | null;
    daysOfWeek?: string; time?: string; sortOrder?: number; schedule?: string } = {};
  if ("title" in body) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 60) fail("عنوان گروه باید ۱ تا ۶۰ نویسه باشد.");
    data.title = title;
  }
  if ("capacity" in body) {
    const n = body.capacity;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 500) return fail("ظرفیت نامعتبر است.");
    data.capacity = n;
  }
  if ("archived" in body) {
    if (typeof body.archived !== "boolean") return fail("وضعیت گروه نامعتبر است.");
    data.archived = body.archived;
  }
  if ("startDate" in body) {
    data.startDate = parseStartDateInput(body.startDate);
    if (!data.startDate && body.startDate !== "" && body.startDate !== null) fail("تاریخ شروع معتبر نیست.");
  }
  if ("daysOfWeek" in body) {
    const days = readDaysOfWeek(body.daysOfWeek);
    if (days === null) return fail("روزهای هفته معتبر نیستند.");
    data.daysOfWeek = days;
  }
  if ("time" in body) {
    data.time = normalizeTime(body.time);
    if (!data.time && body.time !== "") fail("ساعت برگزاری معتبر نیست.");
  }
  return data;
}

export async function nextGroupOrder(tx: Prisma.TransactionClient, courseId: string) {
  const course = await tx.course.findUnique({ where: { id: courseId }, select: { type: true } });
  if (!course) throw new GroupError("دوره یافت نشد.", 404);
  if (course.type === "online") throw new GroupError("دورهٔ آنلاین گروه حضوری ندارد.");
  const active = await tx.courseGroup.findMany({
    where: { courseId, archived: false }, select: { sortOrder: true, title: true },
  });
  if (active.length >= 20) throw new GroupError("حداکثر ۲۰ گروه فعال مجاز است.");
  let n = active.length + 1;
  while (active.some(g => g.title === `گروه ${faDigits(n)}`)) n++;
  return { sortOrder: Math.max(-1, ...active.map(g => g.sortOrder)) + 1, title: `گروه ${faDigits(n)}` };
}
