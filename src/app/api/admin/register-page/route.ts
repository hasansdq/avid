import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import {
  findSiteTextSlot,
  siteTextMaxLen,
} from "@/lib/site-texts";
import { getPublicAvailability } from "@/lib/course-availability";
import { getPaymentSettings, isPaymentEnabled } from "@/lib/payment";
import { isRichSiteTextKey, parseRichText } from "@/lib/rich/rich-html";

/**
 * مدیریت صفحه‌ی ثبت‌نام در دوره‌ها (/register) — ماژول
 * «صفحه ثبت نام در دوره‌ها» در زیرمجموعه‌ی «مدیریت صفحات» پنل مدیر.
 *
 * GET: وضعیت فعلی — قفل + پیام قفل + متن‌های صفحه (جاری و پیش‌فرض).
 * PUT: ذخیره‌ی قفل/پیام قفل + متن‌های صفحه (upsert ردیف‌های SiteText).
 *
 * متن‌ها در همان رکوردهای SiteText ویرایشگر مدادی ذخیره می‌شوند تا
 * ویرایش با مدادِ روی سایت و ویرایش از پنل مدیر کاملاً هم‌معنا باشند:
 *  • registerPage.badge / title / description — سربرگ صفحه‌ی /register
 *  • enrollPage.title / description — تیتر و توضیح بالای فرم مراحل
 *    ثبت‌نام در صفحه‌ی «ثبت‌نام و پرداخت» (/enroll)؛ در تیتر، توکن {course}
 *    با نام دوره‌ی انتخاب‌شده جایگزین می‌شود
 *  • enrollTerms.title / body — مرحله‌ی «تایید قوانین» فرم پیش‌ثبت‌نام
 *    (در /register و صفحه‌ی اول مشترک است)
 * متن خالی = بازگشت به پیش‌فرض قطعه (text = null).
 */

/** کلیدهای متنِ قابل مدیریت این ماژول — به ترتیب نمایش در پنل */
const MANAGED_TEXT_KEYS = [
  "registerPage.badge",
  "registerPage.title",
  "registerPage.description",
  "enrollPage.title",
  "enrollPage.description",
  "enrollTerms.title",
  "enrollTerms.body",
] as const;

/** سقف طول پیام قفل صفحه‌ی ثبت‌نام */
const LOCK_MESSAGE_MAX_LEN = 300;

async function loadState() {
  const [settingsRow, textRows] = await Promise.all([
    db.siteSettings.findUnique({ where: { id: "main" } }),
    db.siteText.findMany({
      where: { key: { in: [...MANAGED_TEXT_KEYS] } },
    }),
  ]);

  const locked = settingsRow?.registerLocked ?? DEFAULT_SETTINGS.registerLocked;
  const lockMessage =
    settingsRow?.registerLockMessage?.trim() ||
    DEFAULT_SETTINGS.registerLockMessage;

  const rowsBykey = new Map(textRows.map((r) => [r.key, r]));

  const texts = MANAGED_TEXT_KEYS.map((key) => {
    const slot = findSiteTextSlot(key)!;
    return {
      key,
      label: slot.label,
      /** متن سفارشی مدیر؛ null = پیش‌فرض قطعه */
      text: rowsBykey.get(key)?.text ?? null,
      /** متن پیش‌فرض — برای placeholder و دکمه‌ی بازگردانی */
      default: slot.defaultText,
      /** متن بلندِ چندخطی (قوانین) — textarea بلندتر در پنل */
      longText: slot.longText === true,
    };
  });

  // — نمای کلی مسیر ثبت‌نام (برای نوار وضعیت ماژول) —
  // تعداد دوره‌های فهرست (/register) و تکمیل‌شده‌ها، وضعیت درگاه پرداخت و
  // یک دوره‌ی نمونه برای دکمه‌ی «مشاهده‌ی صفحه‌ی پرداخت» مدیر.
  const [availabilityMap, paymentSettings, sampleCourse, callItem] =
    await Promise.all([
      getPublicAvailability().catch(() => ({} as Record<string, { full: boolean }>)),
      getPaymentSettings().catch(() => null),
      db.course.findFirst({
        where: { published: true, finished: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        select: { title: true },
      }),
      // شماره‌ی تماس دکمه‌ی مرکزی منوی موبایل (ماژول «تنظیمات منوی موبایل»)؛
      // در نبود رکورد، پیش‌فرض = شماره‌ی تماس «تنظیمات سایت»
      db.mobileNavItem.findUnique({ where: { slot: "call" } }),
    ]);
  const publishedCourses = Object.keys(availabilityMap).length;
  const fullCourses = Object.values(availabilityMap).filter((a) => a.full).length;
  const paymentEnabled = paymentSettings ? isPaymentEnabled(paymentSettings) : false;

  return {
    locked,
    lockMessage,
    texts,
    overview: {
      publishedCourses,
      fullCourses,
      payment: {
        enabled: paymentEnabled,
        gateway: paymentEnabled ? paymentSettings!.gateway : "none",
      },
      sampleCourseTitle: sampleCourse?.title ?? null,
      /** شماره‌ی تماس پشتیبانی — دکمه‌ی مرکزی منوی پایین موبایل (tel:) */
      contactPhone: callItem?.href.startsWith("tel:")
        ? callItem.href.slice(4)
        : (settingsRow?.contactPhone ?? ""),
    },
  };
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    return NextResponse.json(await loadState());
  } catch (error) {
    console.error("register-page GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت تنظیمات صفحه‌ی ثبت‌نام." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = (await req.json().catch(() => null)) as
      | {
          locked?: unknown;
          lockMessage?: unknown;
          texts?: unknown;
        }
      | null;
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    // — قفل و پیام قفل — در SiteSettings ذخیره می‌شوند
    const locked =
      typeof body.locked === "boolean" ? body.locked : undefined;

    let lockMessage: string | undefined;
    if (typeof body.lockMessage === "string") {
      const t = body.lockMessage.trim();
      if (t.length > LOCK_MESSAGE_MAX_LEN) {
        return bad(
          `پیام قفل حداکثر ${LOCK_MESSAGE_MAX_LEN.toLocaleString("fa-IR")} نویسه می‌تواند باشد.`
        );
      }
      // خالی = پیش‌فرض («فعلا دوره جدیدی برای ثبت نام وجود ندارد»)
      lockMessage = t || DEFAULT_SETTINGS.registerLockMessage;
    }

    // — متن‌ها — فقط کلیدهای مجاز؛ متن خالی = بازگشت به پیش‌فرض (null)
    const textsInput =
      body.texts && typeof body.texts === "object"
        ? (body.texts as Record<string, unknown>)
        : null;

    const patches: { key: string; text: string | null }[] = [];
    if (textsInput) {
      for (const key of Object.keys(textsInput)) {
        if (!(MANAGED_TEXT_KEYS as readonly string[]).includes(key)) {
          return bad(`کلید متن «${key}» در این ماژول قابل مدیریت نیست.`);
        }
        const raw = textsInput[key];
        if (typeof raw !== "string") {
          return bad(`متن «${key}» باید رشته باشد.`);
        }
        const maxLen = siteTextMaxLen(key);
        // جایگاه‌های غنی (قوانین ثبت‌نام و…) — HTML پاک‌سازی‌شده
        if (isRichSiteTextKey(key)) {
          const parsed = parseRichText(raw, {
            field: `«${findSiteTextSlot(key)?.label ?? key}»`,
            max: maxLen,
          });
          if (!parsed.ok) return bad(parsed.error);
          patches.push({ key, text: parsed.value || null });
          continue;
        }
        const t = raw.trim();
        if (t.length > maxLen) {
          return bad(
            `متن «${findSiteTextSlot(key)?.label ?? key}» حداکثر ${maxLen.toLocaleString("fa-IR")} نویسه می‌تواند باشد.`
          );
        }
        patches.push({ key, text: t || null });
      }
    }

    // — ذخیره —
    const settingsData: {
      registerLocked?: boolean;
      registerLockMessage?: string;
    } = {};
    if (locked !== undefined) settingsData.registerLocked = locked;
    if (lockMessage !== undefined)
      settingsData.registerLockMessage = lockMessage;
    await db.$transaction(async (tx) => {
      if (Object.keys(settingsData).length > 0) {
        await tx.siteSettings.upsert({
          where: { id: "main" },
          create: settingsData,
          update: settingsData,
        });
      }

      for (const { key, text } of patches) {
        await tx.siteText.upsert({
          where: { key },
          update: { text },
          create: { key, text },
        });
      }
    });

    return NextResponse.json(await loadState());
  } catch (error) {
    console.error("register-page PUT error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره تنظیمات صفحه‌ی ثبت‌نام. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
