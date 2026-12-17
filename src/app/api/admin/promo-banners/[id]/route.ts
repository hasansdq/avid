import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { parsePromoPages, serializePromoPages, promoStatusOf, rangesOverlap } from "@/lib/promo-banner";
import { parseBanner } from "@/lib/promo-banner-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

function withMeta<T extends { pages: string; published: boolean; startsAt: Date; endsAt: Date }>(row: T) {
  return {
    ...row,
    pages: parsePromoPages(row.pages),
    status: promoStatusOf(row),
  };
}

/**
 * PUT /api/admin/promo-banners/[id] — ویرایش کامل کمپین
 * (همان اعتبارسنجی + تداخل زمان‌بندی با کمپین‌های دیگر)
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const data = await parseBanner(body);
    if (typeof data === "string") return bad(data);

    const existing = await db.promoBanner
      .findUnique({ where: { id } })
      .catch(() => null);
    if (!existing) return bad("کمپین پیدا نشد.", 404);

    if (data.published) {
      const others = await db.promoBanner.findMany({
        where: { published: true, id: { not: id } },
        select: { id: true, title: true, startsAt: true, endsAt: true, pages: true },
      });
      for (const other of others) {
        const otherPages = parsePromoPages(other.pages);
        const shared = data.pages.filter((p) => otherPages.includes(p));
        if (shared.length > 0 && rangesOverlap(data, other)) {
          return bad(
            `تداخل زمان‌بندی: کمپین «${other.title}» در همین بازه روی ${
              shared.length > 1 ? "صفحات مشترک" : "همین صفحه"
            } فعال است — هر صفحه در هر لحظه فقط یک بنر نشان می‌دهد.`
          );
        }
      }
    }

    const updated = await db.promoBanner.update({
      where: { id },
      data: { ...data, pages: serializePromoPages(data.pages) },
      include: {
        discountCode: { select: { id: true, code: true, value: true, valueType: true, active: true, expiresAt: true } },
      },
    });
    return NextResponse.json(withMeta(updated), NO_STORE);
  } catch (error) {
    console.error("promo-banners PUT error:", error);
    return NextResponse.json({ error: "خطا در ویرایش کمپین." }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/promo-banners/[id] — حذف کمپین
 * (پیوند کد تخفیف با SetNull قطع می‌شود؛ خود کد دست‌نخورده می‌ماند)
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const deleted = await db.promoBanner
      .delete({ where: { id } })
      .catch(() => null);
    if (!deleted) return bad("کمپین پیدا نشد.", 404);
    return NextResponse.json({ ok: true }, NO_STORE);
  } catch (error) {
    console.error("promo-banners DELETE error:", error);
    return NextResponse.json({ error: "خطا در حذف کمپین." }, { status: 500 });
  }
}
