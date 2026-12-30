import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, bad } from "@/lib/api-helpers";
import {
  clampOverlayOpacity,
  normalizeOverlayColor,
  resolveHeroVideo,
} from "@/lib/hero-video";

/**
 * GET /api/admin/hero-video — تنظیمات فعلی ویدئوی پس‌زمینه‌ی هیرو
 * PUT /api/admin/hero-video — ذخیره‌ی تنظیمات (زیرمجموعه‌ی هیرو در
 *   «مدیریت صفحه اول»): فعال‌سازی، ویدئوی دسکتاپ/موبایل مجزا، Poster و
 *   رنگ/شفافیت لایه‌ی Gradient Overlay.
 * در رندر بعدی صفحه‌ی اصلی اعمال می‌شود.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** خواندن تنظیمات از رکورد یگانه‌ی SiteSettings */
async function readConfig() {
  const row = await db.siteSettings.findUnique({
    where: { id: "main" },
    select: {
      heroVideoEnabled: true,
      heroVideoDesktop: true,
      heroVideoMobile: true,
      heroVideoPoster: true,
      heroVideoOverlayColor: true,
      heroVideoOverlayOpacity: true,
    },
  });
  return resolveHeroVideo(row);
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    return NextResponse.json(await readConfig(), NO_STORE);
  } catch (error) {
    console.error("hero-video GET error:", error);
    return NextResponse.json(
      { error: "خطا در خواندن تنظیمات ویدئوی هیرو." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه‌ی درخواست نامعتبر است.");

    const desktop = str(body.desktop).slice(0, 500);
    const mobile = str(body.mobile).slice(0, 500);
    const poster = str(body.poster).slice(0, 500);

    // رنگ — خالی (خودکار) یا هکس معتبر؛ مقدار نامعتبر رد می‌شود
    const rawColor = str(body.overlayColor).slice(0, 9);
    const overlayColor = normalizeOverlayColor(rawColor);
    if (overlayColor === null) {
      return bad("رنگ لایه‌ی Overlay معتبر نیست — مقدار هگز مثل #0f172a وارد کنید یا خالی بگذارید (حالت خودکار).");
    }

    const overlayOpacity = clampOverlayOpacity(
      typeof body.overlayOpacity === "number"
        ? body.overlayOpacity
        : Number(body.overlayOpacity)
    );

    const enabled = body.enabled === true;

    // فعال‌سازی فقط وقتی معنا دارد که حداقل یک ویدئو تعیین شده باشد
    if (enabled && !desktop && !mobile) {
      return bad("برای فعال‌سازی ویدئوی پس‌زمینه، ابتدا ویدئوی دسکتاپ یا موبایل را تعیین کنید.");
    }

    await db.siteSettings.update({
      where: { id: "main" },
      data: {
        heroVideoEnabled: enabled,
        heroVideoDesktop: desktop,
        heroVideoMobile: mobile,
        heroVideoPoster: poster,
        heroVideoOverlayColor: overlayColor,
        heroVideoOverlayOpacity: overlayOpacity,
      },
    });

    return NextResponse.json(await readConfig(), NO_STORE);
  } catch (error) {
    console.error("hero-video PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی تنظیمات ویدئوی هیرو." },
      { status: 500 }
    );
  }
}
