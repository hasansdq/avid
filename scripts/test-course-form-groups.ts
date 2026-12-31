/**
 * تست اجرایی — گروه‌های زمان‌بندی از مسیر فرم دوره (POST/PUT دوره):
 *  ۱) ایجاد دوره‌ی حضوری با دو گروه دارای فیلدهای ساخت‌یافته (تاریخ شروع،
 *     روزهای کلاس، ساعت کلاس) → متن نمایشی schedule بازسازی شده و فیلدها ذخیره شده‌اند
 *  ۲) ویرایش فرم: بایگانی یک گروه (archived:true) و تغییر روزها/ساعت گروه دیگر
 *  ۳) خروج از بایگانی از فرم (archived حذف می‌شود) + پاک‌کردن تاریخ (startDate:"")
 *  ۴) اعتبارسنجی: کد خالی و ساعت نامعتبر → ۴۰۰ با پیام فارسی
 *  ۵) مسیر استاد (بدون فیلدهای ساخت‌یافته) فیلدهای ساخت‌یافته را دست نمی‌زند
 */
import { PrismaClient } from "@prisma/client";

// اجرای تست‌های تغییردهنده فقط در محیط ایزوله با دیتابیس یک‌بارمصرف
if (process.env.AVID_TEST_DB !== "1" || !/^file:(?:.*\/)?avid-test(?:-[a-z0-9-]+)?\.db$/i.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Use an isolated test server with an avid-test.db database and AVID_TEST_DB=1.");
}
const BASE = "http://127.0.0.1:3000";
const db = new PrismaClient();

const admin = await db.adminUser.findFirst();
if (!admin) { console.error("FAIL: admin user not found"); process.exit(1); }
const token = crypto.randomUUID() + crypto.randomUUID();
await db.adminSession.create({
  data: { adminId: admin.id, token, expiresAt: new Date(Date.now() + 3600_000) },
});
const cookie = `avid_admin=${token}`;

async function j(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { cookie, "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

let failures = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"} — ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) failures++;
}

const baseCourse = {
  title: "تست گروه‌های فرم",
  description: "دوره‌ی موقت برای تست گروه‌های زمان‌بندی فرم",
  category: "تست",
  type: "inperson",
  level: "مقدماتی",
  ageMin: 0,
  ageMax: 0,
  gender: "mixed",
  startDate: "",
  prerequisites: [],
  instructor: "تست",
  hours: 10,
  sessions: 5,
  students: 0,
  price: 100000,
  cashTuition: 100000,
  installmentTuition: 0,
  installmentCount: 3,
  installmentIntervalDays: 30,
  capacity: 0,
  systemCapacity: 0,
  schedule: "",
  icon: "Sparkles",
  imageUrl: "",
  theme: "teal",
  tag: null,
  sortOrder: 999,
  published: false,
  finished: false,
};

let courseId = "";

try {
  /* ————— ۱) ایجاد با فیلدهای ساخت‌یافته ————— */
  const created = await j("/api/admin/courses", {
    method: "POST",
    body: JSON.stringify({
      ...baseCourse,
      groups: [
        {
          title: "A-۱",
          startDate: "2026-03-21",
          daysOfWeek: "0,2",
          time: "16:00",
          capacity: 12,
          sortOrder: 0,
        },
        {
          title: "B-۲",
          capacity: 8,
          sortOrder: 1,
          schedule: "دوشنبه و چهارشنبه، ساعت ۱۷ تا ۱۹",
        },
      ],
    }),
  });
  check("create 201", created.status === 201, String(created.status));
  courseId = created.body?.id ?? "";
  check("capacity = sum of groups (20)", created.body?.capacity === 20, String(created.body?.capacity));

  let groups = await db.courseGroup.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } });
  check("two groups saved", groups.length === 2);
  const g1 = groups.find((g) => g.title === "A-۱");
  const g2 = groups.find((g) => g.title === "B-۲");
  const { startDateToInput } = await import("../src/lib/group-schedule");
  check("startDate saved", g1?.startDate ? startDateToInput(g1.startDate) === "2026-03-21" : false, String(g1?.startDate));
  check("daysOfWeek saved", g1?.daysOfWeek === "0,2", String(g1?.daysOfWeek));
  check("time saved", g1?.time === "16:00", String(g1?.time));
  check(
    "schedule rebuilt from structured fields",
    g1?.schedule === "شنبه و دوشنبه، ساعت ۱۶:۰۰ — شروع ۱۴۰۵/۰۱/۰۱",
    String(g1?.schedule)
  );
  check("legacy schedule kept without structured fields", g2?.schedule === "دوشنبه و چهارشنبه، ساعت ۱۷ تا ۱۹", String(g2?.schedule));

  /* ————— ۲) ویرایش فرم: بایگانی + تغییر ————— */
  const put = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({
      ...baseCourse,
      groups: [
        { id: g1!.id, title: "A-۱", startDate: "2026-03-21", daysOfWeek: "5,6", time: "18:30", capacity: 12, sortOrder: 0 },
        { id: g2!.id, title: "B-۲", capacity: 8, sortOrder: 1, archived: true, schedule: g2!.schedule },
      ],
    }),
  });
  check("put 200", put.status === 200, String(put.status));
  groups = await db.courseGroup.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } });
  check("group 2 archived via form", groups.find((g) => g.id === g2!.id)?.archived === true);
  check("group 1 days/time updated", groups.find((g) => g.id === g1!.id)?.daysOfWeek === "5,6" && groups.find((g) => g.id === g1!.id)?.time === "18:30");
  check("group 1 schedule rebuilt", groups.find((g) => g.id === g1!.id)?.schedule === "پنجشنبه و جمعه، ساعت ۱۸:۳۰ — شروع ۱۴۰۵/۰۱/۰۱", String(groups.find((g) => g.id === g1!.id)?.schedule));

  /* ————— ۳) خروج از بایگانی + پاک‌کردن تاریخ ————— */
  const put2 = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({
      ...baseCourse,
      groups: [
        { id: g1!.id, title: "A-۱", startDate: "", daysOfWeek: "5,6", time: "18:30", capacity: 12, sortOrder: 0 },
        { id: g2!.id, title: "B-۲", capacity: 8, sortOrder: 1, schedule: g2!.schedule },
      ],
    }),
  });
  check("put2 200", put2.status === 200, String(put2.status));
  groups = await db.courseGroup.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } });
  check("group 2 unarchived via form", groups.find((g) => g.id === g2!.id)?.archived === false);
  check("group 1 startDate cleared", groups.find((g) => g.id === g1!.id)?.startDate === null);
  check(
    "group 1 schedule without start",
    groups.find((g) => g.id === g1!.id)?.schedule === "پنجشنبه و جمعه، ساعت ۱۸:۳۰",
    String(groups.find((g) => g.id === g1!.id)?.schedule)
  );

  /* ————— ۴) اعتبارسنجی ————— */
  const bad1 = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({ ...baseCourse, groups: [{ id: g1!.id, title: "", daysOfWeek: "", time: "", startDate: "", capacity: 1, sortOrder: 0 }] }),
  });
  check("empty code → 400", bad1.status === 400 && /کد گروه/.test(bad1.body?.error ?? ""), JSON.stringify(bad1.body));
  const bad2 = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({ ...baseCourse, groups: [{ id: g1!.id, title: "A", daysOfWeek: "", time: "25:00", startDate: "", capacity: 1, sortOrder: 0 }] }),
  });
  check("invalid time → 400", bad2.status === 400 && /ساعت کلاس/.test(bad2.body?.error ?? ""), JSON.stringify(bad2.body));
  const bad3 = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({ ...baseCourse, groups: [{ id: g1!.id, title: "A", daysOfWeek: "", time: "", startDate: "2026-13-40", capacity: 1, sortOrder: 0 }] }),
  });
  check("invalid startDate → 400", bad3.status === 400 && /تاریخ شروع/.test(bad3.body?.error ?? ""), JSON.stringify(bad3.body));

  /* ————— ۵) کلیدهای ساخت‌یافته‌ی خالی → بازسازی با حمل ساعتِ متن قدیمی ————— */
  const put3 = await j(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    body: JSON.stringify({
      ...baseCourse,
      groups: [{ id: g2!.id, title: "B-۲", startDate: "", daysOfWeek: "1,3", time: "", capacity: 8, sortOrder: 0, schedule: g2!.schedule }],
    }),
  });
  check("put3 200", put3.status === 200, String(put3.status));
  groups = await db.courseGroup.findMany({ where: { courseId }, orderBy: { sortOrder: "asc" } });
  check(
    "structured keys with empty time carry legacy time",
    groups.find((g) => g.id === g2!.id)?.schedule === "یکشنبه و سه‌شنبه، ساعت ۱۷ تا ۱۹",
    String(groups.find((g) => g.id === g2!.id)?.schedule)
  );
} finally {
  if (courseId) {
    await db.courseGroup.deleteMany({ where: { courseId } });
    await db.course.delete({ where: { id: courseId } }).catch(() => null);
  }
  await db.adminSession.deleteMany({ where: { token } });
  await db.$disconnect();
}

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
