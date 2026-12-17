import { db } from "@/lib/db";
import { fontStackByKey } from "@/lib/fonts";
import { getActivePromoBanner } from "@/lib/promo-banner-server";
import { PromoBanner } from "@/components/site/promo-banner";
import type { PromoPageKey } from "@/lib/promo-banner";

/**
 * PromoBannerMount — پوسته‌ی سروری بنر تخفیف برای صفحات عمومی.
 *
 * کمپین فعالِ همین صفحه را می‌خواند (در هر صفحه حداکثر یک بنر؛ انقضای
 * کدهای کمپین‌های تمام‌شده هم پیش از خواندن جارو می‌شود) و اگر نبود،
 * هیچ چیزی رندر نمی‌شود — یعنی تا وقتی مدیر کمپینی منتشر نکرده،
 * قابلیت کاملاً خاموش است.
 *
 * نکته: فونت کمپین روی کلاینت تزریق نمی‌شود — قواعد @font-face فونت‌های
 * نصب‌شده توسط FontLoader سایت از قبل در صفحه حاضرند؛ این‌جا فقط مقدار
 * font-family ساخته و پاس داده می‌شود.
 */
export async function PromoBannerMount({ page }: { page: PromoPageKey }) {
  const data = await getActivePromoBanner(page);
  if (!data) return null;

  let fontFamily = "";
  if (data.fontKey) {
    const fonts = await db.installedFont.findMany().catch(() => []);
    fontFamily = fontStackByKey(fonts, data.fontKey);
  }

  return <PromoBanner data={{ ...data, fontFamily }} />;
}
