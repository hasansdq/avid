/**
 * تست اجرایی سه قابلیت جدید:
 *  ۱) صدور دسته‌جمعی گواهینامه (ردیف معتبر + ردیف نامعتبر + تکراری)
 *  ۲) استعلام کد ملی از روی Certificate.nationalId (بدون حساب کاربری)
 *  ۳) API گروه‌ها: ایجاد → ویرایش ساخت‌یافته (متن زمان‌بندی) → بایگانی →
 *     فعال‌سازی → حذف (با محافظ ثبت‌نام فعال)
 */
import { PrismaClient } from "@prisma/client";
import { isValidNationalId } from "../src/lib/national-id";

/** تولید کد ملی معتبر (الگوریتم رقم کنترل) با پیشوند دلخواه */
function makeNid(prefix: string): string {
  for (let i = 0; i < 100; i++) {
    const base = `${prefix}${String(i).padStart(prefix.length >= 8 ? 1 : 3, "0")}`.slice(0, 9);
    for (let c = 0; c < 10; c++) {
      const cand = base.slice(0, 9) + String(c);
      if (isValidNationalId(cand)) return cand;
    }
  }
  throw new Error("no valid nid");
}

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

/* ————— ۱) صدور دسته‌جمعی ————— */
const nid1 = makeNid("127456");
const nid2 = makeNid("127457");
const courses = await db.course.findMany({ take: 1, select: { id: true, title: true } });
const course = courses[0];

const bulk = await j("/api/admin/certificates/bulk", {
  method: "POST",
  body: JSON.stringify({
    rows: [
      { holderName: "تست یک", nationalId: nid1, courseId: course?.id, fileUrl: "" },
      { holderName: "تست دو", nationalId: "123" }, // نامعتبر
      { holderName: "تست سه", nationalId: nid2 },
      { holderName: "تست یک تکراری", nationalId: nid1, courseId: course?.id }, // تکراری در نوبت
    ],
  }),
});
check("bulk HTTP 200", bulk.status === 200);
check("bulk issued = 2", bulk.body?.issued?.length === 2, JSON.stringify(bulk.body?.issued?.map((c) => c.code)));
check("bulk failed = 2", bulk.body?.failed?.length === 2);
const issuedCodes: string[] = bulk.body?.issued?.map((c: { code: string }) => c.code) ?? [];
const cert1 = await db.certificate.findFirst({ where: { nationalId: nid1 } });
check("cert saved with nationalId", Boolean(cert1?.nationalId === nid1));
check("cert holderName saved", cert1?.holderName === "تست یک");
check("cert courseTitle snapshot", cert1?.courseTitle === course?.title);

/* ————— ۲) استعلام کد ملی ————— */
const verify = await fetch(BASE + "/api/certificate/verify", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ nationalId: nid1 }),
}).then((r) => r.json());
check("verify finds bulk cert", verify.ok === true && verify.certificates?.some((c: { code: string }) => issuedCodes.includes(c.code)));
check("verify holder name", verify.user?.firstName?.includes("تست") === true, JSON.stringify(verify.user));
const verifyMiss = await fetch(BASE + "/api/certificate/verify", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ nationalId: makeNid("999999") }),
}).then((r) => r.json());
check("verify miss → not_found", verifyMiss.ok === false && verifyMiss.reason === "not_found");

/* ————— ۳) API گروه‌ها ————— */
if (!course) {
  console.log("SKIP groups — no course");
} else {
  // دوره‌ی حضوری لازم است — اگر اولین دوره آنلاین بود، یکی حضوری پیدا کن
  const inperson = await db.course.findFirst({ where: { type: { not: "online" } }, select: { id: true } })
    ?? course;
  const created = await j(`/api/admin/courses/${inperson.id}/groups`, {
    method: "POST",
    body: JSON.stringify({ startDate: "2026-03-21", daysOfWeek: "0,2", time: "16:00" }),
  });
  check("group create 200", created.status === 200, JSON.stringify(created.body).slice(0, 120));
  const gid: string = created.body?.group?.id;
  check("group schedule text built", (created.body?.group?.schedule ?? "").includes("شنبه") && (created.body?.group?.schedule ?? "").includes("۱۶:۰۰"), created.body?.group?.schedule);

  const patched = await j(`/api/admin/courses/${inperson.id}/groups/${gid}`, {
    method: "PATCH",
    body: JSON.stringify({ daysOfWeek: "5,6", time: "18:30", startDate: null }),
  });
  check("group patch days", patched.body?.group?.daysOfWeek === "5,6");
  check("group patch schedule rebuilt", (patched.body?.group?.schedule ?? "").includes("پنجشنبه") && (patched.body?.group?.schedule ?? "").includes("۱۸:۳۰"), patched.body?.group?.schedule);

  const archived = await j(`/api/admin/courses/${inperson.id}/groups/${gid}`, {
    method: "PATCH",
    body: JSON.stringify({ archived: true }),
  });
  check("group archive", archived.body?.group?.archived === true);

  const unarchived = await j(`/api/admin/courses/${inperson.id}/groups/${gid}`, {
    method: "PATCH",
    body: JSON.stringify({ archived: false }),
  });
  check("group unarchive", unarchived.body?.group?.archived === false);

  const deleted = await j(`/api/admin/courses/${inperson.id}/groups/${gid}`, { method: "DELETE" });
  check("group delete 200", deleted.status === 200);
}

/* ————— پاکسازی ————— */
await db.certificate.deleteMany({ where: { nationalId: { in: [nid1, nid2] } } });
await db.adminSession.deleteMany({ where: { token } });
await db.$disconnect();
console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
