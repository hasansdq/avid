/**
 * تست هم‌زمانی ورود/ثبت‌نام ۱۰۰ دانشجو — محدودیت‌های نرخ OTP
 *
 * شبیه‌سازی سناریوهای واقعی با شماره‌های متفاوت و IP مشترک (شبکه‌ی
 * مدرسه/دانشگاه) از طریق «همان APIهایی که فرم‌های سایت صدا می‌زنند»:
 *
 *  A) ۱۰۰ دانشجو با شماره‌های متفاوت از یک IP مشترک — درخواست همزمان کد
 *  B) یک شماره با ۱۰ درخواست هم‌زمان (دابل‌کلیک/رفرش) — فقط ۱ پیامک
 *  C) درخواست زودهنگام (بلافاصله بعد از موفق) — رد با retryAfterSec از سرور
 *  D) سهمیه ۱۰ پیامک/ساعت برای یک شماره — دقیقاً ۱۰ موفق سپس ۴۲۹
 *  E) ۲۰ تلاش تایید اشتباه سپس محدودیت (۲۰ در ۱۵ دقیقه)
 *  F) ۵۰ ورود پنل موازی از IP مشترک (شماره‌های ثبت‌نشده → 404)
 *  G) سهمیه ۲۰۰ پیامک/IP زیر فشار ۵۹۰ درخواست همزمان + محدودکننده خام ۶۰۰
 *  H) جریان کامل لینک دعوت کلاس: کد → تایید → ثبت‌نام → ورود پنل
 *
 * استفاده (روی همان سرور، با سرور dev در حال اجرا):
 *   bun run scripts/otp-concurrency-test.ts
 *
 * نکته: در حالت «نمایشی» (سرویس پیامکی متصل نیست) کد در devCode برمی‌گردد؛
 * ارسال واقعی اتفاق نمی‌افتد اما همه‌ی دروازه‌های محدودیت دقیقاً مثل حالت
 * واقعی اجرا می‌شوند. تست idempotent است — شماره‌ها هر اجرا با seed
 * تصادفی انتخاب می‌شوند و شمارنده‌های OTP با نشست مدیر موقت پاک می‌شوند.
 */
import { randomBytes } from "crypto";
import { db } from "../src/lib/db";

const BASE = process.env.OTP_TEST_BASE ?? "http://localhost:3000";
const SHARED_IP = "85.133.200.77";
/** seed هر اجرا — مبتنی بر زمان؛ دو اجرا هرگز بازه‌ی یکسان نمی‌گیرند */
const SEED = Math.floor(Date.now() / 1000) % 9_000_000;

let pass = 0;
let fail = 0;
function ok(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`  ✔ ${name}${detail ? " — " + detail : ""}`);
  } else {
    fail++;
    console.log(`  ✘ ${name}${detail ? " — " + detail : ""}`);
  }
}

interface ApiResponse {
  status: number;
  data: Record<string, unknown>;
}

async function post(path: string, body: unknown, ip = SHARED_IP): Promise<ApiResponse> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": ip },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

/** نشست مدیر موقت (۲ ساعت) — فقط برای پاک‌سازی شمارنده‌ها بین مراحل تست */
async function createAdminSession(): Promise<string> {
  const admin = await db.adminUser.findFirst();
  if (!admin) throw new Error("هیچ مدیری در دیتابیس نیست.");
  const token = randomBytes(24).toString("hex");
  await db.adminSession.create({
    data: {
      id: randomBytes(8).toString("hex"),
      adminId: admin.id,
      token,
      expiresAt: new Date(Date.now() + 2 * 3600_000),
    },
  });
  return token;
}

async function adminDelete(token: string, body: unknown): Promise<ApiResponse> {
  const res = await fetch(BASE + "/api/admin/sms-limits", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", cookie: `avid_admin=${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

/** شماره معتبر ۱۱ رقمی: 0912 + (SEED + n) داخل ۷ رقم — n حداکثر ۶۰۰٬۵۸۹ */
const phoneOf = (n: number): string =>
  `0912${String(SEED + n).padStart(7, "0")}`;

async function main(): Promise<void> {
  if (process.env.OTP_TEST_DISPOSABLE !== "1" || !/^https?:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(BASE) ||
      !process.env.DATABASE_URL?.includes("otp-test")) throw new Error("Run only with an isolated development server and disposable otp-test database; set OTP_TEST_DISPOSABLE=1.");
  const sms = await db.smsSettings.findFirst();
  if (sms && sms.provider !== "none") throw new Error("SMS provider must be disabled before this test.");
  console.log(`seed=${SEED} — base=${BASE}`);
  const token = await createAdminSession();
  await adminDelete(token, { all: true }); // همه‌ی شمارنده‌های OTP نو شوند

  console.log("── A) ۱۰۰ دانشجو، شماره‌های متفاوت، یک IP مشترک (همزمان) ──");
  const t0 = Date.now();
  const results = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      post("/api/user/phone/request", { phone: phoneOf(i) })
    )
  );
  const durA = Date.now() - t0;
  const sent = results.filter((r) => r.status === 200).length;
  const demo = results.filter((r) => r.data?.demo === true).length;
  const serverErr = results.filter((r) => r.status >= 500).length;
  ok(
    "همه‌ی ۱۰۰ درخواست موفق (کد نمایشی)",
    sent === 100 && demo === 100,
    `sent=${sent} demo=${demo} 5xx=${serverErr} (${durA}ms)`
  );
  ok("هیچ خطای ۵xx زیر هم‌زمانی ۱۰۰تایی", serverErr === 0);
  const anyResend = results.find((r) => typeof r.data?.resendInSec === "number");
  ok(
    "زمان انتظار ارسال مجدد از سرور برگشت",
    !!anyResend,
    `resendInSec=${anyResend?.data?.resendInSec}`
  );

  console.log("── B) یک شماره، ۱۰ درخواست هم‌زمان — فقط ۱ پیامک ──");
  const phoneB = phoneOf(100001);
  const b = await Promise.all(
    Array.from({ length: 10 }, () =>
      post("/api/user/phone/request", { phone: phoneB })
    )
  );
  const bOk = b.filter((r) => r.status === 200).length;
  const bEarly = b.filter((r) => r.data?.errorKind === "too-early").length;
  ok(
    "دقیقاً ۱ موفق + ۹ رد زودهنگام",
    bOk === 1 && bEarly === 9,
    `ok=${bOk} too-early=${bEarly}`
  );

  console.log("── C) درخواست زودهنگام — رد بدون مصرف سهمیه ──");
  const c = await post("/api/user/phone/request", { phone: phoneB });
  ok(
    "too-early با retryAfterSec از سرور",
    c.status === 429 &&
      c.data?.errorKind === "too-early" &&
    Number(c.data?.retryAfterSec ?? 0) > 0,
    `retryAfter=${c.data?.retryAfterSec}s`
  );

  console.log("── D) سهمیه ۱۰ پیامک/ساعت برای یک شماره ──");
  const phoneD = phoneOf(100002);
  let dOk = 0;
  let dLimited = false;
  for (let i = 0; i < 40 && !dLimited; i++) {
    const r = await post("/api/user/phone/request", { phone: phoneD });
    if (r.status === 200) dOk++;
    else if (r.data?.errorKind === "rate-limited") dLimited = true;
    else if (r.data?.errorKind === "too-early") {
      // فقط قفل ۶۰ ثانیه‌ای را رفع می‌کنیم — سهمیه دست‌نخورده می‌ماند
      await adminDelete(token, { key: `otp-lock:${phoneD}` });
    } else break;
  }
  ok(
    "دقیقاً ۱۰ ارسال موفق سپس سهمیه پر",
    dOk === 10 && dLimited,
    `ok=${dOk} limited=${dLimited}`
  );

  console.log("── E) ۲۰ تلاش تایید اشتباه سپس ۴۲۹ ──");
  const phoneE = phoneOf(100003);
  const req = await post("/api/user/phone/request", { phone: phoneE });
  const code = String(req.data?.devCode ?? "");
  ok("کد صادر شد", req.status === 200 && !!code);
  let wrongAccepted = 0;
  let eLimited = false;
  for (let i = 0; i < 30; i++) {
    const wrong = String((Number(code) + 111111 + i) % 1000000).padStart(6, "0");
    const r = await post("/api/user/phone/verify", { phone: phoneE, code: wrong });
    if (r.status === 200 || r.data?.errorKind === "otp") wrongAccepted++;
    else if (
      r.status === 429 &&
      (r.data?.errorKind === "rate-limited" || r.data?.errorKind === "raw-limited")
    ) {
      eLimited = true;
      break;
    } else break;
  }
  ok(
    "۲۰ تلاش اشتباه سپس محدود",
    wrongAccepted === 20 && eLimited,
    `accepted=${wrongAccepted} limited=${eLimited}`
  );

  console.log("── F) ۵۰ ورود پنل موازی از IP مشترک (ثبت‌نشده → 404) ──");
  const f = await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      post("/api/panel/otp/request", { phone: phoneOf(i) })
    )
  );
  const f404 = f.filter((r) => r.status === 404).length;
  const f5xx = f.filter((r) => r.status >= 500).length;
  ok(
    "همگی 404 بدون ارسال کد (حساب ندارند)",
    f404 === 50 && f5xx === 0,
    `404=${f404} 5xx=${f5xx}`
  );

  console.log("── G) سهمیه ۲۰۰ پیامک/IP (همزمان ۵۹۰) + raw-limited ──");
  const ipG = "85.133.200.88";
  await adminDelete(token, { ip: ipG });
  const g1 = await Promise.all(
    Array.from({ length: 590 }, (_, i) =>
      post("/api/user/phone/request", { phone: phoneOf(200000 + i) }, ipG)
    )
  );
  const kindCounts: Record<string, number> = {};
  for (const r of g1) {
    const k = r.status === 200 ? "ok" : `${r.status}:${r.data?.errorKind ?? "?"}`;
    kindCounts[k] = (kindCounts[k] ?? 0) + 1;
  }
  ok(
    "دقیقاً ۲۰۰ ارسال موفق — بدون گذشتن از سقف IP",
    kindCounts["ok"] === 200,
    JSON.stringify(kindCounts)
  );
  const rejected429 = Object.entries(kindCounts)
    .filter(([k]) => k.startsWith("429"))
    .reduce((s, [, v]) => s + v, 0);
  ok(
    "بقیه همه با rate-limited رد شدند (بدون 5xx)",
    rejected429 === 390 && !("500:storage" in kindCounts)
  );
  // درخواست‌های ردشده هم شمارنده‌ی خام را پر می‌کنند؛ ۶۲۰ مجموع > ۶۰۰
  const g2 = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      post("/api/user/phone/request", { phone: phoneOf(300000 + i) }, ipG)
    )
  );
  const g2Raw = g2.filter((r) => r.data?.errorKind === "raw-limited").length;
  ok(
    "پس از ۶۰۰ درخواست خام، محدودکننده خام فعال",
    g2Raw > 0,
    `rawLimited=${g2Raw}/${g2.length}`
  );

  console.log("── H) جریان کامل لینک دعوت ──");
  const phoneH = phoneOf(400001);
  const h1 = await post("/api/user/phone/request", { phone: phoneH });
  const hCode = String(h1.data?.devCode ?? "");
  const h2 = await post("/api/user/phone/verify", { phone: phoneH, code: hCode });
  const hToken = String(h2.data?.pendingToken ?? "");
  ok(
    "کد صادر و تایید شد (pendingToken)",
    h1.status === 200 && h2.status === 200 && !!hToken,
    `h2=${h2.status} token=${!!hToken}`
  );
  const h3 = await post("/api/user/phone/register", {
    pendingToken: hToken,
    firstName: "دانشجو",
    lastName: "تستی",
  });
  ok("ثبت‌نام کامل شد", h3.status === 200 && !!(h3.data?.user as { id?: string })?.id, `h3=${h3.status}`);
  await adminDelete(token, { key: `otp-lock:${phoneH}` }); // شبیه گذشت ۶۰ ثانیه
  const h4 = await post("/api/panel/otp/request", { phone: phoneH });
  ok(
    "ورود پنل پس از ثبت‌نام موفق",
    h4.status === 200,
    `h4=${h4.status} kind=${h4.data?.errorKind}`
  );
  const h5 = await post("/api/panel/otp/verify", {
    phone: phoneH,
    code: String(h4.data?.devCode ?? ""),
  });
  ok(
    "تایید ورود پنل موفق (نشست کاربر)",
    h5.status === 200 && h5.data?.ok === true && !!h5.data?.user,
    `h5=${h5.status}`
  );

  // پاک‌سازی: کاربر تستی و نشست‌هایش حذف شوند (تست تکرارپذیر بماند)
  try {
    const testUser = await db.user.findUnique({ where: { phone: phoneH } });
    if (testUser) {
      await db.userSession.deleteMany({ where: { userId: testUser.id } });
      await db.user.delete({ where: { id: testUser.id } });
    }
  } catch {
    /* بهترین تلاش — رکورد تستی مانده مشکلی نیست */
  }
  // پاک‌سازی: نشست مدیر موقت حذف شود
  await db.adminSession.deleteMany({ where: { token } }).catch(() => {});

  console.log(`\n═══ نتیجه: ${pass} پاس / ${fail} خطا ═══`);
  if (fail > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error("TEST CRASH:", e);
    process.exit(2);
  })
  .finally(() => db.$disconnect());
