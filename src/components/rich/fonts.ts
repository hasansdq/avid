/**
 * فهرست فونت‌های پایه‌ی مجاز سایت برای ویرایشگر غنی — بدون وابستگی به
 * دیتابیس (قابل استفاده در کلاینت). فونت‌های نصب‌شده‌ی اضافی از
 * /api/admin/fonts (در صورت دسترسی مدیر) به این فهرست اضافه می‌شوند.
 */

export interface RichFontOption {
  key: string;
  label: string;
  family: string;
  cssText?: string;
}

/** فونت‌های پیش‌فرض سایت (سلف‌هاست — بدون CDN) */
export const RICH_BASE_FONTS: RichFontOption[] = [
  { key: "vazirmatn", label: "وزیرمتن (پیش‌فرض)", family: "var(--font-vazir)" },
  { key: "iransans", label: "ایران‌سنس", family: "IRANSans" },
  { key: "iranyekan", label: "ایران‌یکان", family: "IRANYekanX" },
  { key: "shabnam", label: "شبنم", family: "Shabnam" },
  { key: "lalezar", label: "لاله‌زار (تزئینی)", family: "Lalezar" },
];
