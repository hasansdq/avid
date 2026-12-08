import {
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  CircleHelp,
  Clock,
  Code,
  FileQuestion,
  Film,
  Gamepad2,
  GraduationCap,
  Headphones,
  Heart,
  House,
  Images,
  MessageCircle,
  Newspaper,
  Palette,
  PenTool,
  Phone,
  PhoneCall,
  Play,
  Settings,
  Shapes,
  ShoppingBag,
  Sparkles,
  Star,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { db } from "@/lib/db";

/**
 * منوی پایین موبایل (Curved Bottom Navigation) — داده‌ها و آیکون‌های مشترک
 *
 * آیتم‌های منو در جدول MobileNavItem ذخیره می‌شوند و از ماژول
 * «تنظیمات منوی موبایل» (زیرمجموعه‌ی «مدیریت صفحات») قابل مدیریت‌اند:
 * متن، لینک، آیکون (کلید رجیستری یا SVG آپلودی) و جایگاه.
 * جایگاه سوم (sortOrder=2) در وسط منو به‌صورت دکمه‌ی برجسته‌ی دایره‌ای
 * در فرورفتگی منحنی نمایش داده می‌شود؛ همه‌ی دکمه‌ها — حتی دکمه‌ی وسط —
 * قابل جابجایی هستند.
 */

/** تعداد جایگاه‌های منو (۴ کناری + ۱ وسط) */
export const MOBILE_NAV_SLOT_COUNT = 5;

/** جایگاه وسط (دکمه‌ی برجسته در فرورفتگی منحنی) */
export const MOBILE_NAV_CENTER_ORDER = 2;

/** کلیدهای هویتی ثابت آیتم‌ها — ترتیب و متن/لینک/آیکون قابل ویرایش است */
export const MOBILE_NAV_SLOTS = [
  "home",
  "account",
  "call",
  "samples",
  "videos",
] as const;
export type MobileNavSlot = (typeof MOBILE_NAV_SLOTS)[number];

/** یک آیتم منوی موبایل — شکل عمومی (سمت سرور و کلاینت) */
export interface MobileNavItemData {
  slot: string;
  label: string;
  /** مسیر داخلی (/panel) | tel:… | https?://… | "" (فقط آیتم تماس بدون شماره) */
  href: string;
  /** کلید آیکون رجیستری یا آدرس SVG/تصویر آپلودی (شروع با / یا http) */
  icon: string;
  sortOrder: number;
}

/** مقادیر پیش‌فرض منو — پیش‌فرضِ نصب و پشتوانه‌ی خطای دیتابیس */
export function defaultMobileNavItems(
  contactPhone: string
): MobileNavItemData[] {
  const tel = contactPhone.replace(/[^\d+]/g, "");
  return [
    { slot: "home", label: "خانه", href: "/", icon: "House", sortOrder: 0 },
    {
      slot: "account",
      label: "حساب کاربری",
      href: "/panel",
      icon: "User",
      sortOrder: 1,
    },
    {
      slot: "call",
      label: "تماس با پشتیبانی",
      href: tel ? `tel:${tel}` : "",
      icon: "PhoneCall",
      sortOrder: 2,
    },
    {
      slot: "samples",
      label: "نمونه سوال",
      href: "/samples",
      icon: "FileQuestion",
      sortOrder: 3,
    },
    {
      slot: "videos",
      label: "ویدئوها",
      href: "/videos",
      icon: "Film",
      sortOrder: 4,
    },
  ];
}

/**
 * خواندن آیتم‌های منو برای رندر عمومی — مرتب بر اساس جایگاه.
 * اگر هنوز رکوردی ثبت نشده (نصب تازه)، مقادیر پیش‌فرض با شماره‌ی تماسِ
 * «تنظیمات سایت» برگردانده می‌شوند (بدون نوشتن در دیتابیس؛ رکوردها با
 * اولین بازدید مدیر از ماژول «تنظیمات منوی موبایل» ساخته می‌شوند).
 */
export async function getMobileNavItems(
  contactPhone: string
): Promise<MobileNavItemData[]> {
  try {
    const rows = await db.mobileNavItem.findMany({
      orderBy: { sortOrder: "asc" },
    });
    if (rows.length === 0) return defaultMobileNavItems(contactPhone);
    return rows.map((r) => ({
      slot: r.slot,
      label: r.label,
      href: r.href,
      icon: r.icon,
      sortOrder: r.sortOrder,
    }));
  } catch {
    return defaultMobileNavItems(contactPhone);
  }
}

/** آیا آیکون این آیتم، آدرس فایل (SVG/تصویر آپلودی) است نه کلید رجیستری؟ */
export function mobileNavIconIsUrl(icon: string): boolean {
  return icon.startsWith("/") || /^https?:\/\//i.test(icon);
}

/* ————————————————— رجیستری آیکون‌ها ————————————————— */

/** آیکون‌های آماده‌ی قابل انتخاب برای دکمه‌های منو (از مجموعه‌ی lucide) */
export const MOBILE_NAV_ICONS = {
  House,
  User,
  Users,
  PhoneCall,
  Phone,
  FileQuestion,
  Film,
  GraduationCap,
  BookOpen,
  MessageCircle,
  ShoppingBag,
  Bot,
  Code,
  Gamepad2,
  Palette,
  Wallet,
  Heart,
  Star,
  Bell,
  CalendarDays,
  Clock,
  Play,
  CircleHelp,
  Settings,
  Newspaper,
  Images,
  Headphones,
  PenTool,
  Sparkles,
  Shapes,
} as const;

export type MobileNavIconName = keyof typeof MOBILE_NAV_ICONS;

/** کلید → کامپوننت آیکون؛ کلید ناشناخته = آیکون خانه */
export function getMobileNavIcon(name: string): LucideIcon {
  return (
    (MOBILE_NAV_ICONS as Record<string, LucideIcon | undefined>)[name] ??
    House
  );
}

/** گزینه‌های انتخاب آیکون برای پنل مدیر — کلید + برچسب فارسی */
export const MOBILE_NAV_ICON_OPTIONS: { value: string; label: string }[] = [
  { value: "House", label: "خانه" },
  { value: "User", label: "کاربر" },
  { value: "Users", label: "گروه کاربران" },
  { value: "PhoneCall", label: "تماس تلفنی" },
  { value: "Phone", label: "تلفن" },
  { value: "FileQuestion", label: "نمونه سوال" },
  { value: "Film", label: "ویدئو" },
  { value: "GraduationCap", label: "آموزش" },
  { value: "BookOpen", label: "کتاب" },
  { value: "MessageCircle", label: "گفتگو" },
  { value: "ShoppingBag", label: "فروشگاه" },
  { value: "Bot", label: "ربات" },
  { value: "Code", label: "کدنویسی" },
  { value: "Gamepad2", label: "بازی" },
  { value: "Palette", label: "طراحی" },
  { value: "Wallet", label: "کیف پول" },
  { value: "Heart", label: "علاقه‌مندی" },
  { value: "Star", label: "ستاره" },
  { value: "Bell", label: "اعلان" },
  { value: "CalendarDays", label: "تقویم" },
  { value: "Clock", label: "ساعت" },
  { value: "Play", label: "پخش" },
  { value: "CircleHelp", label: "راهنما" },
  { value: "Settings", label: "تنظیمات" },
  { value: "Newspaper", label: "اخبار" },
  { value: "Images", label: "گالری" },
  { value: "Headphones", label: "پشتیبانی" },
  { value: "PenTool", label: "قلم" },
  { value: "Sparkles", label: "درخشش" },
  { value: "Shapes", label: "شکل‌ها" },
];

/** نوع لینک آیتم — برای رندر و اعتبارسنجی */
export function mobileNavHrefKind(
  href: string
): "internal" | "tel" | "external" | "empty" {
  const t = href.trim();
  if (!t) return "empty";
  if (t.startsWith("tel:")) return "tel";
  if (/^https?:\/\//i.test(t)) return "external";
  return "internal";
}
