import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, int, bool, bad, readCourseIds } from "@/lib/api-helpers";
import { parseRichText } from "@/lib/rich/rich-html";

/** ورودی اعتبارسنجی‌شده‌ی لیست پخش */
interface PlaylistInput {
  title: string;
  description: string;
  thumbnail: string;
  sortOrder: number;
  published: boolean;
  visibility: "guest" | "user" | "both";
  /** دوره‌ها/کلاس‌های اختصاص‌یافته — خالی یعنی بدون محدودیت (فقط visibility) */
  courseIds: string[];
  classIds: string[];
}

/** مقادیر مجاز مخاطب لیست پخش */
const VISIBILITIES = new Set(["guest", "user", "both"]);

/** شکل خروجی مدیریت: لیست پخش + دوره‌ها/کلاس‌های اختصاص‌یافته */
export const PLAYLIST_WITH_LINKS_INCLUDE = {
  courseLinks: { select: { course: { select: { id: true, title: true, published: true } } } },
  classLinks: { select: { classRoom: { select: { id: true, title: true } } } },
} as const;

/** خواندن امن آرایه‌ی شناسه‌ی کلاس‌ها — null یعنی ساختار نامعتبر */
function readClassIds(value: unknown): string[] | null {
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

/** اعتبارسنجی existence دوره‌ها/کلاس‌ها — پیام خطا یا null */
async function validateLinks(
  courseIds: string[],
  classIds: string[]
): Promise<string | null> {
  if (courseIds.length > 0) {
    const found = await db.course.count({ where: { id: { in: courseIds } } });
    if (found !== courseIds.length) return "یکی از دوره‌های انتخاب‌شده پیدا نشد.";
  }
  if (classIds.length > 0) {
    const found = await db.classRoom.count({ where: { id: { in: classIds } } });
    if (found !== classIds.length) return "یکی از کلاس‌های انتخاب‌شده پیدا نشد.";
  }
  return null;
}

/**
 * اعتبارسنجی بدنه‌ی لیست پخش —
 * عنوان ۲ تا ۱۲۰ نویسه، توضیحات ≤۶۰۰، تصویر ≤۵۰۰، ترتیب عدد صحیح ≥۰،
 * مخاطب نمایش: مهمان/کاربر/هر دو + دوره‌ها/کلاس‌های اختصاص‌یافته.
 */
async function parsePlaylist(
  body: Record<string, unknown> | null
): Promise<PlaylistInput | string> {
  if (!body) return "بدنه درخواست نامعتبر است.";
  const title = str(body.title);
  if (title.length < 2 || title.length > 120)
    return "عنوان لیست پخش باید بین ۲ تا ۱۲۰ نویسه باشد.";

  const description = parseRichText(body.description, {
    field: "توضیحات لیست پخش",
    max: 600,
  });
  if (!description.ok) return description.error;

  const thumbnail = str(body.thumbnail);
  if (thumbnail.length > 500)
    return "آدرس تصویر لیست پخش حداکثر ۵۰۰ نویسه می‌تواند باشد.";

  const sortOrder = int(body.sortOrder, 0);
  if (sortOrder < 0) return "ترتیب نمایش نمی‌تواند منفی باشد.";

  const visibilityRaw = str(body.visibility, "both") || "both";
  if (!VISIBILITIES.has(visibilityRaw))
    return "مخاطب نمایش لیست پخش باید «مهمان»، «کاربر» یا «هر دو» باشد.";

  const courseIds = readCourseIds(body.courseIds);
  const classIds = readClassIds(body.classIds);
  if (!courseIds || !classIds)
    return "فهرست دوره‌ها/کلاس‌های اختصاص‌یافته نامعتبر است.";
  const linkError = await validateLinks(courseIds, classIds);
  if (linkError) return linkError;

  return {
    title,
    description: description.value,
    thumbnail: thumbnail.slice(0, 500),
    sortOrder,
    published: bool(body.published, true),
    visibility: visibilityRaw as PlaylistInput["visibility"],
    courseIds,
    classIds,
  };
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const playlists = await db.playlist.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        ...PLAYLIST_WITH_LINKS_INCLUDE,
        _count: { select: { videos: true } },
      },
    });
    const rows = playlists.map(({ courseLinks, classLinks, ...rest }) => ({
      ...rest,
      courses: courseLinks.map((l) => l.course),
      classes: classLinks.map((l) => l.classRoom),
    }));
    return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("playlists GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت لیست‌های پخش." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    const data = await parsePlaylist(body);
    if (typeof data === "string") return bad(data);

    const { courseIds, classIds, ...fields } = data;
    const playlist = await db.playlist.create({
      data: {
        ...fields,
        courseLinks: { create: courseIds.map((courseId) => ({ courseId })) },
        classLinks: { create: classIds.map((classId) => ({ classId })) },
      },
      include: PLAYLIST_WITH_LINKS_INCLUDE,
    });
    const { courseLinks, classLinks, ...rest } = playlist;
    return NextResponse.json(
      {
        ...rest,
        courses: courseLinks.map((l) => l.course),
        classes: classLinks.map((l) => l.classRoom),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("playlists POST error:", error);
    return NextResponse.json(
      { error: "خطا در ایجاد لیست پخش. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
