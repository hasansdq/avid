import { promoCodeUsable } from "@/lib/promo-code-validity";
import { db } from "@/lib/db";
import { str, int, bool } from "@/lib/api-helpers";
import {
  PROMO_DESKTOP_HEIGHT_MIN,
  PROMO_DESKTOP_HEIGHT_MAX,
  PROMO_MOBILE_HEIGHT_MIN,
  PROMO_MOBILE_HEIGHT_MAX,
  PROMO_IMAGE_WIDTH_MIN,
  PROMO_IMAGE_WIDTH_MAX,
  PROMO_IMAGE_HEIGHT_MIN,
  PROMO_IMAGE_HEIGHT_MAX,
  PROMO_MOBILE_IMAGE_WIDTH_MIN,
  PROMO_MOBILE_IMAGE_WIDTH_MAX,
  PROMO_MOBILE_IMAGE_HEIGHT_MIN,
  PROMO_MOBILE_IMAGE_HEIGHT_MAX,
  PROMO_IMAGE_SCALE_MIN,
  PROMO_IMAGE_SCALE_MAX,
  PROMO_IMAGE_FITS,
  PROMO_TEXT_SIZE_MIN,
  PROMO_TEXT_SIZE_MAX,
  PROMO_PAGES,
  isValidHexColor,
  type PromoImageFit,
  type PromoPageKey,
} from "@/lib/promo-banner";

/** اعتبارسنجی مشترک فرم کمپین بنر تخفیف (API ایجاد/ویرایش) — client-safe نیست (db) */

export interface PromoBannerInput {
  title: string;
  description: string;
  mobileTitle: string;
  discountCodeId: string | null;
  linkUrl: string;
  imageUrl: string;
  desktopHeight: number;
  mobileHeight: number;
  desktopImageWidth: number;
  desktopImageHeight: number;
  mobileImageWidth: number;
  mobileImageHeight: number;
  imageFit: PromoImageFit;
  imageScale: number;
  bgColor: string;
  textColor: string;
  accentColor: string;
  timerColor: string;
  animation: boolean;
  dismissible: boolean;
  collapseOnScroll: boolean;
  scrollThreshold: number;
  secondsMode: string;
  animationStyle: string;
  animationIntensity: number;
  imagePosition: string;
  fontKey: string;
  titleSize: number;
  descSize: number;
  mobileTitleSize: number;
  codeSize: number;
  timerSize: number;
  startsAt: Date;
  endsAt: Date;
  pages: PromoPageKey[];
  published: boolean;
}

/**
 * اعتبارسنجی مشترک فرم کمپین (ایجاد/ویرایش) — پیام فارسی یا ورودی سالم.
 * زمان‌ها از کلاینت به‌صورت ISO UTC می‌آیند (تبدیل جلالی/تهران سمت کلاینت).
 */
export async function parseBanner(
  body: Record<string, unknown> | null
): Promise<PromoBannerInput | string> {
  if (!body) return "بدنه درخواست نامعتبر است.";

  const title = str(body.title);
  if (title.length < 2 || title.length > 90)
    return "عنوان جشنواره باید بین ۲ تا ۹۰ نویسه باشد.";

  const description = str(body.description);
  if (description.length > 160)
    return "توضیح کوتاه حداکثر ۱۶۰ نویسه می‌تواند باشد.";

  const mobileTitle = str(body.mobileTitle);
  if (mobileTitle.length > 50)
    return "عنوان کوتاه موبایل حداکثر ۵۰ نویسه می‌تواند باشد.";

  // کد تخفیف متصل (اختیاری) — باید موجود باشد
  let discountCodeId: string | null = null;
  let linkedCode: (import("@/lib/promo-code-validity").PromoCodeValidity & { id: string }) | null = null;
  const rawCodeId = str(body.discountCodeId);
  if (rawCodeId) {
    const code = await db.discountCode.findUnique({
      where: { id: rawCodeId },
      select: { id: true, active: true, expiresAt: true, maxUses: true, usedCount: true, value: true, valueType: true },
    });
    if (!code) return "کد تخفیف انتخاب‌شده پیدا نشد.";
    discountCodeId = code.id;
    linkedCode = code;
  }

  const linkUrl = str(body.linkUrl);
  if (linkUrl && linkUrl.length > 500)
    return "لینک حداکثر ۵۰۰ نویسه می‌تواند باشد.";
  if (linkUrl && !/^(https?:\/\/|\/(?![\/\\]))/i.test(linkUrl))
    return "لینک باید با http/https شروع شود یا مسیر داخلی سایت باشد.";

  const imageUrl = str(body.imageUrl);
  if (imageUrl.length > 500) return "آدرس تصویر حداکثر ۵۰۰ نویسه است.";

  const clamp = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, v));

  const desktopHeight = clamp(int(body.desktopHeight, 48), PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX);
  const mobileHeight = clamp(int(body.mobileHeight, 64), PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX);

  // — باکس تصویر: عرض/ارتفاع مستقل دسکتاپ + باکس اختیاری موبایل —
  const desktopImageWidth = clamp(int(body.desktopImageWidth, 160), PROMO_IMAGE_WIDTH_MIN, PROMO_IMAGE_WIDTH_MAX);
  // ارتفاع باکس دسکتاپ هرگز از ارتفاع خود بنر بیشتر نمی‌شود (با حاشیه‌ی امن)
  const desktopImageHeight = clamp(
    int(body.desktopImageHeight, Math.max(PROMO_IMAGE_HEIGHT_MIN, desktopHeight - 12)),
    PROMO_IMAGE_HEIGHT_MIN,
    Math.min(PROMO_IMAGE_HEIGHT_MAX, desktopHeight - 4),
  );
  // موبایل: ۰/۰ = بدون تصویر (رفتار پیش‌فرض)؛ هر دو بعد باید مثبت باشند تا نمایش داده شود
  const mobileImageWidth = clamp(int(body.mobileImageWidth, 0), 0, PROMO_MOBILE_IMAGE_WIDTH_MAX);
  const mobileImageHeight = clamp(int(body.mobileImageHeight, 0), 0, PROMO_MOBILE_IMAGE_HEIGHT_MAX);
  const imageFitRaw = str(body.imageFit);
  const imageFit: PromoImageFit = (PROMO_IMAGE_FITS as readonly string[]).includes(imageFitRaw)
    ? (imageFitRaw as PromoImageFit)
    : "cover";
  const imageScale = clamp(int(body.imageScale, 100), PROMO_IMAGE_SCALE_MIN, PROMO_IMAGE_SCALE_MAX);

  const colorFields: [keyof PromoBannerInput, unknown][] = [
    ["bgColor", body.bgColor],
    ["textColor", body.textColor],
    ["accentColor", body.accentColor],
    ["timerColor", body.timerColor],
  ];
  const colors: Partial<Record<string, string>> = {};
  for (const [field, raw] of colorFields) {
    const value = str(raw as string);
    if (!isValidHexColor(value))
      return "رنگ‌ها باید کد hex معتبر باشند (مثل #0b5138).";
    colors[field as string] = value.toLowerCase();
  }

  const fontKey = str(body.fontKey).slice(0, 60);

  const sizes: Pick<
    PromoBannerInput,
    "titleSize" | "descSize" | "mobileTitleSize" | "codeSize" | "timerSize"
  > = {
    titleSize: clamp(int(body.titleSize, 15), PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX),
    descSize: clamp(int(body.descSize, 12), PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX),
    mobileTitleSize: clamp(int(body.mobileTitleSize, 13), PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX),
    codeSize: clamp(int(body.codeSize, 13), PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX),
    timerSize: clamp(int(body.timerSize, 13), PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX),
  };

  // — زمان‌بندی — ISO قطعی UTC از کلاینت —
  const startsRaw = str(body.startsAt);
  const endsRaw = str(body.endsAt);
  if (!startsRaw || !endsRaw) return "زمان شروع و پایان الزامی است.";
  const startsAt = new Date(startsRaw);
  const endsAt = new Date(endsRaw);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()))
    return "تاریخ/ساعت واردشده معتبر نیست.";
  if (endsAt.getTime() <= startsAt.getTime())
    return "زمان پایان باید بعد از زمان شروع باشد.";
  if (endsAt.getTime() - startsAt.getTime() > 366 * 24 * 3600 * 1000)
    return "بازه‌ی کمپین حداکثر یک سال می‌تواند باشد.";

  if (linkedCode && bool(body.published, false) && endsAt > new Date()) {
    if (!promoCodeUsable(linkedCode, new Date())) return "کد تخفیف غیرفعال، منقضی یا تمام شده است.";
    if (linkedCode.expiresAt && endsAt > linkedCode.expiresAt) return "پایان کمپین نباید پس از انقضای کد تخفیف باشد.";
  }

  // — صفحات —
  const rawPages = body.pages;
  const validPages = new Set(PROMO_PAGES.map((p) => p.key as string));
  let pages: PromoPageKey[] = [];
  if (Array.isArray(rawPages)) {
    pages = [
      ...new Set(
        rawPages.filter(
          (p): p is PromoPageKey => typeof p === "string" && validPages.has(p)
        )
      ),
    ];
  }
  if (pages.length === 0) return "حداقل یک صفحه‌ی نمایش انتخاب کنید.";

  return {
    title,
    description,
    mobileTitle,
    discountCodeId,
    linkUrl,
    imageUrl,
    desktopHeight,
    mobileHeight,
    desktopImageWidth,
    desktopImageHeight,
    mobileImageWidth: mobileImageWidth < PROMO_MOBILE_IMAGE_WIDTH_MIN ? 0 : mobileImageWidth,
    mobileImageHeight: mobileImageHeight < PROMO_MOBILE_IMAGE_HEIGHT_MIN ? 0 : mobileImageHeight,
    imageFit,
    imageScale,
    bgColor: colors.bgColor!,
    textColor: colors.textColor!,
    accentColor: colors.accentColor!,
    timerColor: colors.timerColor!,
    animation: bool(body.animation, true),
    dismissible: bool(body.dismissible, true),
    collapseOnScroll: bool(body.collapseOnScroll, true),
    scrollThreshold: clamp(int(body.scrollThreshold, 80), 20, 600),
    secondsMode: ["always", "lastHour", "never"].includes(str(body.secondsMode)) ? str(body.secondsMode) : "always",
    animationStyle: ["confetti", "glow", "percent"].includes(str(body.animationStyle)) ? str(body.animationStyle) : "confetti",
    animationIntensity: clamp(int(body.animationIntensity, 50), 0, 100),
    imagePosition: ["center", "top", "bottom", "left", "right"].includes(str(body.imagePosition)) ? str(body.imagePosition) : "center",
    fontKey,
    ...sizes,
    startsAt,
    endsAt,
    pages,
    published: bool(body.published, false),
  };
}

