import { learnerTargets } from "@/lib/course-assignment-access";
import { NextRequest, NextResponse } from "next/server";
import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { resolve, sep } from "node:path";
import { db } from "@/lib/db";
import { getSessionAdmin } from "@/lib/auth";
import { getSessionUser } from "@/lib/user-auth";
import { parseAssignmentFiles } from "@/lib/assignments";
import { sanitizeSvg } from "@/lib/svg-sanitize";

/**
 * سرو «خصوصی» فایل‌های تکالیف — GET /api/uploads/assignments/<folder>/<file>
 *
 * پیوست تکلیف (files/) و فایل ارسال دانش‌آموز (submissions/) عمومی نیستند:
 * درخواست‌های /uploads/assignments/** با rewrite قبل-از-فایل‌سیستم
 * (next.config.ts → beforeFiles) به همین route می‌رسند.
 *
 * گره‌ی دسترسی (هر درخواست):
 *  • نشست مدیر (کوکی avid_admin) — دسترسی کامل؛
 *  • نشست کاربر (کوکی avid_user):
 *      - پیوست تکلیف (files/) → فقط عضو کلاسِ همان تکلیف؛
 *      - فایل ارسال (submissions/) → فقط «مالکِ» همان ارسال.
 * بقیه ۴۰۴ می‌گیرند (بدون افشای وجود/نبود فایل).
 *
 * پشتیبانی Range برای پیش‌نمایش PDF/ویدئو. پاسخ‌ها کش عمومی ندارند
 * (Cache-Control: private, no-store) — فایل خصوصی است (بند ۸).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_ROOT = resolve(process.cwd(), "public", "uploads");
const ASSIGNMENTS_ROOT = resolve(UPLOADS_ROOT, "assignments");

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  ogg: "video/ogg",
  mov: "video/quicktime",
  m4v: "video/mp4",
  mkv: "video/x-matroska",
};

function mimeFor(name: string): string {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

interface FilePart {
  abs: string;
  /** مسیر منطقی ذخیره‌شده در DB (مثل /uploads/assignments/files/x.png) */
  storedPath: string;
  size: number;
  mtimeMs: number;
}

function resolveAssignmentFile(segments: string[]): FilePart | null {
  // فقط «files/<name>» یا «submissions/<name>» — بدون زیرپوشه‌ی بیشتر
  if (segments.length !== 2) return null;
  const [folder, name] = segments;
  if (folder !== "files" && folder !== "submissions") return null;
  for (const s of [folder, name]) {
    if (!s || s === "." || s === ".." || !/^[A-Za-z0-9._-]+$/.test(s)) return null;
  }
  const abs = resolve(ASSIGNMENTS_ROOT, folder, name);
  if (!abs.startsWith(resolve(ASSIGNMENTS_ROOT, folder) + sep)) return null;
  try {
    const info = statSync(abs);
    if (!info.isFile()) return null;
    return {
      abs,
      storedPath: `/uploads/assignments/${folder}/${name}`,
      size: info.size,
      mtimeMs: info.mtimeMs,
    };
  } catch {
    return null;
  }
}

/** گره‌ی دسترسی — مدیر یا کاربرِ مجازِ همان فایل */
async function accessAllowed(
  req: NextRequest,
  file: FilePart
): Promise<boolean> {
  try {
    if (await getSessionAdmin(req)) return true;
  } catch {
    /* ادامه به بررسی نشست کاربر */
  }

  const session = await getSessionUser(req).catch(() => null);
  if (!session) return false;

  const user = await db.user.findUnique({
    where: { id: session.id },
    select: { status: true },
  });
  if (!user || user.status === "blocked") return false;

  const matchingPath = {
    OR: [
      { fileUrl: file.storedPath },
      { filesJson: { contains: JSON.stringify(file.storedPath) } },
    ],
  };
  if (file.storedPath.startsWith("/uploads/assignments/files/")) {
    const { courseIds, groupIds } = await learnerTargets(session.id);
    const assignments = await db.assignment.findMany({
      where: {
        AND: [matchingPath, { OR: [
          { classRoom: { members: { some: { userId: session.id } } } },
          { classId: null, courseId: { in: courseIds },
            OR: [{ groupId: null }, { groupId: { in: groupIds } }] },
        ] }],
      },
      select: { fileUrl: true, fileName: true, filesJson: true },
    });
    return assignments.some((assignment) =>
      parseAssignmentFiles(assignment).some((entry) => entry.url === file.storedPath)
    );
  }

  const submissions = await db.assignmentSubmission.findMany({
    where: { ...matchingPath, userId: session.id },
    select: { fileUrl: true, fileName: true, filesJson: true },
  });
  return submissions.some((submission) =>
    parseAssignmentFiles(submission).some((entry) => entry.url === file.storedPath)
  );
}

function notFound(): NextResponse {
  return new NextResponse("not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

function parseRange(
  header: string | null,
  size: number
): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const [, rawStart, rawEnd] = m;
  if (rawStart === "" && rawEnd === "") return null;
  if (rawStart === "") {
    const suffix = Number(rawEnd);
    if (suffix <= 0) return "invalid";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(rawStart);
  if (start >= size) return "invalid";
  const end = rawEnd === "" ? size - 1 : Math.min(Number(rawEnd), size - 1);
  if (end < start) return "invalid";
  return { start, end };
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: segments } = await ctx.params;
  const file = resolveAssignmentFile(segments);
  if (!file) return notFound();
  if (!(await accessAllowed(req, file).catch(() => false))) return notFound();

  const etag = `W/"${file.size}-${Math.round(file.mtimeMs)}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": "private, no-store" },
    });
  }

  // SVG تکالیف — پاکسازی زمان سرو (دفاع لایه‌ای)
  if (file.abs.toLowerCase().endsWith(".svg")) {
    let safe: string;
    try {
      safe = sanitizeSvg(await (await import("node:fs/promises")).readFile(file.abs, "utf8"));
    } catch {
      return notFound();
    }
    return new NextResponse(safe, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "private, no-store",
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; script-src 'none'; sandbox",
      },
    });
  }

  const contentType = mimeFor(file.abs);
  const base: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };

  const range = parseRange(req.headers.get("range"), file.size);
  if (range === "invalid") {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${file.size}`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (range) {
    const stream = Readable.toWeb(
      createReadStream(file.abs, { start: range.start, end: range.end })
    ) as unknown as ReadableStream<Uint8Array>;
    return new NextResponse(stream, {
      status: 206,
      headers: {
        ...base,
        "Content-Range": `bytes ${range.start}-${range.end}/${file.size}`,
        "Content-Length": String(range.end - range.start + 1),
      },
    });
  }

  const stream = Readable.toWeb(
    createReadStream(file.abs)
  ) as unknown as ReadableStream<Uint8Array>;
  return new NextResponse(stream, {
    status: 200,
    headers: { ...base, "Content-Length": String(file.size) },
  });
}

export async function HEAD(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: segments } = await ctx.params;
  const file = resolveAssignmentFile(segments);
  if (!file) return new NextResponse(null, { status: 404 });
  if (!(await accessAllowed(req, file).catch(() => false))) {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": mimeFor(file.abs),
      "Content-Length": String(file.size),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
