/**
 * تمرین‌ها — ثابت‌ها و ابزارهای مشترک (client-safe)
 *
 * ساختار: دسته‌بندی تمرین (ExerciseCategory) که به ۰..n دوره اختصاص می‌یابد،
 * و تمرین (Exercise) داخل هر دسته با پیوست‌های چندگانه. پیوست‌ها به‌صورت
 * JSON در Exercise.filesJson ذخیره می‌شوند (الگوی چندفایلی تکالیف):
 * [{url, name, ext, size, kind}]
 */

export const EXERCISES_DIR_NAME = "exercises";
export const EXERCISES_GALLERY_SECTION = "exercises";

/* ------------------------------ وضعیت‌ها ------------------------------ */

export const EXERCISE_STATUSES = ["published", "draft", "deprecated"] as const;
export type ExerciseStatus = (typeof EXERCISE_STATUSES)[number];

export function isExerciseStatus(value: unknown): value is ExerciseStatus {
  return (
    typeof value === "string" &&
    (EXERCISE_STATUSES as readonly string[]).includes(value)
  );
}

export const EXERCISE_STATUS_LABELS: Record<ExerciseStatus, string> = {
  published: "منتشر شده",
  draft: "پیش‌نویس",
  deprecated: "منسوخ",
};

/** فقط تمرین‌های «منتشر شده» برای کاربران نمایش داده می‌شوند */
export const VISIBLE_EXERCISE_STATUS: ExerciseStatus = "published";

/* ------------------------------ پیوست‌ها ------------------------------ */

/** نوع فایل پیوست — از روی پسوند تشخیص داده می‌شود */
export type ExerciseFileKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "zip"
  | "word"
  | "powerpoint"
  | "excel"
  | "link"
  | "other";

export interface ExerciseFileMeta {
  /** مسیر نسبی (/uploads/exercises/…) یا لینک کامل (https://…) */
  url: string;
  /** نام نمایشی فایل (نام اصلی هنگام آپلود یا متن دلخواه برای لینک) */
  name: string;
  /** پسوند کوچک‌شده (pdf، mp4، docx…) — برای لینک‌های بی‌پسوند خالی */
  ext: string;
  /** حجم به بایت (لینک‌ها صفر) */
  size: number;
  kind: ExerciseFileKind;
}

export const EXERCISE_MAX_FILES = 10;

/** پسوندهای مجاز پیوست تمرین (به‌تفکیک گروه) */
export const EXERCISE_IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "avif",
  "bmp",
  "svg",
]);
export const EXERCISE_VIDEO_EXTS = new Set([
  "mp4",
  "webm",
  "ogv",
  "ogg",
  "mov",
  "m4v",
  "mkv",
]);
export const EXERCISE_AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a"]);
export const EXERCISE_PDF_EXTS = new Set(["pdf"]);
export const EXERCISE_ZIP_EXTS = new Set(["zip"]);
export const EXERCISE_WORD_EXTS = new Set(["doc", "docx"]);
export const EXERCISE_POWERPOINT_EXTS = new Set(["ppt", "pptx"]);
export const EXERCISE_EXCEL_EXTS = new Set(["xls", "xlsx"]);

export const EXERCISE_FILE_EXTS: ReadonlySet<string> = new Set([
  ...EXERCISE_IMAGE_EXTS,
  ...EXERCISE_VIDEO_EXTS,
  ...EXERCISE_AUDIO_EXTS,
  ...EXERCISE_PDF_EXTS,
  ...EXERCISE_ZIP_EXTS,
  ...EXERCISE_WORD_EXTS,
  ...EXERCISE_POWERPOINT_EXTS,
  ...EXERCISE_EXCEL_EXTS,
]);

/** پسوند از روی مسیر/نام فایل — بدون نقطه و کوچک‌شده؛ ناموجود = "" */
export function extOfPath(raw: string): string {
  try {
    const pathname = raw.includes("://") ? new URL(raw).pathname : raw;
    const base = pathname.split("/").pop() ?? "";
    const dot = base.lastIndexOf(".");
    if (dot <= 0 || dot === base.length - 1) return "";
    return base.slice(dot + 1).toLowerCase();
  } catch {
    return "";
  }
}

/** تشخیص نوع فایل از روی پسوند (و برای لینک بی‌پسوند → link) */
export function exerciseFileKindOf(ext: string, isExternalLink = false): ExerciseFileKind {
  if (EXERCISE_IMAGE_EXTS.has(ext)) return "image";
  if (EXERCISE_VIDEO_EXTS.has(ext)) return "video";
  if (EXERCISE_AUDIO_EXTS.has(ext)) return "audio";
  if (EXERCISE_PDF_EXTS.has(ext)) return "pdf";
  if (EXERCISE_ZIP_EXTS.has(ext)) return "zip";
  if (EXERCISE_WORD_EXTS.has(ext)) return "word";
  if (EXERCISE_POWERPOINT_EXTS.has(ext)) return "powerpoint";
  if (EXERCISE_EXCEL_EXTS.has(ext)) return "excel";
  if (isExternalLink) return "link";
  return "other";
}

/** نام نمایشی فایل از روی مسیر (وقتی name خالی است) */
export function nameOfPath(raw: string): string {
  try {
    const pathname = raw.includes("://") ? new URL(raw).pathname : raw;
    const base = pathname.split("/").pop() ?? "";
    return decodeURIComponent(base) || "فایل";
  } catch {
    return "فایل";
  }
}

const MB = 1024 * 1024;
const EXERCISE_FILE_MAX_BYTES = 256 * MB;

/** پاک‌سازی و اعتبارسنجی یک ورودی پیوست — null یعنی نامعتبر */
export function sanitizeExerciseFile(value: unknown): ExerciseFileMeta | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  const url = typeof rec.url === "string" ? rec.url.trim() : "";
  if (!url || url.length > 2000) return null;

  const isExternal = /^https?:\/\//i.test(url);
  // مسیر محلی مجاز فقط از پوشه‌ی آپلودها (جلوگیری از مسیرهای دلخواه سایت)
  if (!isExternal && !url.startsWith("/uploads/")) return null;

  const nameRaw = typeof rec.name === "string" ? rec.name.trim() : "";
  const name = (nameRaw || nameOfPath(url)).slice(0, 190);
  const extFromReq = typeof rec.ext === "string" ? rec.ext.trim().toLowerCase() : "";
  const ext = (extFromReq || extOfPath(url)).replace(/^\./, "").slice(0, 10);
  const sizeRaw =
    typeof rec.size === "number" && Number.isFinite(rec.size) ? Math.round(rec.size) : 0;
  const size = Math.min(Math.max(sizeRaw, 0), EXERCISE_FILE_MAX_BYTES);
  const kind = exerciseFileKindOf(ext, isExternal);
  return { url, name, ext, size, kind };
}

/** علامت خطای اعتبارسنجی — پیام فارسی یا null (سالم) */
export function exerciseFilesInputError(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return "فهرست پیوست‌ها نامعتبر است.";
  if (value.length > EXERCISE_MAX_FILES)
    return `حداکثر ${EXERCISE_MAX_FILES} فایل برای هر تمرین مجاز است.`;
  for (const item of value) {
    if (!item || typeof item !== "object") return "یکی از پیوست‌ها نامعتبر است.";
    const url = typeof (item as Record<string, unknown>).url === "string"
      ? ((item as Record<string, unknown>).url as string).trim()
      : "";
    if (!url) return "آدرس یکی از پیوست‌ها خالی است.";
    if (!sanitizeExerciseFile(item)) return "یکی از پیوست‌ها نامعتبر است.";
    if (url.startsWith("/") && !/^\/uploads\/exercises\/[A-Za-z0-9_.-]+$/.test(url)) return "فایل تمرین را در بخش اختصاصی تمرین‌ها آپلود کنید.";
  }
  return null;
}

/** تبدیل آرایه‌ی اعتبارسنجی‌شده به JSON ذخیره در دیتابیس */
export function serializeExerciseFiles(files: ExerciseFileMeta[]): string {
  return JSON.stringify(files.slice(0, EXERCISE_MAX_FILES));
}

/** خواندن امن filesJson — رکورد خراب = آرایه‌ی خالی */
export function parseExerciseFiles(json: string): ExerciseFileMeta[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const out: ExerciseFileMeta[] = [];
    for (const item of parsed) {
      const clean = sanitizeExerciseFile(item);
      if (clean) out.push(clean);
      if (out.length >= EXERCISE_MAX_FILES) break;
    }
    return out;
  } catch {
    return [];
  }
}

/* ------------------------------ برچسب‌ها ------------------------------ */

export const EXERCISE_FILE_KIND_LABELS: Record<ExerciseFileKind, string> = {
  image: "تصویر",
  video: "ویدئو",
  audio: "صدا",
  pdf: "PDF",
  zip: "فایل فشرده",
  word: "وُرد",
  powerpoint: "پاورپوینت",
  excel: "اکسل",
  link: "لینک",
  other: "فایل",
};

/** حجم فایل به فارسی — بایت/کیلوبایت/مگابایت */
export function exerciseFileSizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes.toLocaleString("fa-IR")} بایت`;
  if (bytes < MB) return `${Math.round(bytes / 1024).toLocaleString("fa-IR")} کیلوبایت`;
  return `${(bytes / MB).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} مگابایت`;
}
