/**
 * تست زمان‌اجرای تغییرات گواهینامه — شماره گواهینامه + کاربر اختیاری + ویرایش:
 *  ۱) صدور گواهینامه بدون کاربر و بدون دوره → 201، userId=null
 *  ۲) صدور گواهینامه بدون کاربر با دوره (هر دوره‌ای) → 201 (بدون بررسی ثبت‌نام)
 *  ۳) کاربردار با دوره‌ی ثبت‌نام‌نشده → خطا (قاعده‌ی قبلی حفظ شده)
 *  ۴) شماره‌ی دستی تکراری → خطا با متن «شماره گواهینامه»
 *  ۵) ویرایش گواهینامه بدون کاربر (تغییر شماره/دوره/معدل/توضیح) → 200
 *  ۶) ویرایش گواهینامه‌ی موجودِ کاربردار → 200
 *  ۷) حذف گواهینامه‌های آزمایشی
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
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function main() {
  const admin = await db.adminUser.findFirst();
  if (!admin) throw new Error("no admin");
  const token = randomBytes(24).toString("hex");
  await db.adminSession.create({
    data: { token, adminId: admin.id, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  const cookie = `avid_admin=${token}`;
  const tag = Date.now().toString(36);
  const created: string[] = [];

  // ۱) بدون کاربر و بدون دوره
  const r1 = await api("/api/admin/certificates", {
    method: "POST",
    cookie,
    body: JSON.stringify({ fileUrl: "https://example.com/cert-1.pdf", note: "تست بدون کاربر" }),
  });
  check("۱) صدور بدون کاربر/دوره", r1.status === 201 && r1.json?.userId === null, r1);
  if (r1.json?.id) created.push(r1.json.id);

  // ۲) بدون کاربر، با دوره‌ی دلخواه (بدون ثبت‌نام)
  const course = await db.course.findFirst({ where: { published: true }, select: { id: true, title: true } });
  const r2 = await api("/api/admin/certificates", {
    method: "POST",
    cookie,
    body: JSON.stringify({ courseId: course?.id, fileUrl: "https://example.com/cert-2.pdf", code: `AVD-${tag}` }),
  });
  check("۲) بدون کاربر با دوره", r2.status === 201 && r2.json?.userId === null && r2.json?.courseTitle === course?.title, r2);
  if (r2.json?.id) created.push(r2.json.id);

  // ۳) کاربردار + دوره‌ای که کاربر در آن ثبت‌نام نکرده → خطا
  const user = await db.user.findFirst({ select: { id: true } });
  const r3 = await api("/api/admin/certificates", {
    method: "POST",
    cookie,
    body: JSON.stringify({ userId: user?.id, courseId: course?.id, fileUrl: "https://example.com/cert-3.pdf" }),
  });
  const enrolled = await db.enrollment.findFirst({
    where: { userId: user!.id, course: course!.title, learnerList: true, status: { not: "archived" } },
  });
  if (!enrolled) {
    check("۳) کاربردار + دوره‌ی ثبت‌نام‌نشده مسدود", r3.status >= 400, r3);
  } else {
    check("۳) کاربردار + دوره‌ی ثبت‌نام‌شده مجاز", r3.status === 201, r3);
    if (r3.json?.id) created.push(r3.json.id);
  }

  // ۴) شماره‌ی تکراری
  const r4 = await api("/api/admin/certificates", {
    method: "POST",
    cookie,
    body: JSON.stringify({ fileUrl: "https://example.com/cert-4.pdf", code: `AVD-${tag}` }),
  });
  check("۴) شماره‌ی تکراری مسدود", r4.status >= 400 && String(r4.json?.error ?? "").includes("شماره گواهینامه"), r4);

  // ۵) ویرایش گواهینامه‌ی بدون کاربر
  if (created[0]) {
    const r5 = await api(`/api/admin/certificates/${created[0]}`, {
      method: "PATCH",
      cookie,
      body: JSON.stringify({ code: `AVD-E${tag}`, grade: 91.5, note: "ویرایش شد", courseId: course?.id }),
    });
    check("۵) ویرایش بدون کاربر (شماره/معدل/توضیح/دوره)", r5.status === 200 && r5.json?.code === `AVD-E${tag}` && r5.json?.grade === 91.5 && r5.json?.courseTitle === course?.title, r5);
  }

  // ۶) ویرایش گواهینامه‌ی کاربردارِ موجود
  const existing = await db.certificate.findFirst({ where: { userId: { not: null } }, select: { id: true, code: true, grade: true, note: true, courseTitle: true } });
  if (existing) {
    const r6 = await api(`/api/admin/certificates/${existing.id}`, {
      method: "PATCH",
      cookie,
      body: JSON.stringify({ note: `تست ویرایش ${tag}`, grade: existing.grade ?? 88 }),
    });
    check("۶) ویرایش گواهینامه‌ی کاربردار", r6.status === 200, r6);
    // بازگردانی توضیح
    await api(`/api/admin/certificates/${existing.id}`, {
      method: "PATCH",
      cookie,
      body: JSON.stringify({ note: existing.note }),
    });
  } else {
    check("۶) ویرایش گواهینامه‌ی کاربردار", true, "no user cert to test");
  }

  // ۷) پاک‌سازی
  for (const id of created) {
    await api(`/api/admin/certificates/${id}`, { method: "DELETE", cookie });
  }
  const left = await db.certificate.count({ where: { code: { in: [`AVD-${tag}`, `AVD-E${tag}`] } } });
  check("۷) پاک‌سازی", left === 0, left);
  await db.adminSession.deleteMany({ where: { token } });
}

main()
  .catch((e) => {
    failures++;
    console.error("ERROR", e);
  })
  .finally(async () => {
    await db.$disconnect();
    console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
    process.exit(failures === 0 ? 0 : 1);
  });
