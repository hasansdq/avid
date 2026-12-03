import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { db } from "@/lib/db";
import { getSessionAdmin } from "@/lib/auth";
import { getSessionUser } from "@/lib/user-auth";
import { findStreamByRef } from "@/lib/streams";
import { recordUploadedFile } from "@/lib/uploaded-files";
import { contentMatchesExt } from "@/lib/file-signature";
import {
  MEDIA_ROOT,
  newMediaName,
  saveStreamedFile,
  readBoundedUploadForm,
} from "@/lib/media";

/**
 * آپلود فایل پیوست «گفتگوی کلاس آنلاین» — POST /api/streams/[id]/chat-file
 * (multipart/form-data — فیلد file)
 *
 * [id] هم شناسه‌ی واقعی جلسه و هم لینک دعوت یکتا (inviteSlug) است.
 *
 * مجاز برای: مدیر (کوکی avid_admin) یا استادِ مالک جلسه (hostId = او) —
 * همان نقش‌هایی که در سرویس استریم «میزبان» حساب می‌شوند و اجازه‌ی
 * فایل پیوست کردن در چت کلاس را دارند.
 *
 *  • تصاویر ≤۱۰MB (PNG/JPG/WebP/GIF/AVIF/BMP)
 *  • اسناد ≤۳۲MB (PDF/DOC/DOCX/XLS/XLSX/PPT/PPTX/TXT/CSV)
 *  • صوت ≤۳۲MB (MP3/WAV/M4A/AAC/FLAC/OPUS)
 *  • ویدئو ≤۶۴MB (MP4/WebM/OGV/OGG/MOV/M4V/MKV)
 *  • بایگانی ≤۳۲MB (ZIP/RAR/7Z/GZ/TAR)
 *
 * فایل با استریم (بدون بافر کامل در حافظه) در public/uploads/stream-chat
 * نوشته می‌شود؛ پس از نوشتن، متادیتای آن در جدول گالری (UploadedFile) با
 * بخش «streamChat» ثبت می‌شود تا در پنل superadmin (گالری فایل‌ها → «چت
 * کلاس آنلاین») دیده شود. پاسخ 201 با {url, name, size, mime}.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MB = 1024 * 1024;
const IMAGE_MAX_BYTES = 10 * MB;
const DOC_MAX_BYTES = 32 * MB;
const AUDIO_MAX_BYTES = 32 * MB;
const VIDEO_MAX_BYTES = 64 * MB;
const ARCHIVE_MAX_BYTES = 32 * MB;

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"]);
const DOC_EXTS = new Set([
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
]);
const AUDIO_EXTS = new Set(["mp3", "wav", "m4a", "aac", "flac", "opus"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "ogv", "ogg", "mov", "m4v", "mkv"]);
const ARCHIVE_EXTS = new Set(["zip", "rar", "7z", "gz", "tar"]);

/** پوشه‌ی فایل‌های پیوست چت کلاس (زیر public/uploads) */
const STREAM_CHAT_FOLDER = "stream-chat";

/** نگاشت MIME → پسوند (وقتی نام فایل پسوند ندارد) */
const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/opus": "opus",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "application/x-rar-compressed": "rar",
  "application/x-7z-compressed": "7z",
  "application/gzip": "gz",
  "application/x-tar": "tar",
};

/** سقف حجم متناسب با نوع فایل */
function maxBytesForExt(ext: string): number | null {
  if (IMAGE_EXTS.has(ext)) return IMAGE_MAX_BYTES;
  if (DOC_EXTS.has(ext)) return DOC_MAX_BYTES;
  if (AUDIO_EXTS.has(ext)) return AUDIO_MAX_BYTES;
  if (VIDEO_EXTS.has(ext)) return VIDEO_MAX_BYTES;
  if (ARCHIVE_EXTS.has(ext)) return ARCHIVE_MAX_BYTES;
  return null;
}

function maxLabelFa(bytes: number): string {
  return bytes >= MB
    ? `${bytes / MB} مگابایت`
    : `${bytes} بایت`;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // — جلسه + مجوز میزبانی (مدیر یا استاد مالک) —
  const stream = await findStreamByRef(id);
  if (!stream) {
    return NextResponse.json(
      { error: "کلاس آنلاین پیدا نشد." },
      { status: 404 }
    );
  }

  if (stream.status !== "live" && stream.status !== "scheduled") {
    return NextResponse.json({ error: "این کلاس پایان یافته است." }, { status: 409 });
  }

  const admin = await getSessionAdmin(req);
  let uploaderName = admin?.username ?? "";
  if (!admin) {
    const session = await getSessionUser(req);
    if (!session || stream.hostId !== session.id) {
      return NextResponse.json(
        { error: "دسترسی غیرمجاز — فقط مدیر یا استاد جلسه می‌تواند فایل بفرستد." },
        { status: 401 }
      );
    }
    const host = await db.user.findUnique({
      where: { id: session.id },
      select: { role: true, status: true, firstName: true, lastName: true },
    });
    if (host?.role !== "teacher" || host.status === "blocked") {
      return NextResponse.json(
        { error: "دسترسی غیرمجاز — فقط مدیر یا استاد جلسه می‌تواند فایل بفرستد." },
        { status: 401 }
      );
    }
    uploaderName =
      `${host.firstName ?? ""} ${host.lastName ?? ""}`.trim() || "استاد";
  }

  try {
    const form = await readBoundedUploadForm(
      req, VIDEO_MAX_BYTES + MB, "حجم درخواست بارگذاری بیش از حد مجاز است."
    );
    if (form instanceof Response) return form;
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "فایلی ارسال نشده است." },
        { status: 400 }
      );
    }
    if (file.size === 0) {
      return NextResponse.json(
        { error: "فایل خالی است." },
        { status: 400 }
      );
    }

    // — استخراج پسوند: اول از نام فایل، در غیر این صورت از MIME —
    const extFromName = path
      .extname(file.name)
      .replace(/^\./, "")
      .toLowerCase();
    const ext = extFromName || MIME_EXT[file.type] || "";

    const maxBytes = ext ? maxBytesForExt(ext) : null;
    if (maxBytes === null) {
      return NextResponse.json(
        {
          error:
            "فرمت فایل پشتیبانی نمی‌شود — تصویر، سند (PDF/Word/Excel/PowerPoint/متن)، صوت، ویدئو یا بایگانی (ZIP/RAR/7Z) بفرستید.",
        },
        { status: 400 }
      );
    }
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `حجم فایل بیش از حد مجاز است — حداکثر ${maxLabelFa(maxBytes)} است.` },
        { status: 400 }
      );
    }

    // — نام تصادفی امن و نوشتن استریمی روی دیسک —
    const name = newMediaName(ext);
    const dir = path.join(MEDIA_ROOT, STREAM_CHAT_FOLDER, stream.id);
    await mkdir(dir, { recursive: true });

    // — اعتبارسنجی محتوای واقعی (magic bytes) — پسوند بس نیست —
    const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
    if (!contentMatchesExt(ext, head)) {
      return NextResponse.json(
        {
          error:
            "محتوای فایل با فرمت اعلام‌شده هم‌خوانی ندارد — فایل خراب یا جعل‌شده است.",
        },
        { status: 400 }
      );
    }

    const size = await saveStreamedFile(file, path.join(dir, name));
    const url = `/uploads/${STREAM_CHAT_FOLDER}/${stream.id}/${name}`;

    // — ثبت متادیتا در جدول گالری (بخش «چت کلاس آنلاین») —
    await recordUploadedFile({
      url,
      name,
      originalName: file.name,
      ext,
      mime: file.type,
      size,
      section: "streamChat",
      uploader: uploaderName,
    });

    return NextResponse.json(
      { url, name: file.name, size, mime: file.type || "" },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("stream chat-file upload error:", error);
    return NextResponse.json(
      { error: "خطا در بارگذاری فایل. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
