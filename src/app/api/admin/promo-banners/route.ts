import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import {
  parsePromoPages,
  serializePromoPages,
  promoStatusOf,
  rangesOverlap,
} from "@/lib/promo-banner";
import { parseBanner } from "@/lib/promo-banner-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** شکل خروجی مدیریت: کمپین + کد متصل + صفحات parse‌شده + وضعیت */
function withMeta<T extends { pages: string; published: boolean; startsAt: Date; endsAt: Date }>(row: T) {
  return {
    ...row,
    pages: parsePromoPages(row.pages),
    status: promoStatusOf(row),
  };
}

/**
 * GET /api/admin/promo-banners — همه‌ی کمپین‌ها با وضعیت زمانی و کد متصل
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const rows = await db.promoBanner.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        discountCode: { select: { id: true, code: true, value: true, valueType: true, active: true, expiresAt: true } },
      },
    });
    return NextResponse.json(rows.map(withMeta), NO_STORE);
  } catch (error) {
    console.error("promo-banners GET error:", error);
    return NextResponse.json({ error: "خطا در دریافت کمپین‌ها." }, { status: 500 });
  }
}

/**
 * POST /api/admin/promo-banners — کمپین جدید.
 * تداخل زمان‌بندی برای صفحات مشترک با کمپین «منتشرشده‌ی» دیگر رد می‌شود.
 */
export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const data = await parseBanner(body);
    if (typeof data === "string") return bad(data);

    // — تداخل زمان‌بندی برای صفحات مشترک — فقط کمپین‌های منتشرشده —
    if (data.published) {
      const others = await db.promoBanner.findMany({
        where: { published: true },
        select: { id: true, title: true, startsAt: true, endsAt: true, pages: true },
      });
      for (const other of others) {
        const otherPages = parsePromoPages(other.pages);
        const shared = data.pages.filter((p) => otherPages.includes(p));
        if (shared.length > 0 && rangesOverlap(data, other)) {
          return bad(
            `تداخل زمان‌بندی: کمپین «${other.title}» در همین بازه روی ${shared.length > 1 ? "صفحات مشترک" : "همین صفحه"} فعال است — هر صفحه در هر لحظه فقط یک بنر نشان می‌دهد.`
          );
        }
      }
    }

    const created = await db.promoBanner.create({
      data: {
        ...data,
        pages: serializePromoPages(data.pages),
      },
      include: {
        discountCode: { select: { id: true, code: true, value: true, valueType: true, active: true, expiresAt: true } },
      },
    });
    return NextResponse.json(withMeta(created), { status: 201, ...NO_STORE });
  } catch (error) {
    console.error("promo-banners POST error:", error);
    return NextResponse.json({ error: "خطا در ایجاد کمپین." }, { status: 500 });
  }
}
