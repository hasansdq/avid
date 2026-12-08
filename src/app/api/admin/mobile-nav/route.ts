import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { isSafePublicAssetUrl } from "@/lib/html-sanitize";
import {
  MOBILE_NAV_SLOTS,
  MOBILE_NAV_SLOT_COUNT,
  defaultMobileNavItems,
  mobileNavHrefKind,
  type MobileNavItemData,
} from "@/lib/mobile-nav";

/**
 * مدیریت «تنظیمات منوی موبایل» — ماژول زیرمجموعه‌ی «مدیریت صفحات» پنل مدیر.
 *
 * GET: آیتم‌های فعلی منو (در نبود رکوردها، پیش‌فرض‌ها ساخته و برگردانده می‌شوند).
 * PUT: ذخیره‌ی کامل پنج آیتم — متن، لینک، آیکون و جایگاه (جابجایی همه‌ی
 *      دکمه‌ها حتی دکمه‌ی وسط با جایگاه‌های ۰ تا ۴).
 *
 * قواعد اعتبارسنجی:
 *  • پنج آیتم با همان کلیدهای هویتی (slot) — کلیدها ثابت‌اند
 *  • جایگاه‌ها باید جایگشتی از ۰ تا ۴ باشند
 *  • متن دکمه: ۱ تا ۴۰ نویسه
 *  • لینک: مسیر داخلی (/…، بدون //)، لینک تماس (tel:… فقط رقم/+/فاصله/خط تیره)
 *    یا آدرس کامل http(s)؛ فقط آیتم «تماس» می‌تواند خالی باشد
 *  • آیکون: کلید رجیستری یا آدرس امن فایل (مسیر محلی/https از آپلودر سایت)
 */

export const dynamic = "force-dynamic";

const LABEL_MAX = 40;
const HREF_MAX = 300;
const ICON_MAX = 300;
const TEL_RE = /^tel:[\d+\-\s]{3,22}$/;

/** یک آیتم ورودی PUT */
interface ItemInput {
  slot: string;
  label: string;
  href: string;
  icon: string;
  sortOrder: number;
}

/** وضعیت فعلی — در نبود رکورد، پیش‌فرض‌ها ساخته و ذخیره می‌شوند */
async function loadState() {
  const [rows, settings] = await Promise.all([
    db.mobileNavItem.findMany({ orderBy: { sortOrder: "asc" } }),
    db.siteSettings.findUnique({
      where: { id: "main" },
      select: { contactPhone: true },
    }),
  ]);
  if (rows.length === 0) {
    const defaults = defaultMobileNavItems(settings?.contactPhone ?? "");
    await db.$transaction(
      defaults.map((item) =>
        db.mobileNavItem.upsert({
          where: { slot: item.slot },
          create: item,
          update: {},
        })
      )
    );
    return { items: defaults };
  }
  return {
    items: rows.map((r) => ({
      slot: r.slot,
      label: r.label,
      href: r.href,
      icon: r.icon,
      sortOrder: r.sortOrder,
    })),
  };
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    return NextResponse.json(await loadState());
  } catch (error) {
    console.error("mobile-nav GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت تنظیمات منوی موبایل." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as
      | { items?: unknown }
      | null;
    if (!body || !Array.isArray(body.items)) {
      return bad("فهرست آیتم‌های منو ارسال نشده است.");
    }
    if (body.items.length !== MOBILE_NAV_SLOT_COUNT) {
      return bad(
        `منوی موبایل دقیقاً ${MOBILE_NAV_SLOT_COUNT.toLocaleString("fa-IR")} دکمه دارد.`
      );
    }

    const parsed: ItemInput[] = [];
    const seenSlots = new Set<string>();
    const seenOrders = new Set<number>();

    for (const raw of body.items) {
      if (typeof raw !== "object" || raw === null) {
        return bad("ساختار آیتم‌های منو نامعتبر است.");
      }
      const item = raw as Record<string, unknown>;

      const slot = typeof item.slot === "string" ? item.slot : "";
      if (!(MOBILE_NAV_SLOTS as readonly string[]).includes(slot)) {
        return bad("کلید آیتم منو نامعتبر است.");
      }
      if (seenSlots.has(slot)) return bad("کلید آیتم‌های منو تکراری است.");
      seenSlots.add(slot);

      const label = typeof item.label === "string" ? item.label.trim() : "";
      if (label.length < 1 || label.length > LABEL_MAX) {
        return bad(
          `متن دکمه باید ۱ تا ${LABEL_MAX.toLocaleString("fa-IR")} نویسه باشد.`
        );
      }

      const href = typeof item.href === "string" ? item.href.trim() : "";
      if (href.length > HREF_MAX) {
        return bad("آدرس دکمه بیش از حد مجاز طولانی است.");
      }
      if (href === "") {
        // فقط آیتم تماس می‌تواند بدون شماره باشد (دکمه مخفی می‌شود)
        if (slot !== "call") {
          return bad("آدرس دکمه نمی‌تواند خالی باشد.");
        }
      } else {
        const kind = mobileNavHrefKind(href);
        if (kind === "tel") {
          if (!TEL_RE.test(href)) {
            return bad("شماره‌ی تماس معتبر نیست (مثال: tel:02191004400).");
          }
        } else if (kind === "internal") {
          if (!href.startsWith("/") || href.startsWith("//")) {
            return bad("مسیر داخلی دکمه معتبر نیست.");
          }
        } else if (kind === "external") {
          try {
            const u = new URL(href);
            if (!u.hostname || u.username || u.password) throw new Error();
          } catch {
            return bad("آدرس خارجی دکمه معتبر نیست.");
          }
        } else {
          return bad("آدرس دکمه معتبر نیست.");
        }
      }

      const icon = typeof item.icon === "string" ? item.icon.trim() : "";
      if (icon.length < 1 || icon.length > ICON_MAX) {
        return bad("آیکون دکمه انتخاب نشده است.");
      }
      // آیکون: کلید رجیستری (حروف/رقم انگلیسی) یا آدرس امن فایل
      if (!/^[A-Za-z0-9_]+$/.test(icon) && !isSafePublicAssetUrl(icon)) {
        return bad("آیکون دکمه معتبر نیست.");
      }

      const sortOrder =
        typeof item.sortOrder === "number"
          ? Math.round(item.sortOrder)
          : Number.NaN;
      if (
        !Number.isInteger(sortOrder) ||
        sortOrder < 0 ||
        sortOrder >= MOBILE_NAV_SLOT_COUNT
      ) {
        return bad("جایگاه دکمه معتبر نیست.");
      }
      if (seenOrders.has(sortOrder)) {
        return bad("جایگاه دو دکمه نباید یکی باشد — ترتیب را اصلاح کنید.");
      }
      seenOrders.add(sortOrder);

      parsed.push({
        slot,
        label,
        // نرمال‌سازی شماره‌ی تماس: حذف فاصله/خط تیره
        href: href.startsWith("tel:")
          ? "tel:" + href.slice(4).replace(/[\s-]/g, "")
          : href,
        icon,
        sortOrder,
      });
    }

    // همه‌ی کلیدها باید حاضر باشند
    for (const slot of MOBILE_NAV_SLOTS) {
      if (!seenSlots.has(slot)) return bad("یکی از دکمه‌های منو ارسال نشده است.");
    }

    await db.$transaction(
      parsed.map((item) =>
        db.mobileNavItem.upsert({
          where: { slot: item.slot },
          create: item,
          update: {
            label: item.label,
            href: item.href,
            icon: item.icon,
            sortOrder: item.sortOrder,
          },
        })
      )
    );

    return NextResponse.json(await loadState());
  } catch (error) {
    console.error("mobile-nav PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره تنظیمات منوی موبایل. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
