import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import {
  getUserContentAccess,
  playlistAccessible,
} from "@/lib/playlist-access";

/**
 * GET /api/videos — ویدئوها و لیست‌های پخش عمومی برای صفحه‌ی /videos
 *
 * مخاطب هر لیست پخش از دو قاعده تعیین می‌شود:
 *  ۱) visibility — مهمان/کاربر/هر دو (به تفکیک وضعیت ورود)
 *  ۲) اختصاص به دوره‌ها/کلاس‌ها (از پنل مدیریت) — لیستی که به حداقل یک
 *     دوره یا کلاس اختصاص یافته فقط برای فراگیرانِ همان دوره‌ها یا
 *     اعضای همان کلاس‌ها قابل دسترسی است.
 * نشست کاربر از کوکی avid_user خوانده می‌شود (بدون نیاز به ورود).
 */
export async function GET(req: NextRequest) {
  try {
    // وضعیت ورود کاربر (مهمان = null؛ مسدود مثل مهمان)
    const session = await getSessionUser(req).catch(() => null);
    let userId: string | null = null;
    if (session) {
      const found = await db.user
        .findUnique({ where: { id: session.id } })
        .catch(() => null);
      if (found && found.status !== "blocked") userId = found.id;
    }
    const isLoggedIn = Boolean(userId);

    const [videos, playlists, access] = await Promise.all([
      db.video.findMany({
        where: { published: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      }),
      db.playlist.findMany({
        where: { published: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        include: {
          courseLinks: { select: { courseId: true } },
          classLinks: { select: { classId: true } },
        },
      }),
      userId ? getUserContentAccess(userId) : Promise.resolve(null),
    ]);

    // فیلتر لیست‌های پخش: مخاطب (visibility) + دسترسی دوره/کلاس
    const visiblePlaylists = playlists.filter(
      (p) =>
        (p.visibility === "guest"
          ? !isLoggedIn
          : p.visibility === "user"
            ? isLoggedIn
            : true) && playlistAccessible(p, access)
    );
    const visibleIds = new Set(visiblePlaylists.map((p) => p.id));

    // ویدئوهای لیست‌های نامرئی از خروجی حذف می‌شوند؛
    // ویدئوهای مستقل (بدون لیست) همیشه عمومی‌اند.
    const visibleVideos = videos.filter(
      (v) => !v.playlistId || visibleIds.has(v.playlistId)
    );

    return NextResponse.json(
      {
        isLoggedIn,
        videos: visibleVideos,
        playlists: visiblePlaylists.map(
          ({ courseLinks, classLinks, ...rest }) => rest
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("videos GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت ویدئوها." },
      { status: 500 }
    );
  }
}
