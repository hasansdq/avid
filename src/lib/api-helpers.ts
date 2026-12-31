import { NextResponse } from "next/server";
import { ageRangeLabel } from "@/lib/age";
import {
  isDiscountPaymentType,
  isDiscountValueType,
  isValidDiscountCodeFormat,
  normalizeDiscountCode,
} from "@/lib/discount";
import {
  sanitizeTrustHtml,
  isSafePublicAssetUrl,
} from "@/lib/html-sanitize";
import { parseRichText } from "@/lib/rich/rich-html";
import { normalizeZarinpalBadgeUrl } from "@/lib/trust-seals";
import { faDigits } from "@/lib/fa";
import {
  buildScheduleText,
  carryLegacyTime,
  readDaysOfWeek,
  normalizeTime,
  parseDaysOfWeek,
  parseStartDateInput,
} from "@/lib/group-schedule";

/* ---------------- ابزارهای تبدیل و اعتبارسنجی ---------------- */

export function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v.trim() : fallback;
}

export function int(v: unknown, fallback = 0): number {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string"
        ? parseInt(v, 10)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(Math.round(n), 100_000_000));
}

export function float(v: unknown, fallback = 0): number {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string"
        ? parseFloat(v)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(n, 100_000_000));
}

export function bool(v: unknown, fallback = true): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true") return true;
  if (v === "false") return false;
  return fallback;
}

export function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/**
 * خواندن امن آرایه‌ی شناسه‌های دوره از بدنه‌ی درخواست (اختصاص دسته‌ها به
 * دوره‌ها) — حذف تکراری‌ها، سقف طول/تعداد؛ null یعنی ساختار نامعتبر.
 */
export function readCourseIds(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string") continue;
    const id = v.trim().slice(0, 40);
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= 50) break;
  }
  return out;
}

/* ---------------- دوره ---------------- */

const COURSE_TYPE_SET = new Set(["online", "inperson", "hybrid"]);

export interface CourseGroupInput {
  /** شناسه‌ی گروه موجود (فقط هنگام ویرایش — برای به‌روزرسانی درجا) */
  id?: string | null;
  /** کد گروه (عنوان نمایشی) — ۱ تا ۶۰ نویسه */
  title: string;
  /**
   * متن نمایشی زمان‌بندی — با presence فیلدهای ساخت‌یافته (پایین) از آن‌ها
   * بازسازی می‌شود؛ وقتی فرم هیچ فیلد ساخت‌یافته‌ای نمی‌فرستد (پنل استاد)
   * همین متن آزاد ذخیره می‌شود.
   */
  schedule: string;
  capacity: number;
  sortOrder: number;
  /**
   * بایگانی گروه — فقط برای گروه‌های موجود (دارای id) معنا دارد؛ گروه
   * بایگانی‌شده از فرم ثبت‌نام حذف می‌شود ولی ثبت‌نام‌هایش می‌مانند.
   */
  archived?: boolean;
  /** تاریخ شروع گروه (نیمه‌شب UTC) — undefined = ارسال‌نشده (دست‌نخورده)؛ null = پاک‌شده */
  startDate?: Date | null;
  /** CSV روزهای کلاس (۰=شنبه … ۶=جمعه) — undefined = ارسال‌نشده */
  daysOfWeek?: string;
  /** ساعت کلاس HH:MM — undefined = ارسال‌نشده */
  time?: string;
}

/**
 * طرح اقساط دوره بر پایه‌ی فاصله‌ی روزانه — تعداد و فاصله‌ی اقساط روی خود
 * دوره ذخیره می‌شود و سررسید هر قسط برای هر ثبت‌نام از «روز ثبت‌نام»
 * محاسبه می‌شود: قسط k = تاریخ ثبت‌نام + (k-1)×فاصله‌ی روزانه.
 */
export const COURSE_INSTALLMENT_COUNT_MAX = 36;
export const COURSE_INSTALLMENT_INTERVAL_MAX = 365;

export interface CourseInput {
  title: string;
  description: string;
  category: string;
  type: string;
  level: string;
  /** گروه سنی مخاطبان دوره (متن نمایشی؛ مثلاً: ۱۳ تا ۱۸ سال) — از ageMin/ageMax ساخته می‌شود؛ خالی = بدون نمایش در فرم سایت */
  ageGroup: string;
  /** حداقل سن مجاز ثبت‌نام (سال) — null = بدون محدودیت */
  ageMin: number | null;
  /** حداکثر سن مجاز ثبت‌نام (سال) — null = بدون محدودیت */
  ageMax: number | null;
  /** جنسیت مخاطبان دوره — mixed | female | male؛ مختلط = همه مجاز */
  gender: string;
  /** تاریخ شروع دوره — متن آزاد (بدون تقویم)؛ مثلاً «هفته اول تیر ماه»؛ خالی = بدون نمایش */
  startDate: string;
  /** پیش‌نیازهای دوره — JSON آرایه‌ی رشته‌ها؛ رشته‌ی خالی = بدون پیش‌نیاز */
  prerequisites: string;
  hours: number;
  sessions: number;
  instructor: string;
  price: number;
  cashTuition: number;
  installmentTuition: number;
  /** تعداد اقساط این دوره (۱ تا ۳۶؛ فقط وقتی شهریه‌ی اقساطی مثبت است معنا دارد) */
  installmentCount: number;
  /** فاصله‌ی روزانه‌ی اقساط از روز ثبت‌نام (۱ تا ۳۶۵ روز) */
  installmentIntervalDays: number;
  capacity: number;
  /** تعداد سیستم‌های موجود آموزشگاه؛ صفر = بدون محدودیت — پر شدن آن یعنی ثبت‌نام فقط با لپ‌تاپ */
  systemCapacity: number;
  schedule: string;
  students: number;
  icon: string;
  /** تصویر شاخص دوره (آپلودشده یا آدرس خارجی) — خالی یعنی نمایش آیکون */
  imageUrl: string;
  theme: string;
  tag: string | null;
  sortOrder: number;
  published: boolean;
  /** پایان یافته — دوره‌ی تمام‌شده؛ از سایت حذف و در پنل دانشجویان «پایان یافته» نمایش داده می‌شود */
  finished: boolean;
  /** گروه‌های زمان‌بندی — فقط برای دوره‌های حضوری */
  groups: CourseGroupInput[];
}

/**
 * اعتبارسنجی گروه‌های زمان‌بندی دوره‌ی حضوری —
 * هر گروه: کد گروه (۱ تا ۶۰ نویسه)، ظرفیت جداگانه، و فیلدهای ساخت‌یافته‌ی
 * زمان‌بندی (تاریخ شروع جلالی → میلادی، روزهای کلاس، ساعت کلاس) که اختیاری‌اند؛
 * هرگاه یکی از آن‌ها ارسال شده باشد، متن نمایشی schedule از آن‌ها بازسازی
 * می‌شود (بخش «ساعت …»ی متن قدیمی در نبود ساعت ساخت‌یافته حفظ می‌شود) و در
 * غیر این صورت متن آزاد فرم ذخیره می‌شود (سازگار با پنل استاد).
 */
function parseGroups(
  body: Record<string, unknown> | null,
  type: string
): CourseGroupInput[] | string {
  if (type === "online") return []; // آنلاین گروه ندارد؛ حضوری و ترکیبی (hybrid) گروه‌دار می‌شوند
  const raw = body?.groups;
  if (!Array.isArray(raw)) return []; // حضوری بدون گروه هم مجاز است (سازگاری)
  if (raw.length > 500) return "تعداد گروه‌های دوره بیش از حد مجاز است.";
  const ids = new Set<string>();

  const groups: CourseGroupInput[] = [];
  /** ترتیب گروه‌های فعال — گروه‌های بایگانی‌شده در شماره‌گذاری ترتیب نمی‌آیند */
  let activeOrder = 0;
  for (let i = 0; i < raw.length; i++) {
    const g = raw[i];
    if (typeof g !== "object" || g === null) return "ساختار گروه‌های دوره نامعتبر است.";
    const rec = g as Record<string, unknown>;
    const title = str(rec.title);
    const legacySchedule = str(rec.schedule);
    const capacity = int(rec.capacity, 0);
    if (rec.capacity != null && (!/^\d+$/.test(String(rec.capacity)) || capacity > 500)) {
      return "ظرفیت گروه باید عددی صحیح بین ۰ و ۵۰۰ باشد.";
    }
    const id = typeof rec.id === "string" ? rec.id : null;
    if (id && ids.has(id)) return "یک گروه بیش از یک‌بار در فرم آمده است.";
    if (id) ids.add(id);
    if (title.length < 1 || title.length > 60)
      return `کد گروه ${faGroupNo(i)} باید ۱ تا ۶۰ نویسه باشد.`;
    // بایگانی فقط برای گروهِ موجود پذیرفته می‌شود (گروهِ تازه‌ساخت بایگانی نمی‌شود)
    const archived = !!id && rec.archived === true;

    // — فیلدهای ساخت‌یافته‌ی زمان‌بندی (اختیاری؛ فقط وقتی فرم ارسال کرده باشد) —
    let startDate: Date | null | undefined;
    if (rec.startDate != null && rec.startDate !== "") {
      const parsed = parseStartDateInput(rec.startDate);
      if (!parsed) return `تاریخ شروع گروه ${faGroupNo(i)} معتبر نیست.`;
      startDate = parsed;
    } else if ("startDate" in rec) {
      startDate = null; // ارسال‌شده ولی خالی = پاک‌شدن تاریخ
    }
    let daysOfWeek: string | undefined;
    if (rec.daysOfWeek !== undefined && rec.daysOfWeek !== null) {
      const days = readDaysOfWeek(rec.daysOfWeek);
      if (days === null) return `روزهای گروه ${faGroupNo(i)} معتبر نیست.`;
      daysOfWeek = days;
    }
    let time: string | undefined;
    if (rec.time !== undefined && rec.time !== null) {
      if (typeof rec.time !== "string") return "ساعت کلاس نامعتبر است.";
      time = normalizeTime(rec.time);
      if (rec.time && !time)
        return `ساعت کلاس گروه ${faGroupNo(i)} معتبر نیست (مثلاً 16:00).`;
    }

    // — متن نمایشی: با فیلد ساخت‌یافته‌ی ارسال‌شده از آن‌ها ساخته می‌شود؛
    // در نبود ساعت ساخت‌یافته، بخش «ساعت …»ی متن قبلی حفظ می‌شود —
    const structuredProvided =
      startDate !== undefined || daysOfWeek !== undefined || time !== undefined;
    let schedule = legacySchedule.slice(0, 120);
    if (structuredProvided && (startDate || daysOfWeek || time)) {
      const effectiveTime =
        time || carryLegacyTime(legacySchedule);
      schedule = buildScheduleText(
        startDate ?? null,
        parseDaysOfWeek(daysOfWeek ?? ""),
        effectiveTime
      );
    }

    groups.push({
      ...(id ? { id } : {}),
      title,
      schedule,
      capacity,
      sortOrder: archived ? i : activeOrder++,
      ...(archived ? { archived: true } : {}),
      ...(startDate !== undefined ? { startDate } : {}),
      ...(daysOfWeek !== undefined ? { daysOfWeek } : {}),
      ...(time !== undefined ? { time } : {}),
    });
  }
  if (activeOrder > 20) return "حداکثر ۲۰ گروه فعال برای هر دوره می‌توان تعریف کرد.";
  return groups;
}

function faGroupNo(i: number): string {
  return faDigits(String(i + 1));
}

/** مقادیر مجاز جنسیت مخاطبان دوره — mixed یعنی مختلط (همه مجاز) */
export const COURSE_GENDER_SET = new Set(["mixed", "female", "male"]);

/** حداکثر تعداد پیش‌نیازهای هر دوره */
export const COURSE_PREREQ_MAX = 10;

/**
 * اعتبارسنجی پیش‌نیازهای دوره — ورودی آرایه‌ی رشته‌ها یا رشته‌ی JSON؛
 * خروجی: { ok: true, value } با رشته‌ی JSON (یا "" برای «بدون پیش‌نیاز»).
 */
function parsePrerequisites(
  body: Record<string, unknown> | null
): { ok: true; value: string } | { ok: false; error: string } {
  const raw = body?.prerequisites;
  let items: unknown[] | null = null;
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === "string" && raw.trim() !== "") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      return { ok: false, error: "ساختار پیش‌نیازهای دوره نامعتبر است." };
    }
  }
  if (!items) return { ok: true, value: "" };
  if (items.length > COURSE_PREREQ_MAX) {
    return {
      ok: false,
      error: `حداکثر ${COURSE_PREREQ_MAX} پیش‌نیاز برای هر دوره می‌توان تعریف کرد.`,
    };
  }
  const list: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const clean = item.trim().slice(0, 120);
    if (clean && !list.includes(clean)) list.push(clean);
  }
  return { ok: true, value: list.length > 0 ? JSON.stringify(list) : "" };
}

export function parseCourse(body: Record<string, unknown> | null): CourseInput | string {
  if (!body) return "بدنه درخواست نامعتبر است.";
  const title = str(body.title);
  const description = parseRichText(body.description, {
    field: "توضیحات دوره",
    max: 600,
    required: true,
    min: 5,
  });
  if (!description.ok) return description.error;
  const type = str(body.type, "online");

  if (title.length < 2 || title.length > 120) return "عنوان دوره باید بین ۲ تا ۱۲۰ نویسه باشد.";
  if (!COURSE_TYPE_SET.has(type))
    return "نوع دوره باید یکی از مقادیر «online»، «inperson» یا «hybrid» باشد.";

  const tag = str(body.tag);

  // — شهریه اختصاصی دوره —
  const cashTuition = int(body.cashTuition, 10_000_000);
  const installmentTuition = int(body.installmentTuition, 12_000_000);
  // صفر = بدون گزینه اقساطی؛ مقدار مثبت نمی‌تواند کمتر از نقدی باشد
  if (installmentTuition > 0 && installmentTuition < cashTuition) {
    return "مبلغ کل اقساطی دوره نمی‌تواند کمتر از شهریه‌ی نقدی باشد.";
  }

  // — گروه‌های زمان‌بندی (حضوری) —
  const groups = parseGroups(body, type);
  if (typeof groups === "string") return groups;

  // — طرح اقساط بر پایه‌ی فاصله‌ی روزانه از روز ثبت‌نام — تعداد (۱ تا ۳۶؛
  // پیش‌فرض ۳) و فاصله (۱ تا ۳۶۵ روز؛ پیش‌فرض ۳۰) —
  const installmentCount = Math.min(
    COURSE_INSTALLMENT_COUNT_MAX,
    Math.max(1, int(body.installmentCount, 3) || 3)
  );
  const installmentIntervalDays = Math.min(
    COURSE_INSTALLMENT_INTERVAL_MAX,
    Math.max(1, int(body.installmentIntervalDays, 30) || 30)
  );

  // — جنسیت مخاطبان دوره — mixed (مختلط) | female (خانم‌ها) | male (آقایان) —
  const gender = str(body.gender, "mixed");
  if (!COURSE_GENDER_SET.has(gender)) {
    return "جنسیت مخاطبان دوره باید یکی از مقادیر «مختلط»، «خانم‌ها» یا «آقایان» باشد.";
  }

  // — محدوده‌ی سنی مجاز ثبت‌نام (سال) — دو فیلد عددی «از سن» و «تا سن»؛
  // خالی/صفر یعنی بدون محدودیت از آن سمت. سنِ نام‌نویس‌شونده (خودِ کاربر یا
  // «شخص دیگر») باید داخل همین بازه باشد تا ثبت‌نام ممکن شود.
  const rawAgeMin = int(body.ageMin, 0);
  const rawAgeMax = int(body.ageMax, 0);
  if (rawAgeMin < 0 || rawAgeMin > 120 || rawAgeMax < 0 || rawAgeMax > 120) {
    return "سنین دوره باید بین ۰ تا ۱۲۰ سال باشند.";
  }
  if (rawAgeMin > 0 && rawAgeMax > 0 && rawAgeMin > rawAgeMax) {
    return "حداقل سن دوره نمی‌تواند از حداکثر سن بیشتر باشد.";
  }
  const ageMin = rawAgeMin > 0 ? rawAgeMin : null;
  const ageMax = rawAgeMax > 0 ? rawAgeMax : null;
  // متن نمایشی گروه سنی از همین بازه ساخته می‌شود («۱۳ تا ۱۸ سال»)
  const ageGroup = ageRangeLabel(ageMin, ageMax);

  // — تاریخ شروع دوره — متن آزاد (بدون تقویم)؛ مثلاً «هفته اول تیر ماه» —
  const startDate = str(body.startDate).slice(0, 80);

  // — پیش‌نیازهای دوره — فهرست قابل گسترش از متن‌های کوتاه —
  const prerequisites = parsePrerequisites(body);
  if (!prerequisites.ok) return prerequisites.error;

  // ظرفیت دوره: برای دوره‌های گروه‌دارِ حضوری/ترکیبی = مجموع ظرفیت گروه‌ها
  const capacity =
    type !== "online" && groups.length > 0
      ? groups.reduce((sum, g) => sum + (g.archived ? 0 : g.capacity), 0)
      : int(body.capacity, 0);

  // — تعداد سیستم‌های موجود آموزشگاه (نفر)؛ صفر = بدون محدودیت —
  // وقتی مثلاً ۷ باشد، فقط ۷ ثبت‌نامِ «بدون لپ‌تاپ» ممکن است؛ پس از پر شدن،
  // ثبت‌نام فقط برای کاربرانی که چک‌باکس «لپ‌تاپ می‌آورم» را تیک بزنند.
  const systemCapacity = int(body.systemCapacity, 0);

  // — وضعیت انتشار — «پایان یافته» بر «منتشر شده» مقدم است: دوره‌ی پایان‌یافته
  // همیشه از سایت حذف می‌شود (published=false) تا ثبت‌نام جدید ممکن نباشد.
  const finished = bool(body.finished, false);
  const published = finished ? false : bool(body.published, true);

  return {
    title,
    description: description.value,
    category: str(body.category, "عمومی") || "عمومی",
    type,
    level: str(body.level, "مقدماتی") || "مقدماتی",
    // گروه سنی — متن نمایشیِ ساخته‌شده از بازه‌ی سنی (۱۳ تا ۱۸ سال)؛ خالی یعنی بدون نمایش
    ageGroup,
    // بازه‌ی سنی مجاز ثبت‌نام — null یعنی بدون محدودیت از آن سمت
    ageMin,
    ageMax,
    // جنسیت مخاطبان — mixed | female | male
    gender,
    // تاریخ شروع — متن آزاد؛ خالی یعنی بدون نمایش
    startDate,
    // پیش‌نیازها — JSON آرایه؛ "" یعنی بدون پیش‌نیاز
    prerequisites: prerequisites.value,
    hours: int(body.hours, 0),
    sessions: int(body.sessions, 0),
    instructor: str(body.instructor),
    price: int(body.price, 0),
    cashTuition,
    installmentTuition,
    installmentCount,
    installmentIntervalDays,
    capacity,
    systemCapacity,
    schedule: str(body.schedule),
    students: int(body.students, 0),
    icon: str(body.icon, "Sparkles") || "Sparkles",
    imageUrl: str(body.imageUrl).slice(0, 500),
    theme: str(body.theme, "teal") || "teal",
    tag: tag ? tag.slice(0, 40) : null,
    sortOrder: int(body.sortOrder, 0),
    published,
    finished,
    groups,
  };
}

/* ---------------- گواهینامه ---------------- */

/**
 * قالب کد رهگیری دستی گواهینامه — حروف انگلیسی، رقم و خط تیره، ۳ تا ۴۰ نویسه
 * (کدهای خودکار سایت مثل AVD-3F9A2B1C هم با همین قالب سازگارند).
 */
export const CERT_MANUAL_CODE_RE = /^[A-Za-z0-9-]{3,40}$/;

/**
 * اعتبارسنجی آدرس فایل گواهینامه — علاوه بر فایل آپلودشده، لینک مستقیم
 * فایل هم مجاز است:
 *   · مسیر نسبی ریشه‌دار (‏/uploads/certificates/… و مشابه)؛
 *   · لینک کامل http/https خارجی.
 * رشته‌های خالی، جاوااسکریپت: و مسیرهای غیرنسبی رد می‌شوند.
 */
export function isValidCertFileUrl(url: string): boolean {
  const v = url.trim();
  if (!v || v.length > 1000 || /[\s\\]/.test(v)) return false;
  if (/^https?:\/\//i.test(v)) {
    try {
      const target = new URL(v);
      return !!target.hostname && !target.username && !target.password;
    } catch {
      return false;
    }
  }
  return v.startsWith("/") && !v.startsWith("//") && !/[\x00-\x1f]/.test(v);
}

/** مقدار خالی مجاز است؛ مقدار نامعتبر نباید به صفر یا عدد دیگری تبدیل شود. */
export function readCertificateGrade(value: unknown): number | null | undefined {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const raw = String(value).trim();
  const n = Number(raw);
  if (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(n) || n > 100) return undefined;
  return Math.round(n * 100) / 100;
}

/* ---------------- کدهای تخفیف ---------------- */

const DISCOUNT_MAX_VALUE = 500_000_000; // سقف مبلغ ثابت (تومان)
const DISCOUNT_MAX_USES = 100_000;

export interface DiscountCodeInput {
  code?: string;
  paymentType?: string;
  valueType?: string;
  value?: number;
  maxUses?: number;
  expiresAt?: Date | null;
  active?: boolean;
  note?: string | null;
  usedCount?: number;
  /** شناسه‌ی دوره‌ی اختصاصی (اختیاری) — null یعنی همه‌ی دوره‌ها */
  courseId?: string | null;
}

/** تبدیل تاریخ انقضای ورودی (YYYY-MM-DD یا ISO) به Date — خالی = null */
function parseExpiresAt(v: unknown): Date | null | "invalid" {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return "invalid";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "invalid";
  return d;
}

/** اعتبارسنجی مشترک فیلدهای کد تخفیف (ایجاد/ویرایش) */
export function parseDiscountFields(
  body: Record<string, unknown> | null
): DiscountCodeInput | string {
  if (!body) return "بدنه درخواست نامعتبر است.";

  const data: DiscountCodeInput = {};

  // — متن کد (ایجاد/ویرایش) —
  if ("code" in body) {
    const code = normalizeDiscountCode(str(body.code));
    if (!isValidDiscountCodeFormat(code)) {
      return "کد تخفیف باید ۳ تا ۳۲ نویسه از حروف و ارقام انگلیسی باشد.";
    }
    data.code = code;
  }

  // — نوع پرداخت —
  if ("paymentType" in body) {
    const paymentType = str(body.paymentType, "both") || "both";
    if (!isDiscountPaymentType(paymentType)) {
      return "نوع پرداخت کد تخفیف معتبر نیست.";
    }
    data.paymentType = paymentType;
  }

  // — نوع مقدار و مقدار —
  if ("valueType" in body) {
    const valueType = str(body.valueType, "percent") || "percent";
    if (!isDiscountValueType(valueType)) {
      return "نوع مقدار تخفیف معتبر نیست.";
    }
    data.valueType = valueType;
  }

  if ("value" in body) {
    const n =
      typeof body.value === "number"
        ? body.value
        : parseInt(String(body.value), 10);
    if (!Number.isFinite(n) || n <= 0) {
      return "مقدار تخفیف باید عددی مثبت باشد.";
    }
    if (data.valueType === "percent" || body.valueType === "percent") {
      if (n > 100) return "درصد تخفیف نمی‌تواند بیش از ۱۰۰ باشد.";
    } else if (n > DISCOUNT_MAX_VALUE) {
      return "مبلغ تخفیف بیش از حد مجاز است.";
    }
    data.value = Math.round(n);
  }

  // — سقف استفاده —
  if ("maxUses" in body) {
    const n =
      typeof body.maxUses === "number"
        ? body.maxUses
        : parseInt(String(body.maxUses), 10);
    if (!Number.isFinite(n) || n < 0 || n > DISCOUNT_MAX_USES) {
      return "حداکثر استفاده باید عددی بین ۰ تا ۱۰۰٫۰۰۰ باشد.";
    }
    data.maxUses = Math.round(n);
  }

  // — تاریخ انقضا —
  if ("expiresAt" in body || "expires" in body) {
    const expires = parseExpiresAt(
      "expiresAt" in body ? body.expiresAt : body.expires
    );
    if (expires === "invalid") {
      return "تاریخ انقضا معتبر نیست.";
    }
    data.expiresAt = expires;
  }

  // — فعال/غیرفعال —
  if ("active" in body) {
    data.active = body.active === true || body.active === "true";
  }

  // — یادداشت —
  if ("note" in body) {
    const note = str(body.note);
    if (note.length > 200) return "یادداشت حداکثر ۲۰۰ نویسه است.";
    data.note = note || null;
  }

  // — بازنشانی شمارنده‌ی استفاده (اختیاری مدیر) —
  if ("usedCount" in body) {
    const n =
      typeof body.usedCount === "number"
        ? body.usedCount
        : parseInt(String(body.usedCount), 10);
    if (!Number.isFinite(n) || n < 0 || n > DISCOUNT_MAX_USES) {
      return "شمارنده‌ی استفاده معتبر نیست.";
    }
    data.usedCount = Math.round(n);
  }

  // — دوره‌ی اختصاصی (اختیاری) — خالی/null یعنی بدون محدودیت دوره؛
  // اعتبارِ وجودِ دوره در مسیر API بررسی می‌شود (این‌جا فقط نرمال‌سازی)
  if ("courseId" in body) {
    const v = body.courseId;
    if (v === null || v === undefined || v === "" || v === "all") {
      data.courseId = null;
    } else if (typeof v === "string" && v.trim()) {
      data.courseId = v.trim();
    } else {
      return "شناسه‌ی دوره‌ی اختصاصی کد تخفیف معتبر نیست.";
    }
  }

  if (Object.keys(data).length === 0) {
    return "هیچ فیلد قابل ویرایشی ارسال نشده است.";
  }
  return data;
}

/* ---------------- ویدئو ---------------- */

export interface VideoInput {
  title: string;
  description: string;
  url: string;
  thumbnail: string;
  duration: string;
  /**
   * شمارنده‌ی بازدید — فقط هنگام ارسال صریح مقدار می‌گیرد؛ در غیر این
   * صورت undefined است تا در «ویرایش» شمارنده‌ی واقعی دست‌نخورده بماند
   * و در «ایجاد» مقدار پیش‌فرض صفر اعمال شود. بازدیدها واقعی‌اند و
   * از پنل مدیر قابل تنظیم نیستند.
   */
  views?: number;
  level: string;
  sortOrder: number;
  published: boolean;
  /** شناسه‌ی لیست پخش (اختیاری) — null یعنی بدون لیست */
  playlistId: string | null;
}

export function parseVideo(body: Record<string, unknown> | null): VideoInput | string {
  if (!body) return "بدنه درخواست نامعتبر است.";
  const title = str(body.title);
  if (title.length < 2 || title.length > 160) return "عنوان ویدئو باید بین ۲ تا ۱۶۰ نویسه باشد.";
  // توضیحات ویدئو — متن غنی (HTML پاک‌سازی‌شده یا متن ساده)
  const description = parseRichText(body.description, {
    field: "توضیحات ویدئو",
    max: 600,
  });
  if (!description.ok) return description.error;

  // لیست پخش: رشته‌ی خالی یا null → بدون لیست؛ در غیر این صورت باید cuid معتبر باشد
  const rawPlaylist = body.playlistId;
  let playlistId: string | null = null;
  if (typeof rawPlaylist === "string" && rawPlaylist.trim()) {
    playlistId = rawPlaylist.trim().slice(0, 40);
  }

  // بازدید فقط در صورت ارسال صریح مقدار می‌گیرد (عدد صحیح ≥ ۰)؛ وگرنه
  // undefined → در ویرایش شمارنده‌ی واقعی بازنویسی نمی‌شود.
  const rawViews = body.views;
  const views =
    typeof rawViews === "number" && Number.isFinite(rawViews) && rawViews >= 0
      ? Math.min(Math.floor(rawViews), 100_000_000)
      : undefined;

  return {
    title,
    description: description.value,
    url: str(body.url).slice(0, 500),
    thumbnail: str(body.thumbnail).slice(0, 500),
    duration: str(body.duration).slice(0, 20),
    views,
    level: str(body.level, "مقدماتی") || "مقدماتی",
    sortOrder: int(body.sortOrder, 0),
    published: bool(body.published, true),
    playlistId,
  };
}

/* ---------------- نظر کاربر ---------------- */

export interface TestimonialInput {
  name: string;
  role: string;
  course: string;
  text: string;
  rating: number;
  theme: string;
  sortOrder: number;
  published: boolean;
}

export function parseTestimonial(body: Record<string, unknown> | null): TestimonialInput | string {
  if (!body) return "بدنه درخواست نامعتبر است.";
  const name = str(body.name);
  const text = parseRichText(body.text, {
    field: "متن نظر",
    max: 600,
    required: true,
    min: 10,
  });
  if (!text.ok) return text.error;
  if (name.length < 2 || name.length > 80) return "نام کاربر باید بین ۲ تا ۸۰ نویسه باشد.";

  return {
    name,
    role: str(body.role).slice(0, 80),
    course: str(body.course).slice(0, 120),
    text: text.value,
    rating: Math.max(1, Math.min(int(body.rating, 5), 5)),
    theme: str(body.theme, "teal") || "teal",
    sortOrder: int(body.sortOrder, 0),
    published: bool(body.published, true),
  };
}

/* ---------------- تنظیمات سایت ---------------- */

/** فیلدهای فونت — مقدار باید کلید معتبر رجیستری src/lib/fonts.ts باشد */
const SETTING_FONT_FIELDS = [
  "sloganFont",
  "headerFont",
  "footerFont",
] as const;

const SETTING_STRING_FIELDS = [
  "siteName",
  "tagline",
  "slogan",
  "heroDescription",
  "logoUrl",
  // favicon اختصاصی (آیکون تب مرورگر) — خالی یعنی همان لوگو
  "faviconUrl",
  "contactPhone",
  "contactEmail",
  "address",
  "supportHours",
  "instagramUrl",
  "telegramUrl",
  "youtubeUrl",
  "linkedinUrl",
  "footerDescription",
  // کد نماد اعتماد الکترونیکی (اینماد) — عیناً از پنل enamad.ir؛ در فوتر سایت رندر می‌شود
  "enamadCode",
  // کد نماد اعتماد زرین‌پال (لوگو تایید درگاه پرداخت، طبق مستندات رسمی زرین‌پال) — در فوتر، سمت راست اینماد
  "zarinpalCode",
  ...SETTING_FONT_FIELDS,
] as const;

const SETTING_NUMBER_FIELDS = [
  "studentsCount",
  "completedCoursesCount",
] as const;

/** فیلدهای بولی تنظیمات — فعال/غیرفعال‌سازی ماژول‌ها */
const SETTING_BOOL_FIELDS = ["pencilEditorEnabled"] as const;

export function parseSettings(
  body: Record<string, unknown> | null,
  /** کلیدهای فونت مجاز (از جدول InstalledFont) — در صورت عدم ارائه، فیلد فونت رد می‌شود */
  validFontKeys?: Set<string>
): Record<string, string | number | boolean | undefined> | string {
  if (!body) return "بدنه درخواست نامعتبر است.";

  const data: Record<string, string | number | boolean | undefined> = {};

  for (const field of SETTING_STRING_FIELDS) {
    if (field in body) {
      // متن‌های معرفی هیرو/فوتر — ویرایشگر غنی (HTML پاک‌سازی‌شده یا متن ساده)
      if (field === "heroDescription" || field === "footerDescription") {
        const parsed = parseRichText(body[field], {
          field:
            field === "heroDescription"
              ? "متن معرفی هیرو"
              : "متن فوتر",
          max: 600,
        });
        if (!parsed.ok) return parsed.error;
        data[field] = parsed.value;
        continue;
      }
      // سقف کدهای نماد اعتماد بلندتر است (کد HTML کامل + لینک رسمی)
      const value = str(body[field]).slice(
        0,
        field === "enamadCode" || field === "zarinpalCode" ? 2000 : 600
      );
      if (field === "siteName" && value.length < 2) return "نام سایت باید حداقل ۲ نویسه باشد.";
      // فونت‌ها باید کلید فونت نصب‌شده باشند
      if ((SETTING_FONT_FIELDS as readonly string[]).includes(field)) {
        if (!validFontKeys || !validFontKeys.has(value)) {
          return "کلید فونت انتخاب‌شده معتبر نیست یا فونت نصب نشده است.";
        }
      }
      // لوگو/favicon/تصویر آدرس — فقط مسیر محلی، http(s) یا data:image (بند ۹)
      if (
        (field === "logoUrl" || field === "faviconUrl") &&
        !isSafePublicAssetUrl(value)
      ) {
        return "آدرس لوگو/favicon معتبر نیست — باید مسیر محلی یا http(s) باشد.";
      }
      // کد نمادهای اعتماد: پاکسازی لیست‌سفید (بند ۹) — تَگ/ویژگی غیرمجاز،
      // on*، javascript: و طرح‌های غیرHTTPS حذف می‌شوند؛ اسکریپت «رسمی» اینماد/
      // زرین‌پال (src HTTPS از دامنه‌ی رسمی همان سرویس) حفظ می‌شود تا نماد
      // اعتماد همچنان کار کند. سپس ارجاع به دامنه‌ی رسمی لازم است (قاعده‌ی
      // پیشین حفظ شده — کد بی‌ارجاع رد می‌شود).
      if ((field === "enamadCode" || field === "zarinpalCode") && value) {
        let sanitized = sanitizeTrustHtml(value);
        if (field === "enamadCode" && !/enamad\.ir/i.test(sanitized)) {
          return "کد اینماد معتبر نیست — باید به trustseal.enamad.ir اشاره کند.";
        }
        if (field === "zarinpalCode") {
          if (!/zarinpal/i.test(sanitized)) {
            return "کد زرین‌پال معتبر نیست — باید به zarinpal.com اشاره کند.";
          }
          // خوددرمانی: URL لوگوی مُرده‌ی قدیمی زرین‌پال
          // (www.zarinpal.com/badges/trustLogo/1.svg → 404) به آدرس رسمیِ
          // زنده‌ی CDN مطابق مستندات فعلی زرین‌پال اصلاح می‌شود
          sanitized = normalizeZarinpalBadgeUrl(sanitized);
        }
        data[field] = sanitized;
        continue;
      }
      data[field] = value;
    }
  }

  for (const field of SETTING_NUMBER_FIELDS) {
    if (field in body) data[field] = int(body[field], 0);
  }

  for (const field of SETTING_BOOL_FIELDS) {
    if (field in body) data[field] = bool(body[field], true);
  }

  if ("rating" in body) data.rating = float(body.rating, 0) || 0;

  if (Object.keys(data).length === 0) return "هیچ فیلد قابل ویرایشی ارسال نشده است.";
  return data;
}
