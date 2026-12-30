/**
 * ساخت نسخه‌ی «پاک‌سازیشده»ی دیتابیس برای انتشار روی ZCode Sites —
 *
 * محتوا (تنظیمات سایت، متن‌ها، دوره‌ها، گروه‌ها، ویدئوها، آزمون‌ها، تمرین‌ها،
 * فونت‌ها، بنرها، نظرات، کدهای تخفیف، حساب مدیر) دست‌نخورده می‌ماند تا نسخه‌ی
 * منتشرشده مثل سایت واقعی به نظر برسد؛ ولی هرچه «شخصی» یا «راز» است حذف
 * می‌شود چون سایت عمومی است و فضای ابری شخص ثالث است:
 *   • نشست‌های ورود (AdminSession/UserSession)، کدهای OTP، توکن‌های ثبت‌نام
 *     نیمه‌کاره، محدودکننده‌های نرخ، لاگ پیامک
 *   • حساب کاربران، ثبت‌نام‌ها، اقساط/پرداخت‌ها، حضور و غیاب، گواهینامه‌ها،
 *     تلاش‌های آزمون، پیشرفت تمرین، عضویت کلاس‌ها، تسویه‌ی استادان، چت بازدیدکنندگان،
 *     آمار بازدید/حضور
 *   • اعتبارنامه‌های درگاه پرداخت و وب‌سرویس پیامک (خالی می‌شوند؛ درگاه = none)
 *   • فایل‌های گواهینامه‌ی کاربران (فقط ردیف‌های UploadedFile مربوط به certificates)
 * رمز ورود مدیر حفظ می‌شود تا مدیر با همان رمز بتواند وارد پنل نسخه‌ی منتشرشده شود.
 */
import { Database } from "bun:sqlite";
import { mkdirSync, rmSync } from "node:fs";

const SRC = "db/custom.db";
const OUT_DIR = ".zcode-site";
const OUT = `${OUT_DIR}/initial.db`;

mkdirSync(OUT_DIR, { recursive: true });
rmSync(OUT, { force: true });

// ۱) کپی سازگار (شامل محتوای WAL) در یک فایل تازه
const src = new Database(SRC, { readonly: true });
src.exec(`VACUUM INTO '${OUT}'`);
src.close();

const db = new Database(OUT);
db.exec("PRAGMA foreign_keys = OFF");

// ۲) جدول‌های شخصی/زمان‌اجرایی — کامل حذف
const DROP_ROWS = [
  "AdminSession", "UserSession", "OtpCode", "PendingRegistration", "RateLimitEntry", "SmsLog",
  "ChatConversation", "ChatMessage", "ChatWelcomeLog",
  "Enrollment", "Installment", "InstallmentPayment", "AttendanceSession", "AttendanceRecord",
  "Certificate", "ExamAttempt", "ExamAnswerFile", "ExerciseProgress", "Assignment", "AssignmentSubmission",
  "ClassMembership", "TeacherPayout", "StreamParticipant", "PresencePulse", "VisitVisitorDay", "StatsDaily",
  "User",
];
const removed: Record<string, number> = {};
for (const t of DROP_ROWS) {
  const before = (db.query(`SELECT COUNT(*) AS n FROM "${t}"`).get() as { n: number }).n;
  db.exec(`DELETE FROM "${t}"`);
  removed[t] = before;
}

// ردیف‌های فایل‌های گواهینامه‌ی کاربران (شخصی) — بقیه‌ی فایل‌های گالری می‌مانند
db.exec(`DELETE FROM "UploadedFile" WHERE "url" LIKE '%/certificates/%'`);

// ۳) کلیدهای خارجیِ باقی‌مانده به جدول‌های حذف‌شده → NULL (یا گزارش)
const tables = db
  .query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_prisma%' AND name NOT LIKE 'sqlite%'`)
  .all() as { name: string }[];
const dropped = new Set(DROP_ROWS);
for (const { name } of tables) {
  const fks = db.query(`PRAGMA foreign_key_list("${name}")`).all() as { table: string; from: string }[];
  for (const fk of fks) {
    if (!dropped.has(fk.table)) continue;
    const col = (db.query(`SELECT "notnull" FROM pragma_table_info('${name}') WHERE name='${fk.from}'`).get() as { notnull: number } | null);
    if (!col) continue;
    if (col.notnull === 0) {
      db.exec(`UPDATE "${name}" SET "${fk.from}" = NULL WHERE "${fk.from}" IS NOT NULL`);
    } else {
      db.exec(`DELETE FROM "${name}" WHERE "${fk.from}" IS NOT NULL`);
      console.log(`! ردیف‌های ${name} با ${fk.from} NOT NULL حذف شدند`);
    }
  }
}
// ردیف‌های یتیمِ از قبل (مثل قالب اقساط قدیمی دوره‌های حذف‌شده) — پاک‌سازی
let violations = db.query("PRAGMA foreign_key_check").all() as { table: string; rowid: number }[];
for (const v of violations) {
  db.exec(`DELETE FROM "${v.table}" WHERE rowid = ${v.rowid}`);
}
if (violations.length) console.log("orphan rows removed:", violations.map((v) => `${v.table}#${v.rowid}`).join(", "));
violations = db.query("PRAGMA foreign_key_check").all() as { table: string; rowid: number }[];
console.log("foreign_key_check violations:", violations.length, violations.slice(0, 5));

// ۴) اعتبارنامه‌ها خالی می‌شوند
db.exec(`UPDATE "SmsSettings" SET provider='none', username='', password='', apiKey='', consoleApiKey='', fromNumber='', otpBodyId='', signature=''`);
db.exec(`UPDATE "PaymentSettings" SET gateway='none', zarinpalMerchantId='', paypingApiKey=''`);
const admin = db.query(`SELECT username, twoFactorEnabled FROM "AdminUser"`).all();
console.log("admin:", admin);
// ورود دومرحله‌ای پیامکی مدیر بدون وب‌سرویس پیامک ممکن نیست → در نسخه‌ی نمایشی خاموش
db.exec(`UPDATE "AdminUser" SET twoFactorEnabled=0`);

// ۵) فشرده‌سازی
db.exec("VACUUM");
const counts: string[] = [];
for (const { name } of tables) {
  if (dropped.has(name)) continue;
  const n = (db.query(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n;
  if (n > 0) counts.push(`${name}=${n}`);
}
db.close();
console.log("removed:", JSON.stringify(removed));
console.log("kept:", counts.join(" "));
