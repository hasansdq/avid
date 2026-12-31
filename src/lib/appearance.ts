/**
 * مدیریت ظاهر سایت — کتابخانه‌ی مرکزی
 * ------------------------------------------------------------------
 * پیکربندی ظاهر (رنگ‌ها، سایدبار، دکمه‌ها، فرم‌ها) به‌صورت یک سند JSON
 * در SiteSettings.appearanceConfig ذخیره می‌شود. این ماژول هم سمت سرور
 * (تزریق CSS در layout) و هم سمت کلاینت (پیش‌نمایش زنده) استفاده می‌شود؛
 * پس نباید وابستگی سمت-سرور (prisma و…) داشته باشد.
 *
 * ساختار رنگ‌ها: ماتریس حالت (روشن/تیره) × دستگاه (موبایل/تبلت/دسکتاپ)
 * که هر خانه یک مجموعه‌ی کامل رنگ دارد و در CSS به‌صورت media query
 * تفکیک می‌شود.
 */

export type ThemeMode = "light" | "dark";
export type DeviceKey = "mobile" | "tablet" | "desktop";

export const THEME_MODES: ThemeMode[] = ["light", "dark"];
export const DEVICE_KEYS: DeviceKey[] = ["mobile", "tablet", "desktop"];

export const DEVICE_LABELS: Record<DeviceKey, string> = {
  mobile: "موبایل",
  tablet: "تبلت",
  desktop: "دسکتاپ",
};

export const MODE_LABELS: Record<ThemeMode, string> = {
  light: "روشن",
  dark: "تیره",
};

/** یک مجموعه‌ی رنگ کامل برای یک ترکیب حالت×دستگاه */
export interface ColorSet {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  heading: string;
  icon: string;
  border: string;
}

export type ColorMatrix = Record<ThemeMode, Record<DeviceKey, ColorSet>>;

export type IconStyle = "plain" | "rounded" | "circle" | "filled";

export interface SidebarConfig {
  widthDesktop: number;
  widthTablet: number;
  drawerWidthMobile: number;
  bgLight: string;
  bgDark: string;
  opacityLight: number;
  opacityDark: number;
  blur: number;
  iconSizeMobile: number;
  iconSizeTablet: number;
  iconSizeDesktop: number;
  iconStyle: IconStyle;
  itemRadius: number;
}

export interface MenuGroup {
  key: string;
  label: string;
  iconKey: string;
  items: string[];
}

export interface MenuConfig {
  groups: MenuGroup[];
  /** ترتیب آیتم‌های مستقل (خارج از گروه‌ها) — از بالا به پایین */
  standaloneOrder: string[];
  /** آیکون اختصاصی هر ماژول — کلید ماژول → کلید آیکون */
  icons: Record<string, string>;
}

export interface ButtonColorSet {
  bg: string;
  bgDark: string;
  fg: string;
  fgDark: string;
  gradient: boolean;
  gradientTo: string;
  gradientToDark: string;
}

export type ButtonShadow = "none" | "sm" | "md" | "lg" | "glow";
export type LoadingStyle = "spinner" | "dots" | "bar";

export interface ButtonConfig {
  radius: number;
  heightMobile: number;
  heightTablet: number;
  heightDesktop: number;
  fontSize: number;
  fontWeight: number;
  iconSize: number;
  iconPosition: "start" | "end";
  primary: ButtonColorSet;
  secondary: ButtonColorSet;
  secondaryOpacityLight: number;
  secondaryOpacityDark: number;
  glass: boolean;
  glassOpacity: number;
  shadow: ButtonShadow;
  border: boolean;
  borderColor: string;
  hoverBrightness: number;
  hoverScale: number;
  hoverGlow: boolean;
  activeScale: number;
  focusRingColor: string;
  focusRingWidth: number;
  disabledOpacity: number;
  loadingStyle: LoadingStyle;
}

export type ErrorStyle = "border" | "filled" | "border-text";

export interface FormConfig {
  radius: number;
  heightMobile: number;
  heightTablet: number;
  heightDesktop: number;
  spacing: number;
  bgLight: string;
  bgDark: string;
  bgOpacity: number;
  borderLight: string;
  borderDark: string;
  focusBorderColor: string;
  focusRingColor: string;
  labelColor: string;
  labelColorDark: string;
  labelSize: number;
  placeholderColor: string;
  placeholderColorDark: string;
  errorColor: string;
  errorStyle: ErrorStyle;
  checkboxColor: string;
  radioColor: string;
  switchColor: string;
  sliderColor: string;
  controlSize: number;
  currencyColor: string;
  currencyWeight: number;
}

export interface AppearanceConfig {
  colors: ColorMatrix;
  sidebar: SidebarConfig;
  menu: MenuConfig;
  buttons: ButtonConfig;
  forms: FormConfig;
}

/* ================================================== */
/*  اعتبارسنجی رنگ و اعداد                            */
/* ================================================== */

/** فقط رنگ‌های معتبر CSS؛ ورودی آزاد به stylesheet راه پیدا نمی‌کند. */
export function isSafeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  if (v.length > 40) return fallback;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ||
      v === "transparent" || v === "currentColor") return v;
  const m = /^(rgb|rgba)\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?\)$/.exec(v);
  if (!m || m.slice(2, 5).some(n => Number(n) > 255)) return fallback;
  if (m[1] === "rgb" ? m[5] !== undefined : m[5] === undefined || Number(m[5]) > 1) return fallback;
  return v;
}

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function hexRgb(hex: string): [number, number, number] | null {
  if (isSafeColor(hex, "") === "") return null;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(hex.trim());
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (!hex.trim().startsWith("#")) return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6 && h.length !== 8) return null;
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** تبدیل رنگ به rgba با آلفای دلخواه — اگر ورودی hex نباشد خودش بازمی‌گردد */
export function alphaColor(color: string, alpha: number): string {
  const rgb = hexRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, Math.max(0, alpha))})`;
}

/** رنگ متضاد خوانا روی پس‌زمینه‌ی داده‌شده (سفید یا نزدیک‌سیاه) */
export function contrastText(color: string): string {
  const rgb = hexRgb(color);
  if (!rgb) return "#ffffff";
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.42 ? "#0a0f0d" : "#ffffff";
}

/* ================================================== */
/*  مقادیر پیش‌فرض — دقیقاً همان ظاهر فعلی سایت        */
/* ================================================== */

const LIGHT_COLORS: ColorSet = {
  primary: "#0d9488",
  accent: "#0f766e",
  background: "#f5faf8",
  surface: "#ffffff",
  text: "#0b1f1a",
  heading: "#0b1f1a",
  icon: "#0d9488",
  border: "rgba(11,31,26,0.10)",
};

const DARK_COLORS: ColorSet = {
  primary: "#14b8a6",
  accent: "#99f6e4",
  background: "#04080a",
  surface: "#0a1310",
  text: "#e9f5f2",
  heading: "#e9f5f2",
  icon: "#2dd4bf",
  border: "rgba(255,255,255,0.09)",
};

function colorMatrix(): ColorMatrix {
  const mk = (base: ColorSet) => ({
    mobile: { ...base },
    tablet: { ...base },
    desktop: { ...base },
  });
  return { light: mk(LIGHT_COLORS), dark: mk(DARK_COLORS) };
}

/** گروه‌های پیش‌فرض منو — همان ساختار فعلی سایدبار */
export const DEFAULT_MENU_GROUPS: MenuGroup[] = [
  {
    key: "course-management",
    label: "دوره‌ها و کلاس‌ها",
    iconKey: "graduation-cap",
    items: ["courses", "classes", "exams", "enrollments", "exercises"],
  },
  {
    key: "post-types",
    label: "پست تایپ‌ها",
    iconKey: "folder-open",
    items: ["videos", "samples", "certificates"],
  },
  {
    key: "users-signup",
    label: "مدیریت کاربران",
    iconKey: "book-user",
    items: ["users", "payments", "usersExcel"],
  },
  {
    key: "connections",
    label: "اتصالات",
    iconKey: "plug-zap",
    items: ["sms", "payment"],
  },
  {
    key: "pages",
    label: "مدیریت صفحات",
    iconKey: "panel-top",
    items: [
      "homepageSections",
      "headerFooter",
      "registerPage",
      "promoBanners",
      "mobileNav",
      "testimonials",
    ],
  },
];

/** آیتم‌های مستقلِ بالای منو — بقیه‌ی ماژول‌ها خودکار پایین منو می‌روند */
export const DEFAULT_STANDALONE_ORDER: string[] = ["dashboard", "stats"];

export function defaultAppearanceConfig(): AppearanceConfig {
  return {
    colors: colorMatrix(),
    sidebar: {
      widthDesktop: 256,
      widthTablet: 256,
      drawerWidthMobile: 288,
      bgLight: "#ffffff",
      bgDark: "#0a1310",
      opacityLight: 100,
      opacityDark: 100,
      blur: 0,
      iconSizeMobile: 18,
      iconSizeTablet: 18,
      iconSizeDesktop: 18,
      iconStyle: "plain",
      itemRadius: 12,
    },
    menu: {
      groups: DEFAULT_MENU_GROUPS.map((g) => ({ ...g, items: [...g.items] })),
      standaloneOrder: [...DEFAULT_STANDALONE_ORDER],
      icons: {},
    },
    buttons: {
      radius: 6,
      heightMobile: 36,
      heightTablet: 36,
      heightDesktop: 36,
      fontSize: 14,
      fontWeight: 500,
      iconSize: 16,
      iconPosition: "start",
      primary: {
        bg: "#0d9488",
        bgDark: "#14b8a6",
        fg: "#ffffff",
        fgDark: "#02201c",
        gradient: false,
        gradientTo: "#14b8a6",
        gradientToDark: "#2dd4bf",
      },
      secondary: {
        bg: "#0d9488",
        bgDark: "#ffffff",
        fg: "#134e4a",
        fgDark: "#e9f5f2",
        gradient: false,
        gradientTo: "#14b8a6",
        gradientToDark: "#2dd4bf",
      },
      secondaryOpacityLight: 8,
      secondaryOpacityDark: 6,
      glass: false,
      glassOpacity: 20,
      shadow: "sm",
      border: false,
      borderColor: "#0d9488",
      hoverBrightness: 110,
      hoverScale: 1,
      hoverGlow: false,
      activeScale: 0.98,
      focusRingColor: "rgba(13,148,136,0.5)",
      focusRingWidth: 3,
      disabledOpacity: 50,
      loadingStyle: "spinner",
    },
    forms: {
      radius: 6,
      heightMobile: 36,
      heightTablet: 36,
      heightDesktop: 36,
      spacing: 16,
      bgLight: "transparent",
      bgDark: "transparent",
      bgOpacity: 100,
      borderLight: "rgba(11,31,26,0.14)",
      borderDark: "rgba(255,255,255,0.14)",
      focusBorderColor: "#0d9488",
      focusRingColor: "rgba(13,148,136,0.5)",
      labelColor: "#0b1f1a",
      labelColorDark: "#e9f5f2",
      labelSize: 14,
      placeholderColor: "#55706a",
      placeholderColorDark: "#8fada7",
      errorColor: "#ef4444",
      errorStyle: "border",
      checkboxColor: "#0d9488",
      radioColor: "#0d9488",
      switchColor: "#0d9488",
      sliderColor: "#0d9488",
      controlSize: 16,
      currencyColor: "#0b1f1a",
      currencyWeight: 600,
    },
  };
}

/* ================================================== */
/*  تجزیه‌ی ایمن سند ذخیره‌شده                        */
/* ================================================== */

function parseColorSet(raw: unknown, base: ColorSet): ColorSet {
  if (!raw || typeof raw !== "object") return { ...base };
  const r = raw as Record<string, unknown>;
  return {
    primary: isSafeColor(r.primary, base.primary),
    accent: isSafeColor(r.accent, base.accent),
    background: isSafeColor(r.background, base.background),
    surface: isSafeColor(r.surface, base.surface),
    text: isSafeColor(r.text, base.text),
    heading: isSafeColor(r.heading, base.heading),
    icon: isSafeColor(r.icon, base.icon),
    border: isSafeColor(r.border, base.border),
  };
}

const ICON_STYLES: readonly IconStyle[] = ["plain", "rounded", "circle", "filled"];
const SHADOWS: readonly ButtonShadow[] = ["none", "sm", "md", "lg", "glow"];
const LOADING_STYLES: readonly LoadingStyle[] = ["spinner", "dots", "bar"];
const ERROR_STYLES: readonly ErrorStyle[] = ["border", "filled", "border-text"];

function parseButtonColors(raw: unknown, base: ButtonColorSet): ButtonColorSet {
  if (!raw || typeof raw !== "object") return { ...base };
  const r = raw as Record<string, unknown>;
  return {
    bg: isSafeColor(r.bg, base.bg),
    bgDark: isSafeColor(r.bgDark, base.bgDark),
    fg: isSafeColor(r.fg, base.fg),
    fgDark: isSafeColor(r.fgDark, base.fgDark),
    gradient: typeof r.gradient === "boolean" ? r.gradient : base.gradient,
    gradientTo: isSafeColor(r.gradientTo, base.gradientTo),
    gradientToDark: isSafeColor(r.gradientToDark, base.gradientToDark),
  };
}

function sanitizeKey(value: unknown): string {
  return typeof value === "string" ? value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) : "";
}

/** پارس کامل سند ظاهر — هر مقدار نامعتبر به پیش‌فرض برمی‌گردد */
export function parseAppearanceConfig(raw: unknown): AppearanceConfig {
  const d = defaultAppearanceConfig();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;

  /* —— رنگ‌ها —— */
  const colors = colorMatrix();
  const rc = r.colors as Record<string, Record<string, Record<string, unknown>>> | undefined;
  for (const mode of THEME_MODES) {
    for (const device of DEVICE_KEYS) {
      colors[mode][device] = parseColorSet(
        rc?.[mode]?.[device],
        d.colors[mode][device]
      );
    }
  }

  /* —— سایدبار —— */
  const rs = (r.sidebar ?? {}) as Record<string, unknown>;
  const sidebar: SidebarConfig = {
    widthDesktop: clampNum(rs.widthDesktop, 256, 180, 400),
    widthTablet: clampNum(rs.widthTablet, 256, 180, 400),
    drawerWidthMobile: clampNum(rs.drawerWidthMobile, 288, 220, 400),
    bgLight: isSafeColor(rs.bgLight, "#ffffff"),
    bgDark: isSafeColor(rs.bgDark, "#0a1310"),
    opacityLight: clampNum(rs.opacityLight, 100, 20, 100),
    opacityDark: clampNum(rs.opacityDark, 100, 20, 100),
    blur: clampNum(rs.blur, 0, 0, 24),
    iconSizeMobile: clampNum(rs.iconSizeMobile, 18, 12, 30),
    iconSizeTablet: clampNum(rs.iconSizeTablet, 18, 12, 30),
    iconSizeDesktop: clampNum(rs.iconSizeDesktop, 18, 12, 30),
    iconStyle: oneOf(rs.iconStyle, ICON_STYLES, "plain"),
    itemRadius: clampNum(rs.itemRadius, 12, 0, 24),
  };

  /* —— منو —— */
  const rm = (r.menu ?? {}) as Record<string, unknown>;
  const groups: MenuGroup[] = Array.isArray(rm.groups) ? [] : d.menu.groups;
  const used = new Set<string>();
  const iconKey = (value: unknown) => APPEARANCE_ICON_KEYS.find(k => k === value) ?? "";
  if (Array.isArray(rm.groups)) {
    for (const g of rm.groups.slice(0, 30)) {
      if (!g || typeof g !== "object") continue;
      const gr = g as Record<string, unknown>;
      const label =
        typeof gr.label === "string" ? gr.label.trim().slice(0, 60) : "";
      if (!label) continue;
      const items = Array.isArray(gr.items)
        ? gr.items
            .map((i) => sanitizeKey(i))
            .filter((i) => i && !used.has(i) && used.add(i))
            .slice(0, 40)
        : [];
      let key = sanitizeKey(gr.key) || `g-${groups.length + 1}`;
      while (groups.some(g => g.key === key)) key += "-1";
      groups.push({
        key,
        label,
        iconKey: iconKey(gr.iconKey),
        items,
      });
    }
  }
  const standaloneOrder = Array.isArray(rm.standaloneOrder)
    ? [...new Set(rm.standaloneOrder.map((i) => sanitizeKey(i)).filter(Boolean))].slice(0, 60)
    : [...DEFAULT_STANDALONE_ORDER];
  const icons: Record<string, string> = {};
  if (rm.icons && typeof rm.icons === "object") {
    for (const [k, v] of Object.entries(rm.icons as Record<string, unknown>).slice(0, 100)) {
      const key = sanitizeKey(k);
      if (key && !Object.hasOwn(Object.prototype, key) && iconKey(v)) icons[key] = iconKey(v);
    }
  }
  const menu: MenuConfig = { groups, standaloneOrder, icons };

  /* —— دکمه‌ها —— */
  const rb = (r.buttons ?? {}) as Record<string, unknown>;
  const buttons: ButtonConfig = {
    radius: clampNum(rb.radius, 6, 0, 28),
    heightMobile: clampNum(rb.heightMobile, 36, 28, 64),
    heightTablet: clampNum(rb.heightTablet, 36, 28, 64),
    heightDesktop: clampNum(rb.heightDesktop, 36, 28, 64),
    fontSize: clampNum(rb.fontSize, 14, 11, 22),
    fontWeight: clampNum(rb.fontWeight, 500, 300, 900),
    iconSize: clampNum(rb.iconSize, 16, 12, 26),
    iconPosition: oneOf(rb.iconPosition, ["start", "end"] as const, "start"),
    primary: parseButtonColors(rb.primary, d.buttons.primary),
    secondary: parseButtonColors(rb.secondary, d.buttons.secondary),
    secondaryOpacityLight: clampNum(rb.secondaryOpacityLight, 8, 0, 100),
    secondaryOpacityDark: clampNum(rb.secondaryOpacityDark, 6, 0, 100),
    glass: typeof rb.glass === "boolean" ? rb.glass : false,
    glassOpacity: clampNum(rb.glassOpacity, 20, 5, 100),
    shadow: oneOf(rb.shadow, SHADOWS, "sm"),
    border: typeof rb.border === "boolean" ? rb.border : false,
    borderColor: isSafeColor(rb.borderColor, "#0d9488"),
    hoverBrightness: clampNum(rb.hoverBrightness, 110, 80, 130),
    hoverScale: clampFloat(rb.hoverScale, 1, 0.95, 1.08),
    hoverGlow: typeof rb.hoverGlow === "boolean" ? rb.hoverGlow : false,
    activeScale: clampFloat(rb.activeScale, 0.98, 0.9, 1.02),
    focusRingColor: isSafeColor(rb.focusRingColor, "rgba(13,148,136,0.5)"),
    focusRingWidth: clampNum(rb.focusRingWidth, 3, 0, 8),
    disabledOpacity: clampNum(rb.disabledOpacity, 50, 20, 80),
    loadingStyle: oneOf(rb.loadingStyle, LOADING_STYLES, "spinner"),
  };

  /* —— فرم‌ها —— */
  const rf = (r.forms ?? {}) as Record<string, unknown>;
  const forms: FormConfig = {
    radius: clampNum(rf.radius, 6, 0, 24),
    heightMobile: clampNum(rf.heightMobile, 36, 28, 64),
    heightTablet: clampNum(rf.heightTablet, 36, 28, 64),
    heightDesktop: clampNum(rf.heightDesktop, 36, 28, 64),
    spacing: clampNum(rf.spacing, 16, 8, 40),
    bgLight: isSafeColor(rf.bgLight, "transparent"),
    bgDark: isSafeColor(rf.bgDark, "transparent"),
    bgOpacity: clampNum(rf.bgOpacity, 100, 10, 100),
    borderLight: isSafeColor(rf.borderLight, "rgba(11,31,26,0.14)"),
    borderDark: isSafeColor(rf.borderDark, "rgba(255,255,255,0.14)"),
    focusBorderColor: isSafeColor(rf.focusBorderColor, "#0d9488"),
    focusRingColor: isSafeColor(rf.focusRingColor, "rgba(13,148,136,0.5)"),
    labelColor: isSafeColor(rf.labelColor, "#0b1f1a"),
    labelColorDark: isSafeColor(rf.labelColorDark, "#e9f5f2"),
    labelSize: clampNum(rf.labelSize, 14, 11, 20),
    placeholderColor: isSafeColor(rf.placeholderColor, "#55706a"),
    placeholderColorDark: isSafeColor(rf.placeholderColorDark, "#8fada7"),
    errorColor: isSafeColor(rf.errorColor, "#ef4444"),
    errorStyle: oneOf(rf.errorStyle, ERROR_STYLES, "border"),
    checkboxColor: isSafeColor(rf.checkboxColor, "#0d9488"),
    radioColor: isSafeColor(rf.radioColor, "#0d9488"),
    switchColor: isSafeColor(rf.switchColor, "#0d9488"),
    sliderColor: isSafeColor(rf.sliderColor, "#0d9488"),
    controlSize: clampNum(rf.controlSize, 16, 12, 30),
    currencyColor: isSafeColor(rf.currencyColor, "#0b1f1a"),
    currencyWeight: clampNum(rf.currencyWeight, 600, 300, 900),
  };

  return { colors, sidebar, menu, buttons, forms };
}

/** پارس متن JSON ذخیره‌شده — در صورت خطا، پیش‌فرض */
export function parseAppearanceJson(text: string): AppearanceConfig {
  if (!text || !text.trim()) return defaultAppearanceConfig();
  try {
    return parseAppearanceConfig(JSON.parse(text));
  } catch {
    return defaultAppearanceConfig();
  }
}

/* ================================================== */
/*  سازنده‌ی CSS — تبدیل پیکربندی به stylesheet          */
/* ================================================== */

const SHADOW_VALUES: Record<ButtonShadow, string> = {
  none: "none",
  sm: "0 1px 3px rgba(0,0,0,0.12)",
  md: "0 4px 14px rgba(0,0,0,0.16)",
  lg: "0 10px 30px rgba(0,0,0,0.22)",
  glow: "0 0 0px rgba(0,0,0,0)",
};

function shadowValue(kind: ButtonShadow, primary: string): string {
  if (kind === "glow") return `0 0 18px ${alphaColor(primary, 0.45)}, 0 4px 14px rgba(0,0,0,0.14)`;
  return SHADOW_VALUES[kind];
}

/** متغیرهای یک ترکیب حالت×دستگاه (بدون کلاس/مدیا) */
function comboVars(cfg: AppearanceConfig, mode: ThemeMode, device: DeviceKey): string {
  const c = cfg.colors[mode][device];
  const dark = mode === "dark";
  const sb = cfg.sidebar;
  const bt = cfg.buttons;
  const fm = cfg.forms;

  const btnH = device === "mobile" ? bt.heightMobile : device === "tablet" ? bt.heightTablet : bt.heightDesktop;
  const inputH = device === "mobile" ? fm.heightMobile : device === "tablet" ? fm.heightTablet : fm.heightDesktop;
  const iconSize = device === "mobile" ? sb.iconSizeMobile : device === "tablet" ? sb.iconSizeTablet : sb.iconSizeDesktop;
  const sideW = device === "mobile" ? sb.drawerWidthMobile : device === "tablet" ? sb.widthTablet : sb.widthDesktop;
  const sideBg = alphaColor(dark ? sb.bgDark : sb.bgLight, (dark ? sb.opacityDark : sb.opacityLight) / 100);

  const primaryBg = dark ? bt.primary.bgDark : bt.primary.bg;
  const primaryFg = dark ? bt.primary.fgDark : bt.primary.fg;
  const gradTo = dark ? bt.primary.gradientToDark : bt.primary.gradientTo;
  const secondaryBg = alphaColor(
    dark ? bt.secondary.bgDark : bt.secondary.bg,
    (dark ? bt.secondaryOpacityDark : bt.secondaryOpacityLight) / 100
  );
  const secondaryFg = dark ? bt.secondary.fgDark : bt.secondary.fg;
  const inputBg = alphaColor(dark ? fm.bgDark : fm.bgLight, fm.bgOpacity / 100);
  const inputBorder = dark ? fm.borderDark : fm.borderLight;
  const labelC = dark ? fm.labelColorDark : fm.labelColor;
  const phC = dark ? fm.placeholderColorDark : fm.placeholderColor;

  const decl = [
    /* توکن‌های رنگی پایه (هماهنگ با shadcn) */
    `--primary:${c.primary}`,
    `--primary-foreground:${contrastText(c.primary)}`,
    `--secondary:${alphaColor(c.primary, dark ? 0.06 : 0.08)}`,
    `--secondary-foreground:${c.accent}`,
    `--muted:${alphaColor(c.text, dark ? 0.06 : 0.05)}`,
    `--muted-foreground:${alphaColor(c.text, dark ? 0.68 : 0.62)}`,
    `--accent:${alphaColor(c.accent, dark ? 0.12 : 0.1)}`,
    `--accent-foreground:${c.accent}`,
    `--background:${c.background}`,
    `--foreground:${c.text}`,
    `--card:${c.surface}`,
    `--card-foreground:${c.text}`,
    `--popover:${c.surface}`,
    `--popover-foreground:${c.text}`,
    `--dialog:${dark ? c.surface : c.surface}`,
    `--dialog-foreground:${c.text}`,
    `--border:${c.border}`,
    `--input:${inputBorder}`,
    `--ring:${c.primary}`,
    `--heading:${c.heading}`,
    `--icon:${c.icon}`,
    `--sidebar:${sideBg}`,
    `--sidebar-foreground:${c.text}`,
    `--sidebar-primary:${c.primary}`,
    `--sidebar-primary-foreground:${contrastText(c.primary)}`,
    `--sidebar-accent:${alphaColor(c.text, dark ? 0.06 : 0.05)}`,
    `--sidebar-accent-foreground:${c.text}`,
    `--sidebar-border:${c.border}`,
    `--sidebar-ring:${c.primary}`,
    /* هندسه‌ی سایدبار */
    `--sidebar-w:${sideW}px`,
    `--sidebar-w-mobile:${sb.drawerWidthMobile}px`,
    `--sidebar-blur:${sb.blur}px`,
    `--nav-icon-size:${iconSize}px`,
    `--nav-item-radius:${sb.itemRadius}px`,
    /* دکمه‌ها */
    `--btn-h:${btnH}px`,
    `--btn-r:${bt.radius}px`,
    `--btn-fs:${bt.fontSize}px`,
    `--btn-fw:${bt.fontWeight}`,
    `--btn-icon:${bt.iconSize}px`,
    `--btn-primary-bg:${bt.glass ? alphaColor(primaryBg, bt.glassOpacity / 100) : primaryBg}`,
    `--btn-primary-grad:${bt.primary.gradient ? `linear-gradient(135deg, ${primaryBg}, ${gradTo})` : "none"}`,
    `--btn-primary-fg:${primaryFg}`,
    `--btn-secondary-bg:${secondaryBg}`,
    `--btn-secondary-fg:${secondaryFg}`,
    `--btn-shadow:${shadowValue(bt.shadow, primaryBg)}`,
    `--btn-hover-glow:${bt.hoverGlow ? `0 0 20px ${alphaColor(primaryBg, 0.5)}` : shadowValue(bt.shadow, primaryBg)}`,
    `--btn-hover-b:${bt.hoverBrightness / 100}`,
    `--btn-hover-s:${bt.hoverScale}`,
    `--btn-active-s:${bt.activeScale}`,
    `--btn-focus-c:${bt.focusRingColor}`,
    `--btn-focus-w:${bt.focusRingWidth}px`,
    `--btn-disabled-o:${bt.disabledOpacity / 100}`,
    `--btn-border:${bt.border ? `1px solid ${bt.borderColor}` : "0 solid transparent"}`,
    `--btn-glass-blur:${bt.glass ? "blur(12px) saturate(1.5)" : "none"}`,
    /* فرم‌ها */
    `--input-h:${inputH}px`,
    `--input-r:${fm.radius}px`,
    `--field-gap:${fm.spacing}px`,
    `--input-bg:${inputBg}`,
    `--input-border-c:${inputBorder}`,
    `--input-focus-c:${fm.focusBorderColor}`,
    `--input-ring-c:${fm.focusRingColor}`,
    `--input-ring-w:3px`,
    `--label-c:${labelC}`,
    `--label-s:${fm.labelSize}px`,
    `--ph-c:${phC}`,
    `--err-c:${fm.errorColor}`,
    `--ctl-size:${fm.controlSize}px`,
    `--currency-c:${dark && fm.currencyColor === "#0b1f1a" ? c.text : fm.currencyColor}`,
    `--currency-fw:${fm.currencyWeight}`,
    `--chk-c:${fm.checkboxColor}`,
    `--radio-c:${fm.radioColor}`,
    `--switch-c:${fm.switchColor}`,
    `--slider-c:${fm.sliderColor}`,
    /* گرادیانت مشترک (دکمه‌های گرادیانی پنل) */
    `--grad-from:${primaryBg}`,
    `--grad-to:${gradTo}`,
  ];
  return decl.join(";");
}

/** قواعد مشترک کامپوننت‌ها — یک‌بار در انتهای stylesheet */
function componentRules(cfg: AppearanceConfig): string {
  const bt = cfg.buttons;
  const fm = cfg.forms;
  const glassRule = bt.glass
    ? `[data-slot=button][data-variant=default]{backdrop-filter:var(--btn-glass-blur);-webkit-backdrop-filter:var(--btn-glass-blur)}`
    : "";
  const hoverRule = bt.hoverGlow
    ? `[data-slot=button]:hover{box-shadow:var(--btn-hover-glow)}`
    : "";
  const errBg =
    fm.errorStyle === "filled"
      ? `[data-slot=input][aria-invalid=true],[data-slot=textarea][aria-invalid=true],[data-slot=select-trigger][aria-invalid=true]{background-color:${alphaColor(fm.errorColor, 0.08)}}`
      : "";

  const loading: Record<LoadingStyle, string> = {
    spinner: `[data-slot=button][data-loading=true]::after{content:"";width:1.05em;height:1.05em;border:2px solid var(--btn-primary-fg);border-top-color:transparent;border-radius:9999px;animation:avid-spin .7s linear infinite}@keyframes avid-spin{to{transform:rotate(360deg)}}`,
    dots: `[data-slot=button][data-loading=true]::after{content:"";width:1.4em;height:1em;background:radial-gradient(circle,var(--btn-primary-fg) 1.5px,transparent 1.6px) 0 50%/30% 100% repeat-x;animation:avid-dots 1s linear infinite}@keyframes avid-dots{50%{background-position-x:6px}}`,
    bar: `[data-slot=button][data-loading=true]::after{content:"";width:1.4em;height:2px;background:linear-gradient(90deg,transparent,var(--btn-primary-fg),transparent);animation:avid-bar 1s ease-in-out infinite}@keyframes avid-bar{50%{transform:scaleX(.4)}}`,
  };

  return [
    /* ————— عناوین: فقط وقتی رنگ صریح نداشته باشند (وگرradient نه) ————— */
    `:where(h1,h2,h3,h4):not(:where(.text-gradient,.text-shine,[class*="from-"])){color:var(--heading)}`,
    /* ————— آیکون‌های ناوبری مدیریت ————— */
    `[data-admin-sidebar] nav button{border-radius:var(--nav-item-radius)}`,
    `[data-nav-icon]{width:var(--nav-icon-size);height:var(--nav-icon-size);color:var(--icon)}`,
    `[data-nav-icon-style=rounded] [data-nav-icon]{background:${alphaColor(cfg.colors.light.desktop.icon, 0.12)};border-radius:6px;padding:2px}`,
    `[data-nav-icon-style=circle] [data-nav-icon]{background:${alphaColor(cfg.colors.light.desktop.icon, 0.12)};border-radius:9999px;padding:2px}`,
    `[data-nav-icon-style=filled] [data-nav-icon]{background:var(--icon);color:var(--sidebar);padding:2px;border-radius:6px}`,
    /* ————— دکمه‌ها ————— */
    `[data-slot=button]{border-radius:var(--btn-r);font-size:var(--btn-fs);border:var(--btn-border)}`,
    `[data-slot=button] > svg:only-of-type{order:${bt.iconPosition === "start" ? -1 : 1}}`,
    `[data-slot=button] svg{width:var(--btn-icon);height:var(--btn-icon)}`,
    `[data-slot=button][data-variant=default]{background-color:var(--btn-primary-bg);background-image:var(--btn-primary-grad);color:var(--btn-primary-fg);box-shadow:var(--btn-shadow)}`,
    `[data-slot=button][data-variant=secondary]{background-color:var(--btn-secondary-bg);background-image:none;color:var(--btn-secondary-fg);border:var(--btn-border)}`,
    glassRule,
    `[data-slot=button]:hover{filter:brightness(var(--btn-hover-b));transform:scale(var(--btn-hover-s))}`,
    hoverRule,
    `[data-slot=button]:active{transform:scale(var(--btn-active-s))}`,
    `[data-slot=button]:focus-visible{outline:var(--btn-focus-w) solid var(--btn-focus-c);outline-offset:1px}`,
    `[data-slot=button]:disabled{opacity:var(--btn-disabled-o)}`,
    `[data-slot=button][data-loading=true]{color:transparent!important;pointer-events:none}`,
    `[data-slot=button][data-loading=true] svg{opacity:0}`,
    `[data-slot=button][data-loading=true]{position:relative}`,
    loading[bt.loadingStyle],
    /* ————— فرم‌ها و ورودی‌ها ————— */
    `[data-slot=input]:not(textarea),[data-slot=select-trigger]{height:var(--input-h)}`,
    `[data-slot=input],[data-slot=textarea],[data-slot=select-trigger]{border-radius:var(--input-r);background-color:var(--input-bg);border-color:var(--input-border-c)}`,
    `[data-slot=input]::placeholder,[data-slot=textarea]::placeholder{color:var(--ph-c)}`,
    `[data-slot=label]{color:var(--label-c);font-size:var(--label-s);margin-bottom:calc(var(--field-gap) * 0.3)}`,
    `[data-slot=input]:focus-visible,[data-slot=textarea]:focus-visible,[data-slot=select-trigger]:focus-visible{border-color:var(--input-focus-c);box-shadow:0 0 0 var(--input-ring-w) var(--input-ring-c)}`,
    `[data-slot=input][aria-invalid=true],[data-slot=textarea][aria-invalid=true],[data-slot=select-trigger][aria-invalid=true]{border-color:var(--err-c)!important}`,
    fm.errorStyle === "border-text"
      ? `[data-slot=input][aria-invalid=true],[data-slot=textarea][aria-invalid=true]{color:var(--err-c)}`
      : "",
    errBg,
    /* کنترل‌های انتخابی — رنگ چک‌شده از توکن اختصاصی */
    `[data-slot=checkbox],[data-slot=radio-group-item]{width:var(--ctl-size);height:var(--ctl-size)}`,
    `[data-slot=checkbox][data-state=checked]{background-color:var(--chk-c);border-color:var(--chk-c)}`,
    `[data-slot=radio-group-item][data-state=checked]{border-color:var(--radio-c);color:var(--radio-c)}`,
    `[data-slot=switch][data-state=checked]{background-color:var(--switch-c)}`,
    `[data-slot=slider-range]{background-color:var(--slider-c)}`,
    /* ورودی‌های مالی (inputmode=decimal) و تاریخ */
    `[data-slot=input][inputmode=decimal]{color:var(--currency-c);font-weight:var(--currency-fw);font-variant-numeric:tabular-nums}`,
    `[data-slot=input][type=date],[data-slot=input][type=time]{color:var(--currency-c)}`,
    /* ————— سایدبار مدیریت ————— */
    `[data-admin-sidebar]{background-color:var(--sidebar);backdrop-filter:blur(var(--sidebar-blur));-webkit-backdrop-filter:blur(var(--sidebar-blur))}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * CSS کامل ظاهر — شامل متغیرهای حالت روشن/تیره و تفکیک موبایل/تبلت/دسکتاپ.
 * خروجی خالی یعنی پیکربندی پیش‌فرض (بدون تزریق).
 */
export function buildAppearanceCss(cfg: AppearanceConfig): string {
  const blocks: string[] = [];

  blocks.push(`:root{${comboVars(cfg, "light", "desktop")}}`);
  blocks.push(`.dark{${comboVars(cfg, "dark", "desktop")}}`);

  blocks.push(
    `@media (min-width:768px) and (max-width:1023px){:root{${comboVars(cfg, "light", "tablet")}}.dark{${comboVars(cfg, "dark", "tablet")}}}`
  );
  blocks.push(
    `@media (max-width:767px){:root{${comboVars(cfg, "light", "mobile")}}.dark{${comboVars(cfg, "dark", "mobile")}}}`
  );

  blocks.push(componentRules(cfg));
  return blocks.join("\n");
}

/* ================================================== */
/*  ابزارهای کمکی UI                                  */
/* ================================================== */

/** کلیدهای آیکون‌های قابل انتخاب در رجیستری (نام‌ها با kebab-case) */
export const APPEARANCE_ICON_KEYS = [
  "layout-dashboard", "bar-chart-3", "layout-template", "graduation-cap",
  "monitor-play", "clipboard-check", "award", "file-question", "panel-top",
  "clipboard-pen", "megaphone", "smartphone", "messages-square",
  "clipboard-list", "dumbbell", "credit-card", "wallet", "users",
  "file-spreadsheet", "school", "radio", "message-square", "bot", "palette",
  "images", "settings", "database-backup", "shield-check", "book-user",
  "folder-open", "plug-zap", "type", "brush", "paintbrush", "sparkles",
  "gem", "layers", "component", "wand-2",
] as const;

/** عمق کپی امن برای پیش‌نویس */
export function cloneAppearance(cfg: AppearanceConfig): AppearanceConfig {
  return JSON.parse(JSON.stringify(cfg)) as AppearanceConfig;
}

/** آیا دو پیکربندی یکسان‌اند؟ (برای دکمه‌ی ذخیره) */
export function sameAppearance(a: AppearanceConfig, b: AppearanceConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
