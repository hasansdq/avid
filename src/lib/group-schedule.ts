/**
 * زمان‌بندی ساخت‌یافته‌ی گروه‌های دوره — ابزار مشترک دیالوگ «مدیریت گروه‌ها» و APIها.
 *
 * فیلدهای ساخت‌یافته‌ی CourseGroup:
 *  · startDate  — تاریخ شروع (Date | null)
 *  · daysOfWeek — CSV ایندکس روزهای هفته: ۰=شنبه … ۶=جمعه (مثل "0,2")
 *  · time       — ساعت برگزاری مثل "16:00"
 * متن نمایشی schedule (که در فرم ثبت‌نام سایت و لیست‌ها دیده می‌شود) از همین
 * فیلدها ساخته می‌شود تا یکپارچگی نمایش حفظ شود.
 */

import { toJalali } from "@/lib/jalali";
import { faDigits } from "@/lib/fa";

/** روزهای هفته — ایندکس ۰ = شنبه (مطابق قرارداد CSV) */
export const WEEK_DAYS: { index: number; label: string }[] = [
  { index: 0, label: "شنبه" },
  { index: 1, label: "یکشنبه" },
  { index: 2, label: "دوشنبه" },
  { index: 3, label: "سه‌شنبه" },
  { index: 4, label: "چهارشنبه" },
  { index: 5, label: "پنجشنبه" },
  { index: 6, label: "جمعه" },
];

/** CSV روزها → آرایه‌ی ایندکس‌های معتبر (تکراری/نامعتبر حذف می‌شود) */
export function parseDaysOfWeek(csv: string): number[] {
  const set = new Set<number>();
  for (const part of csv.split(",")) {
    // بخش خالی (رشته‌ی "" یا "0,,2") نادیده گرفته می‌شود — Number("") = ۰ نیست!
    if (part.trim() === "") continue;
    if (!/^[0-6]$/.test(part.trim())) continue;
    const n = Number(part.trim());
    if (Number.isInteger(n) && n >= 0 && n <= 6) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/** آرایه‌ی ایندکس روزها → CSV مرتب */
export function daysToCsv(days: number[]): string {
  return [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    .sort((a, b) => a - b)
    .join(",");
}

/** برای درخواست‌های نوشتن، مقدار اشتباه نباید به شنبه یا حذف روزها تبدیل شود. */
export function readDaysOfWeek(raw: unknown): string | null {
  if (raw === "" || raw === null) return "";
  const parts = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : null;
  if (!parts || parts.length > 20 || parts.some((p) =>
    (typeof p !== "number" && typeof p !== "string") || !/^[0-6]$/.test(String(p).trim())
  )) return null;
  return daysToCsv(parts.map(Number));
}

/** اعتبارسنجی/پاک‌سازی ساعت — قالب HH:MM (۲۴ ساعته)؛ خالی مجاز است */
export function normalizeTime(raw: unknown): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return "";
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/**
 * حفظ بخش «ساعت …» از متن نمایشی قدیمی — وقتی گروه قدیمی فقط متن آزاد دارد
 * (مثل «دوشنبه و چهارشنبه، ساعت ۱۶ تا ۱۸») و اکنون روزها/تاریخ ویرایش
 * می‌شوند ولی ساعت ساخت‌یافته خالی است، همین بخش به متن جدید منتقل می‌شود
 * تا اطلاعات زمانی از دست نرود. خروجی: رشته‌ی ساعت (بدون «ساعت») یا "".
 */
export function carryLegacyTime(legacySchedule: string): string {
  if (!legacySchedule) return "";
  const m = /ساعت\s+([^—]+)/.exec(legacySchedule);
  return m ? m[1].trim() : "";
}

/** رشته‌ی YYYY-MM-DD میلادی → Date نیمه‌شب UTC (تاریخ تقویمی، مستقل از منطقه زمانی) (null برای خالی/نامعتبر) */
export function parseStartDateInput(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  // Date به‌تنهایی روزهای ناموجود را به ماه بعد انتقال می‌دهد.
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() < 1600 ||
      d.getUTCFullYear() > 3799 || d.toISOString().slice(0, 10) !== value) return null;
  return d;
}

/** Date → رشته‌ی YYYY-MM-DD میلادی (مقدار ورودی JalaliDateField) */
export function startDateToInput(date: Date | null | undefined): string {
  if (!date) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** تاریخ شروع جلالی برای نمایش — مثل «۱۴۰۵/۰۱/۱۵» */
export function formatStartDateJalali(date: Date | null | undefined): string {
  if (!date) return "";
  const j = toJalali(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12));
  return faDigits(`${j.jy}/${String(j.jm).padStart(2, "0")}/${String(j.jd).padStart(2, "0")}`);
}

/** ساعت جلالی‌شده برای نمایش — «16:00» → «۱۶:۰۰» */
export function formatTimeFa(time: string): string {
  return time ? faDigits(time) : "";
}

/**
 * ساخت متن زمان‌بندی نمایشی از فیلدهای ساخت‌یافته —
 * مثال: «شنبه و دوشنبه، ساعت ۱۶:۰۰ — شروع ۱۴۰۵/۰۱/۱۵»
 * اگر هیچ فیلدی نباشد، رشته‌ی خالی برمی‌گردد (متن قبلی دست‌نخورده می‌ماند).
 */
export function buildScheduleText(
  startDate: Date | null | undefined,
  days: number[],
  time: string
): string {
  let head = "";
  if (days.length > 0) {
    head = days.map((d) => WEEK_DAYS[d]?.label ?? "").filter(Boolean).join(" و ");
  }
  if (time) {
    head += `${head ? "، " : ""}ساعت ${formatTimeFa(time)}`;
  }
  const tail = startDate
    ? `${head ? " — " : ""}شروع ${formatStartDateJalali(startDate)}`
    : "";
  return `${head}${tail}`.trim();
}
