/**
 * تست زمان‌اجرای «بایگانی گروه‌های زمان‌بندی» —
 *  ۱) ساخت دوره‌ی حضوری آزمایشی با ۲ گروه (POST /api/admin/courses)
 *  ۲) بایگانی گروه ۱ از طریق PUT دوره (archived:true) → GET لیست دوره‌ها
 *  ۳) ظرفیت عمومی (/api/enroll/availability) گروه بایگانی را نشان نمی‌دهد
 *  ۴) ثبت‌نام با groupId بایگانی → خطا (groupArchived)
 *  ۵) افزودن فراگیر توسط مدیر به گروه بایگانی → خطا
 *  ۶) GET attendance/learners → فیلدهای archived/groupId
 *  ۷) PATCH فعال‌سازی گروه → دوباره فعال و در availability
 *  ۸) بایگانی همه‌ی گروه‌ها → availability full:true و ثبت‌نام مسدود
 *  ۹) پاک‌سازی دوره‌ی آزمایشی
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "crypto";

const db = new PrismaClient();
// اجرای تست‌های تغییردهنده فقط در محیط ایزوله با دیتابیس یک‌بارمصرف
if (process.env.AVID_TEST_DB !== "1" || !/^file:(?:.*\/)?avid-test(?:-[a-z0-9-]+)?\.db$/i.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Use an isolated test server with an avid-test.db database and AVID_TEST_DB=1.");
}
const BASE = "http://127.0.0.1:3000";
let failures = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"} — ${name}${ok ? "" : ` :: ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

async function api(path: string, init: RequestInit & { cookie?: string } = {}) {
  const { cookie, ...rest } = init;
  const res = await fetch(BASE + path, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(rest.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function main() {
  const admin = await db.adminUser.findFirst();
  if (!admin) throw new Error("ادمینی در پایگاه‌داده نیست");
  const adminToken = randomBytes(24).toString("hex");
  await db.adminSession.create({
    data: { token: adminToken, adminId: admin.id, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  const adminCookie = `avid_admin=${adminToken}`;

  // کاربر آزمایشی برای ثبت‌نام
  const userPhone = "0999000" + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  const user = await db.user.create({
    data: { firstName: "تست", lastName: "بایگانی", phone: userPhone },
  });
  const userToken = randomBytes(24).toString("hex");
  await db.userSession.create({
    data: { token: userToken, userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  const userCookie = `avid_user=${userToken}`;

  const title = `دوره تست بایگانی ${Date.now()}`;
  const created = await api("/api/admin/courses", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      title,
      description: "دوره‌ی آزمایشی برای تست بایگانی گروه‌های زمان‌بندی",
      type: "inperson",
      level: "مقدماتی",
      category: "تست",
      hours: 10,
      sessions: 5,
      cashTuition: 0,
      installmentTuition: 0,
      capacity: 20,
      systemCapacity: 0,
      sortOrder: 999,
      status: "published",
      published: true,
      finished: false,
      groups: [
        { title: "گروه ۱", schedule: "شنبه ۱۰", capacity: 10 },
        { title: "گروه ۲", schedule: "یکشنبه ۱۲", capacity: 10 },
      ],
    }),
  });
  check("ایجاد دوره‌ی آزمایشی", created.status === 201, created);
  const courseId = (created.json as { id: string }).id;

  // ۲) بایگانی گروه ۱ از طریق PUT
  const list1 = await api("/api/admin/courses", { cookie: adminCookie });
  type CourseRow = { id: string; groups: Array<{ id: string; title: string; archived: boolean }> };
  const course1 = (list1.json as CourseRow[]).find((c) => c.id === courseId)!;
  const g1 = course1.groups.find((g) => g.title === "گروه ۱")!;
  const g2 = course1.groups.find((g) => g.title === "گروه ۲")!;
  const put = await api(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    cookie: adminCookie,
    body: JSON.stringify({
      ...course1,
      groups: [
        { ...g1, archived: true },
        { ...g2 },
      ],
    }),
  });
  check("PUT دوره با archived:true → 200", put.status === 200, put);
  const list2 = await api("/api/admin/courses", { cookie: adminCookie });
  const course2 = (list2.json as CourseRow[]).find((c) => c.id === courseId)!;
  check("گروه ۱ بایگانی و گروه ۲ فعال", course2.groups[0].archived === true && course2.groups[1].archived === false, course2.groups);

  // ۲b) ذخیره‌ی پنجره‌ی ویرایش بدون گروه بایگانی‌شده → گروه بایگانی‌شده حفظ می‌شود
  const putNoArchived = await api(`/api/admin/courses/${courseId}`, {
    method: "PUT",
    cookie: adminCookie,
    body: JSON.stringify({ ...course2, groups: [course2.groups[1]] }),
  });
  const list2b = await api("/api/admin/courses", { cookie: adminCookie });
  const course2b = (list2b.json as CourseRow[]).find((c) => c.id === courseId)!;
  check(
    "ویرایش بدون گروه بایگانی → گروه بایگانی حفظ و حذف نشد",
    putNoArchived.status === 200 && course2b.groups.length === 2 && course2b.groups.some((g) => g.archived),
    course2b.groups
  );

  // ۳) availability عمومی
  const avail = await api("/api/enroll/availability");
  const av = (avail.json as Record<string, { full: boolean; groups: Array<{ id: string }> }>)[title];
  check("availability فقط گروه ۲ را نشان می‌دهد", !!av && av.groups.length === 1 && av.groups[0].id === g2.id && !av.full, av);

  // ۴) ثبت‌نام با groupId بایگانی → خطا
  const enrollArchived = await api("/api/enroll", {
    method: "POST",
    cookie: userCookie,
    body: JSON.stringify({ course: title, name: "تست بایگانی", phone: userPhone, groupId: g1.id, bringsLaptop: true }),
  });
  check("ثبت‌نام در گروه بایگانی مسدود", enrollArchived.status >= 400 && (enrollArchived.json as { groupArchived?: boolean }).groupArchived === true, enrollArchived);

  // ۵) افزودن فراگیر توسط مدیر به گروه بایگانی → خطا
  const addLearner = await api("/api/admin/enrollments", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ userId: user.id, courseId, groupId: g1.id }),
  });
  check("افزودن فراگیر به گروه بایگانی مسدود", addLearner.status >= 400, addLearner);

  // ۶) attendance / learners
  const att = await api(`/api/admin/courses/${courseId}/attendance`, { cookie: adminCookie });
  const attGroups = (att.json as { course: { groups: Array<{ archived: boolean }> } }).course.groups;
  check("attendance: groups با archived", att.status === 200 && attGroups.length === 2 && attGroups.some((g) => g.archived), att);
  const learners = await api(`/api/admin/courses/${courseId}/learners`, { cookie: adminCookie });
  const lGroups = (learners.json as { course: { groups: Array<{ archived: boolean }> } }).course.groups;
  check("learners: groups با archived", learners.status === 200 && lGroups.some((g) => g.archived), learners);

  // ۷) PATCH فعال‌سازی
  const patch = await api(`/api/admin/courses/${courseId}/groups/${g1.id}`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ archived: false }),
  });
  check("PATCH فعال‌سازی → 200 و archived:false", patch.status === 200 && (patch.json as { group: { archived: boolean } }).group.archived === false, patch);
  const avail2 = await api("/api/enroll/availability");
  const av2 = (avail2.json as Record<string, { groups: Array<{ id: string }> }>)[title];
  check("availability دوباره هر دو گروه", av2.groups.length === 2, av2);

  // ۸) بایگانی همه‌ی گروه‌ها (گروه ۱ در مرحله‌ی قبل فعال شده بود — هر دو بایگانی می‌شوند)
  await api(`/api/admin/courses/${courseId}/groups/${g1.id}`, { method: "PATCH", cookie: adminCookie, body: JSON.stringify({ archived: true }) });
  await api(`/api/admin/courses/${courseId}/groups/${g2.id}`, { method: "PATCH", cookie: adminCookie, body: JSON.stringify({ archived: true }) });
  const avail3 = await api("/api/enroll/availability");
  const av3 = (avail3.json as Record<string, { full: boolean; groups: unknown[] }>)[title];
  check("همه‌ی گروه‌ها بایگانی → full:true", av3.full === true && av3.groups.length === 0, av3);
  const enrollAll = await api("/api/enroll", {
    method: "POST",
    cookie: userCookie,
    body: JSON.stringify({ course: title, name: "تست بایگانی", phone: userPhone, groupId: g2.id, bringsLaptop: true }),
  });
  check("ثبت‌نام در دوره‌ی کاملاً بایگانی مسدود", enrollAll.status >= 400, enrollAll);

  // ۹) پاک‌سازی — ویرایش دوره بدون گروه‌های بایگانی (آن‌ها باید حفظ شوند)
  const del = await api(`/api/admin/courses/${courseId}`, { method: "DELETE", cookie: adminCookie });
  check("حذف دوره‌ی آزمایشی", del.status === 200, del);
  await db.enrollment.deleteMany({ where: { phone: userPhone } });
  await db.userSession.deleteMany({ where: { token: userToken } });
  await db.adminSession.deleteMany({ where: { token: adminToken } });
  await db.user.delete({ where: { id: user.id } }).catch(() => {});
}

main()
  .catch((e) => {
    failures++;
    console.error("ERROR", e);
  })
  .finally(async () => {
    await db.$disconnect();
    console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
    process.exit(failures === 0 ? 0 : 1);
  });
