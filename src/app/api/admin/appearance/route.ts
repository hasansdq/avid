import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { parseAppearanceConfig, defaultAppearanceConfig, sameAppearance } from "@/lib/appearance";

/**
 * مدیریت ظاهر — GET/PUT پیکربندی ظاهر سایت.
 * سند در SiteSettings.appearanceConfig (JSON) ذخیره می‌شود؛ PUT کل سند را
 * با اعتبارسنجیِ میدانی (parseAppearanceConfig) بازنویسی می‌کند.
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const settings = await db.siteSettings.upsert({
      where: { id: "main" },
      create: {},
      update: {},
    });
    let raw: unknown = null;
    if (settings.appearanceConfig) {
      try {
        raw = JSON.parse(settings.appearanceConfig);
      } catch {
        raw = null;
      }
    }
    return NextResponse.json({ config: parseAppearanceConfig(raw) });
  } catch (error) {
    console.error("appearance GET error:", error);
    return NextResponse.json({ error: "خطا در دریافت تنظیمات ظاهر." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "بدنه‌ی درخواست نامعتبر است." }, { status: 400 });
    }
    const raw = "config" in body ? body.config : body;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
        !["colors", "buttons", "menu", "sidebar", "forms"].some(k => raw[k] && typeof raw[k] === "object" && !Array.isArray(raw[k]))) {
      return NextResponse.json({ error: "پیکربندی ظاهر نامعتبر است." }, { status: 400 });
    }
    const config = parseAppearanceConfig(raw);
    const json = sameAppearance(config, defaultAppearanceConfig()) ? "" : JSON.stringify(config);
    await db.siteSettings.upsert({
      where: { id: "main" },
      create: { appearanceConfig: json },
      update: { appearanceConfig: json },
    });
    return NextResponse.json({ config });
  } catch (error) {
    console.error("appearance PUT error:", error);
    return NextResponse.json({ error: "خطا در ذخیره‌ی تنظیمات ظاهر." }, { status: 500 });
  }
}
