/**
 * زیرساخت تکالیف کلاس‌ها — ثابت‌ها و ابزارهای مشترک سرور
 *
 * پیوست تکلیف و فایل ارسال دانش‌آموز «خصوصی» هستند (الگوی گواهینامه‌ها):
 * در public/uploads/assignments ذخیره می‌شوند اما سروِ مسیر با rewrite
 * به /api/uploads/assignments می‌رسد که نشست مدیر یا عضویت در کلاس را
 * می‌سنجد — فایل هرگز مستقیم از مسیر عمومی سرو نمی‌شود.
 */

import { join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { newMediaName } from "@/lib/media";
import { contentMatchesExt } from "@/lib/file-signature";
import { sanitizeSvg, sanitizedSvgIsUsable } from "@/lib/svg-sanitize";


export const MB = 1024 * 1024;

/** پسوندهای مجاز پیوست/ارسال تکلیف — تصویر، PDF و ویدئو */
export const ASSIGNMENT_FILE_EXTS = new Set([
  // تصاویر
  "png", "jpg", "jpeg", "webp", "gif", "avif", "svg",
  // سند
  "pdf",
  // ویدئو
  "mp4", "webm", "ogv", "ogg", "mov", "m4v", "mkv",
]);

/** نگاشت MIME → پسوند (برای فایل‌های بدون پسوند در نام) */
export const ASSIGNMENT_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
};

/** سقف حجم — تصویر/PDF ۲۰MB و ویدئو ۲۵۶MB */
export const ASSIGNMENT_IMAGE_MAX_BYTES = 20 * MB;
export const ASSIGNMENT_PDF_MAX_BYTES = 20 * MB;
export const ASSIGNMENT_VIDEO_MAX_BYTES = 256 * MB;

// سقف مجموع بدنه، هم‌اندازهٔ LimitRequestBody در پروکسی Apache.
export async function readAssignmentForm(req: Request): Promise<FormData | Response> {
  const limit = 256 * MB;
  const contentType = req.headers.get("content-type") ?? "";
  const tooLarge = () => Response.json(
    { error: "حجم مجموع فایل‌های تکلیف بیش از حد مجاز است." },
    { status: 413 }
  );
  if (Number(req.headers.get("content-length")) > limit) return tooLarge();
  if (!req.body || !/^multipart\/form-data\s*;/i.test(contentType)) {
    return Response.json({ error: "فرم آپلود نامعتبر است." }, { status: 400 });
  }

  let bytes = 0;
  const bounded = req.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > limit) throw new RangeError("Assignment request is too large");
      controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(bounded, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    if (bytes > limit) return tooLarge();
    return Response.json({ error: "فرم آپلود نامعتبر است." }, { status: 400 });
  }
}

/** وضعیت‌های ارسال تکلیف */
export const SUBMISSION_STATUSES = ["unseen", "approved", "rejected"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export function isSubmissionStatus(v: unknown): v is SubmissionStatus {
  return (
    typeof v === "string" && (SUBMISSION_STATUSES as readonly string[]).includes(v)
  );
}

/* ————— پیوست‌های چندفایلی ————— */

/** یک فایل پیوست/ارسال — url مسیر خصوصی /uploads/assignments/… یا لینک بیرونی است */
export interface AssignmentFileEntry {
  url: string;
  name: string;
}

/** سقف شمار فایل‌های هر تکلیف/ارسال — محافظ در برابر فرم‌های سنگین */
export const MAX_ASSIGNMENT_FILES = 10;

/** ریشه‌ی ذخیره‌سازی فایل‌های تکالیف */
export const ASSIGNMENTS_DIR = join(process.cwd(), "public", "uploads", "assignments");

/**
 * خواندن فهرست کامل فایل‌ها از ردیف دیتابیس — filesJson ماخذ اصلی است؛
 * برای ردیف‌های قدیمی (filesJson خالی) از fileUrl/fileName برمی‌آید.
 */
export function parseAssignmentFiles(row: {
  filesJson?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
}): AssignmentFileEntry[] {
  const raw = (row.filesJson ?? "").trim();
  if (raw.startsWith("[")) {
    try {
      const arr: unknown = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const list = arr
          .filter(
            (e): e is { url: unknown; name: unknown } =>
              !!e && typeof e === "object" && typeof (e as { url?: unknown }).url === "string"
          )
          .map((e) => ({
            url: String(e.url).slice(0, 500),
            name: typeof e.name === "string" ? e.name.slice(0, 200) : "",
          }))
          .filter((e) => e.url.length > 0);
        if (list.length > 0) return list.slice(0, MAX_ASSIGNMENT_FILES);
      }
    } catch {
      // JSON خراب → بازگشت به fileUrl قدیمی
    }
  }
  // — سازگاری با ردیف‌های تک‌فایلیِ قدیمی —
  if (row.fileUrl) {
    return [{ url: row.fileUrl, name: row.fileName || row.fileUrl }];
  }
  return [];
}

/** ساخت مقدار ستون‌ها از فهرست فایل‌ها — fileUrl/fileName = اولین فایل */
export function serializeAssignmentFiles(files: AssignmentFileEntry[]): {
  filesJson: string;
  fileUrl: string;
  fileName: string;
} {
  const list = files.slice(0, MAX_ASSIGNMENT_FILES);
  return {
    filesJson: list.length ? JSON.stringify(list) : "",
    fileUrl: list[0]?.url ?? "",
    fileName: list[0]?.name ?? "",
  };
}

/** لینک فایل معتبر است؟ — http(s) بیرونی یا مسیر داخلی /uploads/ */
export function isValidFileLink(url: string): boolean {
  if (!url || url.length > 500) return false;
  if (/^https?:\/\/\S+$/i.test(url)) return true;
  return /^\/uploads\/[A-Za-z0-9._\-/]+$/.test(url);
}

/** نام نمایشی برای لینک — آخرین بخش مسیر یا «لینک» */
export function linkDisplayName(url: string): string {
  try {
    const clean = url.split(/[?#]/)[0];
    const last = clean.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(last).slice(0, 100) || "لینک";
  } catch {
    return "لینک";
  }
}

/**
 * ذخیره‌ی امن فایل تکلیف/ارسال — اعتبارسنجی پسوند + حجم + «بایت‌های جادویی»
 * (magic bytes) و در نهایت نام تصادفی امن و نوشتن استریمی روی دیسک.
 * خروجی: { fileUrl, fileName, size } یا رشته‌ی خطای فارسی.
 */
export async function saveAssignmentFile(
  file: File,
  folder: "files" | "submissions"
): Promise<{ fileUrl: string; fileName: string; size: number } | string> {
  if (file.size === 0) return "فایل خالی است.";

  const extFromName = file.name.includes(".")
    ? (file.name.split(".").pop() ?? "").toLowerCase()
    : "";
  const ext = extFromName || ASSIGNMENT_MIME_EXT[file.type] || "";
  if (!ext || !ASSIGNMENT_FILE_EXTS.has(ext)) {
    return "فرمت فایل باید تصویر (PNG/JPG/WebP/GIF/AVIF/SVG)، PDF یا ویدئو (MP4/WebM/…) باشد.";
  }

  const maxBytes =
    ext === "pdf"
      ? ASSIGNMENT_PDF_MAX_BYTES
      : ext === "svg"
        ? ASSIGNMENT_IMAGE_MAX_BYTES
        : ["mp4", "webm", "ogv", "ogg", "mov", "m4v", "mkv"].includes(ext)
          ? ASSIGNMENT_VIDEO_MAX_BYTES
          : ASSIGNMENT_IMAGE_MAX_BYTES;
  if (file.size > maxBytes) {
    const maxFa =
      maxBytes >= MB
        ? `${(maxBytes / MB).toLocaleString("en-US")} مگابایت`
        : `${maxBytes} بایت`;
    return `حجم فایل بیش از حد مجاز است — حداکثر ${maxFa} است.`;
  }

  // — اعتبارسنجی محتوای واقعی (magic bytes) — پسوند بس نیست —
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  if (!contentMatchesExt(ext, head)) {
    return "محتوای فایل با فرمت اعلام‌شده هم‌خوانی ندارد — فایل خراب یا جعل‌شده است.";
  }

  const name = newMediaName(ext);
  const folderDir = join(ASSIGNMENTS_DIR, folder);
  const target = join(folderDir, name);
  // — پوشه‌ی مقصد (files/ یا submissions/) از قبل تضمین می‌شود —
  await mkdir(folderDir, { recursive: true });

  if (ext === "svg") {
    // SVG متنی است — کل محتوا پاکسازی و «پاکسازی‌شده» ذخیره می‌شود
    const safe = sanitizeSvg(await file.text());
    if (!sanitizedSvgIsUsable(safe)) return "فایل SVG معتبر نیست.";
    await writeFile(target, safe, "utf8");
    return {
      fileUrl: `/uploads/assignments/${folder}/${name}`,
      fileName: file.name.slice(0, 200),
      size: Buffer.byteLength(safe, "utf8"),
    };
  }

  const size = await (await import("@/lib/media")).saveStreamedFile(file, target);
  return {
    fileUrl: `/uploads/assignments/${folder}/${name}`,
    fileName: file.name.slice(0, 200),
    size,
  };
}

/** حذف امن فایل تکلیف/ارسال از دیسک (برای ویرایش/جایگزینی) */
export function unlinkAssignmentFile(fileUrl: string): void {
  if (!fileUrl.startsWith("/uploads/assignments/")) return;
  const rel = fileUrl.slice("/uploads/assignments/".length);
  if (rel.split("/").some((p) => !p || p === "." || p === "..")) return;
  import("node:fs")
    .then(({ unlink }) => unlink(join(ASSIGNMENTS_DIR, rel), () => undefined))
    .catch(() => undefined);
}

/**
 * خواندن فهرست فایل‌های «بدون آپلود» از فرم — فیلد files یک رشته‌ی JSON است:
 * [{url, name}] — شامل لینک‌های بیرونی و فایل‌های قبلی که باید بمانند.
 * خروجی: فهرست معتبر یا رشته‌ی خطای فارسی.
 */
export function parseFormFileEntries(
  raw: FormDataEntryValue | null,
  retained: AssignmentFileEntry[] = []
): AssignmentFileEntry[] | string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(s);
  } catch {
    return "فهرست فایل‌های ارسالی نامعتبر است.";
  }
  if (!Array.isArray(arr)) return "فهرست فایل‌های ارسالی نامعتبر است.";
  const out: AssignmentFileEntry[] = [];
  for (const e of arr) {
    if (!e || typeof e !== "object") continue;
    const url = typeof (e as { url?: unknown }).url === "string" ? (e as { url: string }).url.trim() : "";
    if (!url) continue;
    if (url.startsWith("/uploads/assignments/") && !retained.some((entry) => entry.url === url)) {
      return "فایل خصوصی باید برای همین تکلیف بارگذاری شود.";
    }
    if (!isValidFileLink(url)) {
      return "لینک فایل نامعتبر است — فقط لینک http(s) یا مسیر داخلی مجاز است.";
    }
    const name =
      typeof (e as { name?: unknown }).name === "string" && (e as { name: string }).name.trim()
        ? (e as { name: string }).name.trim().slice(0, 200)
        : linkDisplayName(url);
    out.push({ url, name });
  }
  return out;
}

/**
 * ذخیره‌ی امن چند فایل پیوسته — همه را می‌سازد یا خطای اولین فایل بد را
 * برمی‌گرداند (فایل‌های ذخیره‌شده‌ی قبلیِ همین فراخوان به‌جا می‌مانند و
 * فراخواننده در صورت خطا آن‌ها را پاک می‌کند).
 */
export async function saveAssignmentFileList(
  files: File[],
  folder: "files" | "submissions"
): Promise<
  | { saved: { fileUrl: string; fileName: string; size: number }[] }
  | string
> {
  const saved: { fileUrl: string; fileName: string; size: number }[] = [];
  for (const file of files) {
    if (saved.length >= MAX_ASSIGNMENT_FILES) break;
    const res = await saveAssignmentFile(file, folder);
    if (typeof res === "string") {
      // — در خطا، فایل‌های همین دسته را پاک کن تا نیمه‌کاره نماند —
      for (const s of saved) unlinkAssignmentFile(s.fileUrl);
      return res;
    }
    saved.push(res);
  }
  return { saved };
}
