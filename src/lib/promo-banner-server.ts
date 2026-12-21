import { db } from "@/lib/db";
import { parsePromoPages, promoStatusOf, type PromoPageKey } from "@/lib/promo-banner";

/** بنر فقط نمایش‌دهنده است؛ اعتبار کد از سیستم تخفیف خوانده می‌شود. */
import { promoCodeUsable } from "@/lib/promo-code-validity";

export interface ActivePromoBanner {
  id: string;
  title: string;
  description: string;
  mobileTitle: string;
  code: string | null;
  codePercent: number | null;
  codeAmount: number | null;
  linkUrl: string;
  imageUrl: string;
  desktopHeight: number;
  mobileHeight: number;
  desktopImageWidth: number;
  desktopImageHeight: number;
  mobileImageWidth: number;
  mobileImageHeight: number;
  imageFit: string;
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
  /** زمان پایان قطعی (میلی‌ثانیه از epoch) */
  endMs: number;
  /** لحظه‌ی مرجع سرور برای محاسبه‌ی مقاوم تایمر */
  serverNowMs: number;
}

/**
 * کمپین فعالِ این صفحه — در هر صفحه حداکثر یک بنر:
 * منتشرشده + در بازه‌ی زمانی + شامل صفحه؛ اگر چند کمپین فعال بود،
 * نزدیک‌ترین به پایان (فوریت بیشتر) انتخاب می‌شود.
 * null یعنی این صفحه الان بنر ندارد.
 */
export async function getActivePromoBanner(
  page: PromoPageKey
): Promise<ActivePromoBanner | null> {

  try {
    const rows = await db.promoBanner.findMany({
      where: { published: true },
      include: { discountCode: { select: { code: true, valueType: true, value: true, active: true, expiresAt: true, maxUses: true, usedCount: true } } },
    });

    const now = new Date();
    const candidates = rows.filter(
      (r) =>
        promoStatusOf(r, now) === "active" && parsePromoPages(r.pages).includes(page) &&
        (!r.discountCodeId || (!!r.discountCode && promoCodeUsable(r.discountCode, now)))
    );
    if (candidates.length === 0) return null;

    // نزدیک‌ترین به پایان — فوریت بالاتر
    candidates.sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime());
    const banner = candidates[0];

    return {
      id: banner.id,
      title: banner.title,
      description: banner.description,
      mobileTitle: banner.mobileTitle || banner.title,
      code: banner.discountCode?.code ?? null,
      codePercent:
        banner.discountCode?.valueType === "percent"
          ? banner.discountCode.value
          : null,
      codeAmount:
        banner.discountCode?.valueType === "amount"
          ? banner.discountCode.value
          : null,
      linkUrl: banner.linkUrl,
      imageUrl: banner.imageUrl,
      desktopHeight: banner.desktopHeight,
      mobileHeight: banner.mobileHeight,
      desktopImageWidth: banner.desktopImageWidth,
      desktopImageHeight: banner.desktopImageHeight,
      mobileImageWidth: banner.mobileImageWidth,
      mobileImageHeight: banner.mobileImageHeight,
      imageFit: banner.imageFit,
      imageScale: banner.imageScale,
      bgColor: banner.bgColor,
      textColor: banner.textColor,
      accentColor: banner.accentColor,
      timerColor: banner.timerColor,
      animation: banner.animation,
      dismissible: banner.dismissible,
      collapseOnScroll: banner.collapseOnScroll,
      scrollThreshold: banner.scrollThreshold,
      secondsMode: banner.secondsMode,
      animationStyle: banner.animationStyle,
      animationIntensity: banner.animationIntensity,
      imagePosition: banner.imagePosition,
      fontKey: banner.fontKey,
      titleSize: banner.titleSize,
      descSize: banner.descSize,
      mobileTitleSize: banner.mobileTitleSize,
      codeSize: banner.codeSize,
      timerSize: banner.timerSize,
      endMs: Math.min(banner.endsAt.getTime(), banner.discountCode?.expiresAt?.getTime() ?? Infinity),
      serverNowMs: now.getTime(),
    };
  } catch (error) {
    console.error("getActivePromoBanner error:", error);
    return null;
  }
}
