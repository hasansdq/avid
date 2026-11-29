/**
 * آزمون دود «پایان خودکار جلسه‌ی بی‌میزبان» (mini-services/stream-service):
 *  ۱. استاد (مدیر) جلسه را زنده می‌کند و دانشجو وارد می‌شود؛
 *  ۲. استاد قطع می‌شود → دانشجو رویداد host:offline می‌گیرد؛
 *  ۳. بدون بازگشت استاد، پس از مهلت (STREAM_HOST_OFFLINE_CLOSE_MS سرویس)
 *     جلسه خودکار پایان می‌یابد: دانشجو stream:ended می‌گیرد، دیتابیس
 *     status=ended/endedAt می‌شود و دعوت از /api/panel/streams حذف می‌شود؛
 *  ۴. بازگشت استاد در مهلت، شمارش معکوس را لغو می‌کند (جلسه زنده می‌ماند).
 *
 * فقط روی دیتابیس و سرویس‌های آزمایشی محلی اجرا شود. سرویس استریم باید
 * با STREAM_HOST_OFFLINE_CLOSE_MS=15000 و متصل به همان دیتابیس موقت باشد.
 *   AVID_SMOKE_DB=/tmp/avid-smoke/test.db STREAM_PORT=13005 WEB_PORT=13000 bun tests/hostless-smoke.ts
 */

import { io } from "socket.io-client";
import { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";

const databasePath = process.env.AVID_SMOKE_DB;
const streamPort = process.env.STREAM_PORT;
const webPort = process.env.WEB_PORT;
if (!databasePath || !streamPort || !webPort) {
  throw new Error("AVID_SMOKE_DB, STREAM_PORT and WEB_PORT must point to isolated test services");
}
const SERVICE = `http://127.0.0.1:${streamPort}`;
const HOST_OFFLINE_MS = 15_000; // باید با env سرویس هماهنگ باشد
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} — ${label}`);
  if (!ok) failures++;
}

/* — داده‌ی تست: کاربر «علی» (۰۹۱۵۱۱۱۲۲۳۳) + دو استریم — */
const db = new Database(databasePath, { readwrite: true, create: false });

// نشست‌های موقت: مدیر (میزبان) + دانشجو
const adminRow = db.query("SELECT id FROM AdminUser LIMIT 1").get() as { id: string };
const aliRow = db
  .query("SELECT id, phone FROM User WHERE phone = '09151112233' LIMIT 1")
  .get() as { id: string; phone: string };
const ADMIN_TOKEN = randomBytes(32).toString("hex");
const USER_TOKEN = randomBytes(32).toString("hex");
const TTL = 1000 * 60 * 30;
db.run(
  `INSERT INTO AdminSession (id, token, adminId, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`,
  ["smoke-a1", ADMIN_TOKEN, adminRow.id, Date.now() + TTL, Date.now()]
);
db.run(
  `INSERT INTO UserSession (id, token, userId, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`,
  ["smoke-u1", USER_TOKEN, aliRow.id, Date.now() + TTL, Date.now()]
);

// دو استریم تست: یکی برای «برنگشتن استاد» و یکی برای «بازگشت در مهلت»
const now = Date.now();
function makeStream(id: string, slug: string) {
  db.run(
    `INSERT INTO LiveStream (id, title, description, status, inviteSlug, startedAt, createdAt, updatedAt)
     VALUES (?, ?, '', 'live', ?, ?, ?, ?)`,
    [id, `آزمون بی‌میزبانی ${id}`, slug, now, now, now]
  );
  // دعوت دوره‌ای به «برنامه‌نویسی پایتون» — علی در این دوره ثبت‌نام کرده
  db.run(
    `INSERT INTO StreamInvitation (id, streamId, courseId, courseTitle, classId, createdAt)
     VALUES (?, ?, NULL, 'برنامه‌نویسی پایتون', NULL, ?)`,
    [`inv-${id}`, id, now]
  );
}
makeStream("smokehost001", "smoke-hostless-1");
makeStream("smokehost002", "smoke-hostless-2");
db.close();

function connect(cookie: string) {
  return io(SERVICE, {
    path: "/",
    transports: ["polling"],
    extraHeaders: { cookie },
    reconnection: false,
    timeout: 4000,
  });
}
function connectAndReady(cookie: string) {
  return new Promise<ReturnType<typeof connect>>((resolve, reject) => {
    const s = connect(cookie);
    s.on("connect", () => resolve(s));
    s.on("connect_error", (e: Error) => reject(e));
    setTimeout(() => reject(new Error("connect timeout")), 5000);
  });
}
/** ورود به اتاق با ack */
function join(s: ReturnType<typeof connect>, streamId: string) {
  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    s.emit("join", { streamId }, (res: { ok: boolean; error?: string }) =>
      resolve(res ?? { ok: false, error: "no-ack" })
    );
    setTimeout(() => resolve({ ok: false, error: "ack-timeout" }), 4000);
  });
}

async function main() {
  /* —— سناریو ۱: استاد قطع می‌شود و برنمی‌گردد —— */
  const student = await connectAndReady(`avid_user=${USER_TOKEN}`);
  const host = await connectAndReady(`avid_admin=${ADMIN_TOKEN}`);

  const studentEvents: string[] = [];
  student.on("stream:ended", () => studentEvents.push("stream:ended"));
  student.on("host:offline", () => studentEvents.push("host:offline"));

  check("ورود دانشجو به جلسه‌ی زنده با دعوت دوره", (await join(student, "smokehost001")).ok);
  check("ورود استاد (میزبان) به جلسه", (await join(host, "smokehost001")).ok);
  host.emit("host:live", { streamId: "smokehost001" });
  await sleep(300);

  host.disconnect(); // استاد قطع شد (اینترنت/بستن تب)
  await sleep(600);
  check("دانشجو رویداد host:offline گرفت", studentEvents.includes("host:offline"));

  console.log("… انتظار برای پایان خودکار (۱۵ ثانیه) …");
  await sleep(HOST_OFFLINE_MS + 4000);

  check(
    "جلسه پس از مهلت خودکار پایان یافت (stream:ended به دانشجو)",
    studentEvents.includes("stream:ended")
  );
  const checkDb = new Database(databasePath, { readonly: true });
  const row = checkDb
    .query("SELECT status, endedAt FROM LiveStream WHERE id = 'smokehost001'")
    .get() as { status: string; endedAt: number };
  check("دیتابیس: status=ended + endedAt ثبت شد", row.status === "ended" && !!row.endedAt);
  checkDb.close();

  // دعوت باید از پنل حذف شده باشد (API پنل فقط scheduled/live برمی‌گرداند)
  const panelRes = await fetch(`http://127.0.0.1:${webPort}/api/panel/streams`, {
    headers: { cookie: `avid_user=${USER_TOKEN}` },
  });
  const panelJson = (await panelRes.json()) as { streams: { id: string }[] };
  check(
    "دعوت به کلاس از API پنل دانشجو حذف شد",
    !panelJson.streams.some((s) => s.id === "smokehost001")
  );

  // ورود دوباره باید رد شود («این کلاس پایان یافته است»)
  const rejoined = await join(student, "smokehost001");
  check("ورود مجدد به جلسه‌ی پایان‌یافته رد شد", !rejoined.ok);
  student.disconnect();

  /* —— سناریو ۲: استاد در مهلت برمی‌گردد — شمارش معکوس لغو می‌شود —— */
  const student2 = await connectAndReady(`avid_user=${USER_TOKEN}`);
  const host2 = await connectAndReady(`avid_admin=${ADMIN_TOKEN}`);
  const student2Events: string[] = [];
  student2.on("stream:ended", () => student2Events.push("stream:ended"));
  check("ورود دانشجو به جلسه‌ی دوم", (await join(student2, "smokehost002")).ok);
  check("ورود استاد به جلسه‌ی دوم", (await join(host2, "smokehost002")).ok);
  host2.emit("host:live", { streamId: "smokehost002" });
  await sleep(300);
  host2.disconnect();
  await sleep(5000); // ۵ ثانیه از مهلت ۱۵ ثانیه‌ای
  const host2b = await connectAndReady(`avid_admin=${ADMIN_TOKEN}`); // استاد برمی‌گردد
  check("بازگشت استاد در مهلت", (await join(host2b, "smokehost002")).ok);
  console.log("… انتظار فراتر از مهلت — جلسه باید زنده بماند …");
  await sleep(HOST_OFFLINE_MS + 4000);
  check(
    "جلسه با حضور استاد زنده ماند (stream:ended نگرفت)",
    !student2Events.includes("stream:ended")
  );
  const checkDb2 = new Database(databasePath, { readonly: true });
  const row2 = checkDb2
    .query("SELECT status FROM LiveStream WHERE id = 'smokehost002'")
    .get() as { status: string };
  check("دیتابیس: جلسه‌ی دوم هنوز live است", row2.status === "live");
  checkDb2.close();
  host2b.disconnect();
  student2.disconnect();

  /* —— پاک‌سازی —— */
  const cleanup = new Database(databasePath, { readwrite: true, create: false });
  cleanup.run("DELETE FROM LiveStream WHERE id IN ('smokehost001','smokehost002')");
  cleanup.run(
    "DELETE FROM StreamInvitation WHERE streamId IN ('smokehost001','smokehost002')"
  );
  cleanup.run("DELETE FROM AdminSession WHERE id = 'smoke-a1'");
  cleanup.run("DELETE FROM UserSession WHERE id = 'smoke-u1'");
  cleanup.close();

  console.log(failures === 0 ? "\n✔ همه‌ی آزمون‌ها پاس شد" : `\n✘ ${failures} خطا`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("SMOKE ERROR:", e);
  process.exit(1);
});
