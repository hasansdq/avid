/* ————————————————— ویدئوی پس‌زمینه‌ی هیرو —————————————————
 *
 * تنظیمات و منطق مشترک «ویدئوی پس‌زمینه‌ی هیرو» بین صفحه‌ی اول سایت
 * (src/components/site/hero.tsx) و زیرمجموعه‌ی «ویدئوی پس‌زمینه» در
 * ماژول «مدیریت صفحه اول» پنل مدیر (homepage-module.tsx).
 *
 * ویدئو تمام پس‌زمینه‌ی بخش اول سایت را با object-cover می‌پوشاند،
 * خودکار/بی‌صدا/پیوسته پخش می‌شود و یک لایه‌ی Gradient Overlay ظریف
 * (قابل تنظیم از لحاظ رنگ و شفافیت) خوانایی متن‌ها و دکمه‌ها را
 * تضمین می‌کند.
 */

/** تنظیمات ویدئوی پس‌زمینه‌ی هیرو — مقادیر نرمال‌شده */
export interface HeroVideoConfig {
  /** فعال بودن ویدئوی پس‌زمینه */
  enabled: boolean;
  /** آدرس ویدئوی دسکتاپ/تبلت (≥۷۶۸px) — مسیر نسبی یا URL کامل */
  desktop: string;
  /** آدرس ویدئوی موبایل (<۷۶۸px) — خالی یعنی همان دسکتاپ */
  mobile: string;
  /** تصویر Poster — تا آماده‌شدن ویدئو نمایش داده می‌شود */
  poster: string;
  /** رنگ لایه‌ی Overlay — خالی "" یعنی «خودکار» (هماهنگ با تم سایت) */
  overlayColor: string;
  /** شفافیت لایه‌ی Overlay — درصد صحیح ۰ تا ۹۵ */
  overlayOpacity: number;
}

/** سقف و کف شفافیت لایه‌ی Overlay (درصد) */
export const HERO_VIDEO_OVERLAY_MIN = 0;
export const HERO_VIDEO_OVERLAY_MAX = 95;
/** پیش‌فرض شفافیت (درصد) */
export const HERO_VIDEO_OVERLAY_DEFAULT = 55;

/** محدودکردن شفافیت به بازه‌ی مجاز */
export function clampOverlayOpacity(v: number): number {
  if (!Number.isFinite(v)) return HERO_VIDEO_OVERLAY_DEFAULT;
  return Math.max(
    HERO_VIDEO_OVERLAY_MIN,
    Math.min(HERO_VIDEO_OVERLAY_MAX, Math.round(v))
  );
}

/** بریک‌پوینت موبایل — همان مرز md تیلویند (زیر ۷۶۸ پیکسل) */
export const HERO_VIDEO_MOBILE_QUERY = "(max-width: 767px)";

/**
 * خواندن و نرمال‌سازی تنظیمات ویدئوی هیرو از رکورد SiteSettings
 * (مقادیر null/نبودِ رکورد → پیش‌فرض‌های اسکیما).
 */
export function resolveHeroVideo(s: {
  heroVideoEnabled?: boolean | null;
  heroVideoDesktop?: string | null;
  heroVideoMobile?: string | null;
  heroVideoPoster?: string | null;
  heroVideoOverlayColor?: string | null;
  heroVideoOverlayOpacity?: number | null;
} | null): HeroVideoConfig {
  return {
    enabled: s?.heroVideoEnabled === true,
    desktop: (s?.heroVideoDesktop ?? "").trim(),
    mobile: (s?.heroVideoMobile ?? "").trim(),
    poster: (s?.heroVideoPoster ?? "").trim(),
    overlayColor: (s?.heroVideoOverlayColor ?? "").trim(),
    overlayOpacity: clampOverlayOpacity(s?.heroVideoOverlayOpacity ?? HERO_VIDEO_OVERLAY_DEFAULT),
  };
}

/**
 * انتخاب آدرس ویدئو بر اساس پلتفرم — موبایل ویدئوی خودش را می‌بیند و
 * در نبودش به ویدئوی دسکتاپ برمی‌گردد (و برعکس).
 */
export function heroVideoSource(config: HeroVideoConfig, isMobile: boolean): string {
  if (isMobile) return config.mobile || config.desktop;
  return config.desktop || config.mobile;
}

/* ————————————————— رنگ لایه‌ی Overlay ————————————————— */

/** تبدیل هکس (#rgb یا #rrggbb) به RGB — نامعتبر → null */
export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

/** نرمال‌سازی ورودی رنگ مدیر → #rrggbb کوچک یا "" (خودکار)؛ نامعتبر → null */
export function normalizeOverlayColor(input: string): string | null {
  const v = input.trim();
  if (!v) return ""; // خودکار
  const parsed = parseHexColor(v);
  if (!parsed) return null; // نامعتبر
  const hex =
    "#" +
    [parsed.r, parsed.g, parsed.b]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("");
  return hex;
}

/**
 * استایل background لایه‌ی Gradient Overlay — عمودی (از بالا به پایین
 * تیره‌تر می‌شود تا دکمه‌ها و متن پایین هیرو کاملاً خوانا بمانند).
 *
 *  • رنگ سفارشی (#rrggbb): گرادیان rgba با سه توقف — ۴۵٪ / ۶۰٪ / ۱۰۰٪
 *    از شفافیت انتخابی مدیر.
 *  • رنگ «خودکار» (رشته‌ی خالی): همان گرادیان با color-mix روی متغیر
 *    --background قالب — در تم روشن روشن و در تم تاریک تیره است و
 *    هویت بصری سایت حفظ می‌شود.
 */
export function heroVideoOverlayStyle(color: string, opacity: number): string {
  const a = clampOverlayOpacity(opacity) / 100;
  const stops: [number, number, number] = [0.45, 0.6, 1]; // سهم شفافیت در سه توقف
  const positions = ["0%", "52%", "100%"];

  const hex = parseHexColor(color);
  if (hex) {
    const rgb = `${hex.r}, ${hex.g}, ${hex.b}`;
    return `linear-gradient(180deg, ${positions
      .map((p, i) => `rgba(${rgb}, ${(a * stops[i]).toFixed(3)}) ${p}`)
      .join(", ")})`;
  }
  // خودکار — هماهنگ با تم سایت (روشن/تاریک) از طریق متغیر CSS
  return `linear-gradient(180deg, ${positions
    .map(
      (p, i) =>
        `color-mix(in srgb, var(--background) ${(a * stops[i] * 100).toFixed(1)}%, transparent) ${p}`
    )
    .join(", ")})`;
}
