/**
 * «پس‌زمینه‌ی صفحه‌ی اول» — رجیستری سبک‌های پس‌زمینه‌ی تزئینی صفحه‌ی خانه.
 *
 * انتخاب سبک در ستون SiteSettings.homepageBackground ذخیره می‌شود و از
 * بخش «پس‌زمینه» در ماژول «مدیریت صفحه اول» پنل مدیر سوئیچ می‌شود.
 * المان‌های متحرک هر سبک فقط در دسکتاپ (≥1024px) فعال‌اند — در موبایل و
 * تبلت نسخه‌ی ایستای سبک نمایش داده می‌شود.
 */

export const HOMEPAGE_BACKGROUND_KEYS = ["atomic-lattice", "tech-1"] as const;

export type HomepageBackgroundKey = (typeof HOMEPAGE_BACKGROUND_KEYS)[number];

export interface HomepageBackgroundDef {
  key: HomepageBackgroundKey;
  /** عنوان نمایشی — همان نامی که مدیر در پنل می‌بیند */
  label: string;
  /** توضیح محتوا برای پنل مدیریت */
  description: string;
}

/** همه‌ی سبک‌های پس‌زمینه — به همین ترتیب در پنل نمایش داده می‌شوند */
export const HOMEPAGE_BACKGROUNDS: HomepageBackgroundDef[] = [
  {
    key: "atomic-lattice",
    label: "اتمی مشبک",
    description:
      "شبکه‌ی مشبک + هاله‌های نورانی، ذرات درخشان و نمادهای شناور تکنولوژی — سبک پیشین سایت",
  },
  {
    key: "tech-1",
    label: "تکنولوژی ۱",
    description:
      "مدارهای الکترونیکی با پالس‌های سیگنالِ گردنده، جریان‌های داده‌ی نزولی و گره‌های درخشان — الهام از پردازنده و شبکه",
  },
];

/** پیش‌فرض امن — همیشه «اتمی مشبک» */
export const DEFAULT_HOMEPAGE_BACKGROUND: HomepageBackgroundKey = "atomic-lattice";

/** اعتبارسنجی مقدار DB/ورودی — نامعتبر → پیش‌فرض */
export function resolveHomepageBackground(
  value: string | null | undefined
): HomepageBackgroundKey {
  if (
    typeof value === "string" &&
    (HOMEPAGE_BACKGROUND_KEYS as readonly string[]).includes(value)
  ) {
    return value as HomepageBackgroundKey;
  }
  return DEFAULT_HOMEPAGE_BACKGROUND;
}
