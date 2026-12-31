/**
 * تست اجرایی «مدیریت ظاهر»:
 *  ۱) GET /api/admin/appearance — پیکربندی پیش‌فرض
 *  ۲) PUT با رنگ اصلی متمایز → ذخیره
 *  ۳) GET صفحه‌ی خانه → وجود استایل تزریق‌شده با رنگ جدید
 *  ۴) PUT با مقادیر نامعتبر → sanitize به بازه‌ی مجاز
 *  ۵) بازگردانی به پیش‌فرض
 */
import { PrismaClient } from "@prisma/client";
import { defaultAppearanceConfig } from "../src/lib/appearance";

// اجرای تست‌های تغییردهنده فقط در محیط ایزوله با دیتابیس یک‌بارمصرف
if (process.env.AVID_TEST_DB !== "1" || !/^file:(?:.*\/)?avid-test(?:-[a-z0-9-]+)?\.db$/i.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Use an isolated test server with an avid-test.db database and AVID_TEST_DB=1.");
}
const BASE = "http://127.0.0.1:3000";
const db = new PrismaClient();

// ساخت نشست مدیر (الگوی تست‌های قبلی)
const admin = await db.adminUser.findFirst();
if (!admin) { console.error("FAIL: admin user not found"); process.exit(1); }
const token = crypto.randomUUID() + crypto.randomUUID();
await db.adminSession.create({
  data: {
    adminId: admin.id,
    token,
    expiresAt: new Date(Date.now() + 3600_000),
  },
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

// ۱) GET پیش‌فرض
const get1 = await j("/api/admin/appearance");
check("GET appearance 200", get1.status === 200);
check("default primary light", get1.body?.config?.colors?.light?.desktop?.primary === "#0d9488");

// ۲) PUT رنگ جدید + شعاع دکمه
const cfg = JSON.parse(JSON.stringify(get1.body.config));
cfg.colors.light.desktop.primary = "#e11d48";
cfg.buttons.radius = 18;
const put1 = await j("/api/admin/appearance", { method: "PUT", body: JSON.stringify({ config: cfg }) });
check("PUT appearance 200", put1.status === 200);
check("PUT echoes primary", put1.body?.config?.colors?.light?.desktop?.primary === "#e11d48");

// ۳) تزریق CSS در صفحه خانه
const home = await fetch(BASE + "/");
const html = await home.text();
check("home 200", home.status === 200);
check("style tag injected", html.includes('id="avid-appearance"'));
check("custom primary in css", html.includes("--primary:#e11d48"));
check("custom button radius", html.includes("--btn-r:18px"));

// ۴) sanitize مقادیر نامعتبر
const bad = JSON.parse(JSON.stringify(cfg));
bad.buttons.radius = 999;
bad.colors.light.desktop.primary = "url(javascript:alert(1))";
bad.sidebar.widthDesktop = -50;
const put2 = await j("/api/admin/appearance", { method: "PUT", body: JSON.stringify({ config: bad }) });
check("sanitize radius<=28", put2.body?.config?.buttons?.radius === 28);
check("sanitize bad color → fallback", put2.body?.config?.colors?.light?.desktop?.primary === "#0d9488");
check("sanitize width>=180", put2.body?.config?.sidebar?.widthDesktop === 180);

// ۵) بازگردانی پیش‌فرض
const reset = await j("/api/admin/appearance", {
  method: "PUT",
  body: JSON.stringify({ config: defaultAppearanceConfig() }),
});
check("reset 200", reset.status === 200);
check("reset primary", reset.body?.config?.colors?.light?.desktop?.primary === "#0d9488");

// پاکسازی نشست تست
await db.adminSession.deleteMany({ where: { token } });
await db.$disconnect();

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
