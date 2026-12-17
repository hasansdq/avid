import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { str, bad } from "@/lib/api-helpers";
import { resolveHomepageBackground } from "@/lib/homepage-background";

/**
 * GET /api/admin/homepage-background — سبک فعلی پس‌زمینه‌ی صفحه‌ی اول
 * PUT /api/admin/homepage-background — { style } — سوئیچ سبک پس‌زمینه
 *   (atomic-lattice = اتمی مشبک · tech-1 = تکنولوژی ۱)
 * در رندر بعدی صفحه‌ی اصلی اعمال می‌شود.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const row = await db.siteSettings.findUnique({
      where: { id: "main" },
      select: { homepageBackground: true },
    });
    const style = resolveHomepageBackground(row?.homepageBackground);
    return NextResponse.json({ style }, NO_STORE);
  } catch (error) {
    console.error("homepage-background GET error:", error);
    return NextResponse.json(
      { error: "خطا در خواندن پس‌زمینه‌ی صفحه‌ی اول." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const requested = str(body.style);
    const style = resolveHomepageBackground(requested);
    // مقدار نامعتبر هرگز بی‌صدا به پیش‌فرض فروکاسته نمی‌شود — خطای صریح
    if (style !== requested) return bad("سبک پس‌زمینه انتخاب‌شده معتبر نیست.");

    await db.siteSettings.update({
      where: { id: "main" },
      data: { homepageBackground: style },
    });

    return NextResponse.json({ ok: true, style }, NO_STORE);
  } catch (error) {
    console.error("homepage-background PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی پس‌زمینه‌ی صفحه‌ی اول." },
      { status: 500 }
    );
  }
}
