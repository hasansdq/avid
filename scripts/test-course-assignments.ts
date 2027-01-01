/**
 * تست جریان «تکلیف دوره» — test-course-assignments.ts
 *
 * جریان: مدیر برای یک دوره دو تکلیف می‌سازد (یکی برای یک گروه زمانی، یکی برای
 * کل دوره) → فراگیرِ همان گروه هر دو را می‌بیند → فراگیرِ دوره‌ی دیگر هیچ‌کدام
 * را نمی‌بیند → ارسالِ فراگیر با فایل → تغییر وضعیت توسط مدیر → حذف تکلیف.
 */
import { db } from "../src/lib/db";

if (process.env.AVID_TEST_DB !== "1" || !/^file:(?:.*\/)?avid-test(?:-[a-z0-9-]+)?\.db$/i.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Use an isolated test server with an avid-test.db database and AVID_TEST_DB=1.");
}
const BASE = "http://localhost:3000";
let pass = 0;
let fail = 0;

function ok(cond: unknown, label: string) {
  if (cond) {
    pass++;
    console.log("PASS", label);
  } else {
    fail++;
    console.log("FAIL", label);
  }
}

async function jfetch(url: string, init?: RequestInit & { cookie?: string }) {
  const headers = new Headers(init?.headers);
  if (init?.cookie) headers.set("cookie", init.cookie);
  const res = await fetch(url, { ...init, headers });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function mintAdmin(): Promise<string> {
  const { createSession } = await import(
    /* webpackIgnore: true */ "../src/lib/auth"
  );
  const admin = await db.adminUser.findFirst();
  if (!admin) throw new Error("مدیری وجود ندارد");
  const s = await createSession(admin.id);
  return s.token;
}

async function mintUser(userId: string): Promise<string> {
  const token = crypto.randomUUID().replace(/-/g, "");
  await db.userSession.create({
    data: { token, userId, expiresAt: new Date(Date.now() + 864e5) },
  });
  return token;
}

async function main() {
  // دوره‌ی دارای گروه + فراگیرِ گروه‌دار
  const en = await db.enrollment.findFirst({
    where: { learnerList: true, groupId: { not: null }, userId: { not: null } },
    include: { group: true },
  });
  ok(!!en, "ثبت‌نام فراگیرِ گروه‌دار برای تست پیدا شد");
  if (!en?.group) return;
  const courseId = en.group.courseId;
  const groupId = en.group.id;

  const adminToken = await mintAdmin();
  const adminCookie = `avid_admin=${adminToken}`;

  // ۱) تکلیف برای یک گروه خاص
  const form1 = new FormData();
  form1.set("title", "تست تکلیف گروهی");
  form1.set("description", "توضیح آزمایشی");
  form1.set("groupIds", JSON.stringify([groupId]));
  const r1 = await jfetch(`${BASE}/api/admin/courses/${courseId}/assignments`, {
    method: "POST",
    body: form1,
    cookie: adminCookie,
  });
  ok(r1.status === 201, `ایجاد تکلیف گروهی → 201 (گرفت ${r1.status})`);

  // ۲) تکلیف برای کل دوره
  const form2 = new FormData();
  form2.set("title", "تست تکلیف کل دوره");
  const r2 = await jfetch(`${BASE}/api/admin/courses/${courseId}/assignments`, {
    method: "POST",
    body: form2,
    cookie: adminCookie,
  });
  ok(r2.status === 201, `ایجاد تکلیف کل دوره → 201 (گرفت ${r2.status})`);
  const wholeId = r2.json?.assignments?.[0]?.id as string | undefined;
  ok(!!wholeId, "شناسه‌ی تکلیف کل دوره برگشت");

  // ۳) بدون احراز مدیر → ۴۰۱
  const r3 = await jfetch(`${BASE}/api/admin/courses/${courseId}/assignments`, {
    method: "POST",
    body: form2,
  });
  ok(r3.status === 401, `ایجاد بدون احراز → 401 (گرفت ${r3.status})`);

  // ۴) فهرست مدیر شامل هر دو تکلیف
  const r4 = await jfetch(`${BASE}/api/admin/courses/${courseId}/assignments`, {
    cookie: adminCookie,
  });
  ok(
    Array.isArray(r4.json.assignments) && r4.json.assignments.length >= 2,
    `فهرست مدیر ≥۲ تکلیف (گرفت ${r4.json.assignments?.length})`
  );
  const groupRow = (r4.json.assignments ?? []).find(
    (a: { group?: { id: string } | null }) => a.group?.id === groupId
  );
  ok(!!groupRow, "تکلیف گروهی با گروه هدف در فهرست مدیر هست");

  // ۵) پنل فراگیرِ گروه → هر دو تکلیف را می‌بیند
  const userCookie = `avid_user=${await mintUser(en.userId!)}`;
  const r5 = await jfetch(`${BASE}/api/panel/assignments`, { cookie: userCookie });
  const courseSec = (r5.json.courses ?? []).find(
    (c: { id: string }) => c.id === courseId
  );
  ok(!!courseSec, "بخش دوره در پنل فراگیر هست");
  const titles = (courseSec?.assignments ?? []).map((a: { title: string }) => a.title);
  ok(titles.includes("تست تکلیف گروهی"), "فراگیرِ گروه، تکلیف گروهی را می‌بیند");
  ok(titles.includes("تست تکلیف کل دوره"), "فراگیرِ گروه، تکلیف کل دوره را می‌بیند");

  // ۶) فراگیرِ دوره‌ی دیگر → تکلیف‌ها را نمی‌بیند
  const other = await db.enrollment.findFirst({
    where: {
      learnerList: true,
      userId: { not: null },
      group: { courseId: { not: courseId } },
    },
  });
  if (other?.userId) {
    const otherCookie = `avid_user=${await mintUser(other.userId)}`;
    const r6 = await jfetch(`${BASE}/api/panel/assignments`, { cookie: otherCookie });
    const otherSec = (r6.json.courses ?? []).find(
      (c: { id: string }) => c.id === courseId
    );
    ok(!otherSec, "فراگیرِ دوره‌ی دیگر، تکلیف‌های این دوره را نمی‌بیند");
  }

  // ۷) ارسال فراگیر برای تکلیف گروهی
  const sub = new FormData();
  sub.set("note", "ارسال تست");
  // PNG معتبر ۱×۱ (بایت‌های واقعی) تا اعتبارسنجی تصویر رد نشود
  const png1x1 = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  );
  sub.append("file", new File([png1x1], "test.png", { type: "image/png" }));
  const r7 = await jfetch(
    `${BASE}/api/panel/assignments/${groupRow.id}/submit`,
    { method: "POST", body: sub, cookie: userCookie }
  );
  ok(r7.status === 200 || r7.status === 201, `ارسال تکلیف → موفق (گرفت ${r7.status})`);

  // ۸) فهرست ارسال‌های مدیر + تغییر وضعیت
  const r8 = await jfetch(
    `${BASE}/api/admin/courses/${courseId}/assignment-submissions`,
    { cookie: adminCookie }
  );
  ok(r8.status === 200 && r8.json.submissions?.length >= 1, "ارسال در فهرست مدیر هست");
  const subId = r8.json.submissions?.[0]?.id as string | undefined;
  if (subId) {
    const r9 = await jfetch(
      `${BASE}/api/admin/courses/${courseId}/assignment-submissions/${subId}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
        cookie: adminCookie,
      }
    );
    ok(r9.status === 200 && r9.json.status === "approved", "تغییر وضعیت → approved");
  }

  // ۹) حذف تکلیف‌ها
  for (const a of r4.json.assignments ?? []) {
    if (String(a.title).startsWith("تست تکلیف")) {
      const rd = await jfetch(
        `${BASE}/api/admin/courses/${courseId}/assignments/${a.id}`,
        { method: "DELETE", cookie: adminCookie }
      );
      ok(rd.status === 200, `حذف «${a.title}» → 200`);
    }
  }

  console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
  process.exit(fail > 0 ? 1 : 0);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void db.$disconnect());
