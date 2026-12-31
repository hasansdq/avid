"use client";

import { useRouter } from "next/navigation";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Brush,
  ChevronDown,
  Eye,
  Layers,
  Loader2,
  MousePointerClick,
  Palette,
  PanelRight,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Monitor,
  Type,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { ColorField } from "@/components/admin/shared/color-field";
import { NumberField } from "@/components/admin/shared/number-field";
import { FontPicker } from "@/components/admin/shared/font-picker";
import { FontLibrary } from "@/components/admin/shared/font-library";
import { AppearancePreview } from "@/components/admin/shared/appearance-preview";
import { APPEARANCE_ICONS, APPEARANCE_ICON_KEY_LIST } from "@/components/admin/shared/appearance-icons";
import {
  buildAppearanceCss,
  cloneAppearance,
  defaultAppearanceConfig,
  parseAppearanceConfig,
  sameAppearance,
  DEVICE_LABELS,
  MODE_LABELS,
  DEVICE_KEYS,
  THEME_MODES,
  type AppearanceConfig,
  type ColorSet,
  type DeviceKey,
  type ThemeMode,
} from "@/lib/appearance";
import type { ModuleProps } from "@/components/admin/types";
import { cn } from "@/lib/utils";

/** برچسب فارسی ماژول‌ها برای ویرایش منو */
const MODULE_LABELS: Record<string, string> = {
  dashboard: "داشبورد",
  stats: "آمار و نمودارها",
  homepageSections: "مدیریت صفحه اول",
  courses: "دوره‌ها",
  videos: "ویدئوها",
  exams: "آزمون‌ها",
  certificates: "صدور گواهینامه",
  samples: "نمونه سوالات",
  headerFooter: "ویرایش هدر و فوتر",
  registerPage: "صفحه ثبت نام",
  promoBanners: "بنر تخفیف",
  mobileNav: "منوی موبایل",
  testimonials: "نظرات کاربران",
  enrollments: "پیش‌ثبت‌نام‌ها",
  exercises: "تمرین‌ها",
  payment: "درگاه پرداخت",
  payments: "پرداختی‌ها",
  users: "مدیریت کاربران",
  usersExcel: "خروجی اکسل",
  classes: "کلاس‌ها",
  streams: "مدیریت استریم",
  sms: "پنل پیامکی",
  chat: "مدیریت چت",
  appearance: "مدیریت ظاهر",
  gallery: "گالری",
  settings: "تنظیمات سایت",
  backup: "بکاپ و بازیابی",
  account: "حساب و امنیت",
};

/** همه‌ی کلیدهای ماژول‌ها */
const ALL_MODULE_KEYS = Object.keys(MODULE_LABELS);

/* ================================================== */
/*  کنترل‌های کوچک مشترک                              */
/* ================================================== */

/** کنترل قطعه‌ای (segmented) — برای تب‌های حالت/دستگاه */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "sm",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  size?: "sm" | "xs";
}) {
  return (
    <div className="inline-flex rounded-xl border border-border bg-foreground/[0.03] p-1 dark:bg-white/[0.03]">
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={cn(
              "flex items-center gap-1.5 rounded-lg font-bold transition-all",
              size === "sm" ? "px-3 py-1.5 text-xs" : "px-2.5 py-1 text-[0.7rem]",
              value === o.value
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {Icon ? <Icon className="size-3.5" /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** ردیف سوییچ + برچسب */
function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-foreground/[0.02] px-3 py-2.5 dark:bg-white/[0.02]">
      <span className="min-w-0">
        <span className="block text-xs font-bold text-foreground">{label}</span>
        {hint ? (
          <span className="block text-[0.65rem] leading-5 text-muted-foreground">{hint}</span>
        ) : null}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}

/** انتخاب از فهرست */
function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <span className="block text-[0.7rem] font-bold text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-xs font-bold text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** یک باکس بلوکی از مدیریت ظاهر */
function AppearanceBox({
  icon: Icon,
  title,
  description,
  children,
  defaultOpen = false,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  description: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="glass overflow-hidden rounded-2xl">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-start transition-colors hover:bg-foreground/[0.02] dark:hover:bg-white/[0.02]"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[image:linear-gradient(to_bottom_right,var(--grad-from,#2dd4bf),var(--grad-to,#059669))] shadow-lg shadow-teal-500/20">
          <Icon className="size-5 text-white" strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-foreground">{title}</span>
          <span className="block text-[0.7rem] leading-5 text-muted-foreground">{description}</span>
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="space-y-5 border-t border-border px-5 py-5">{children}</div>
      ) : null}
    </section>
  );
}

/* ================================================== */
/*  ماژول اصلی                                        */
/* ================================================== */

export function AppearanceModule({ setActive }: ModuleProps) {
  const router = useRouter();
  const [config, setConfig] = useState<AppearanceConfig | null>(null);
  const [draft, setDraft] = useState<AppearanceConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  /* ————— زمینه‌ی ویرایش رنگ‌ها ————— */
  const [colorMode, setColorMode] = useState<ThemeMode>("light");
  const [colorDevice, setColorDevice] = useState<DeviceKey>("desktop");

  /* ————— زمینه‌ی ویرایش سایدبار/دکمه/فرم ————— */
  const [sideDevice, setSideDevice] = useState<DeviceKey>("desktop");
  const [sideMode, setSideMode] = useState<ThemeMode>("light");
  const [btnMode, setBtnMode] = useState<ThemeMode>("light");
  const [btnDevice, setBtnDevice] = useState<DeviceKey>("desktop");
  const [formMode, setFormMode] = useState<ThemeMode>("light");
  const [formDevice, setFormDevice] = useState<DeviceKey>("desktop");

  /* ————— فونت‌ها ————— */
  const [fontTab, setFontTab] = useState<"roles" | "library">("roles");
  const [fontDraft, setFontDraft] = useState({ sloganFont: "", headerFont: "", footerFont: "" });
  const [fontSaved, setFontSaved] = useState({ sloganFont: "", headerFont: "", footerFont: "" });
  const [fontSaving, setFontSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const [appearance, settings] = await Promise.all([
        apiFetch<{ config: AppearanceConfig }>("/api/admin/appearance"),
        apiFetch<{ sloganFont?: string; headerFont?: string; footerFont?: string }>(
          "/api/admin/settings"
        ),
      ]);
      const cfg = parseAppearanceConfig(appearance.config);
      setConfig(cfg);
      setDraft(cloneAppearance(cfg));
      const f = {
        sloganFont: settings.sloganFont ?? "",
        headerFont: settings.headerFont ?? "",
        footerFont: settings.footerFont ?? "",
      };
      setFontDraft(f);
      setFontSaved(f);
    } catch (error) {
      toastApiError(error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** پیش‌نمایش زنده‌ی پیش‌نویس روی خود پنل — استایل موقت تا قبل از ذخیره */
  const draftCss = useMemo(
    () => (draft ? buildAppearanceCss(draft) : ""),
    [draft]
  );

  if (loading && !draft) {
    return (
      <div className="space-y-4">
        <ModuleHeader title="مدیریت ظاهر" description="بارگذاری تنظیمات ظاهر…" />
        <div className="glass h-40 animate-pulse rounded-2xl" />
        <div className="glass h-64 animate-pulse rounded-2xl" />
      </div>
    );
  }

  if (!draft || !config) {
    return (
      <div className="space-y-4">
        <ModuleHeader
          title="مدیریت ظاهر"
          description="رنگ‌بندی، سایدبار و منوها، دکمه‌ها، فرم‌ها و فونت‌های سایت"
        />
        <div className="glass rounded-2xl p-8 text-center">
          <AlertTriangle className="mx-auto size-10 text-amber-500" />
          <p className="mt-3 text-sm font-bold text-foreground">
            تنظیمات ظاهر بارگذاری نشد
          </p>
          <Button onClick={load} variant="outline" size="sm" className="mt-4 rounded-xl">
            تلاش مجدد
          </Button>
        </div>
      </div>
    );
  }

  const dirty = !sameAppearance(draft, config);
  const fontsDirty =
    fontDraft.sloganFont !== fontSaved.sloganFont ||
    fontDraft.headerFont !== fontSaved.headerFont ||
    fontDraft.footerFont !== fontSaved.footerFont;

  /* ————— به‌روزرسانی‌های پیش‌نویس ————— */
  const upd = (fn: (d: AppearanceConfig) => AppearanceConfig) =>
    setDraft((d) => (d ? fn(d) : d));

  const updColors = (patch: Partial<ColorSet>) =>
    upd((d) => ({
      ...d,
      colors: {
        ...d.colors,
        [colorMode]: {
          ...d.colors[colorMode],
          [colorDevice]: { ...d.colors[colorMode][colorDevice], ...patch },
        },
      },
    }));

  const copyColorsFromDesktop = () =>
    upd((d) => ({
      ...d,
      colors: {
        ...d.colors,
        [colorMode]: {
          ...d.colors[colorMode],
          [colorDevice]: { ...d.colors[colorMode].desktop },
        },
      },
    }));

  const updSidebar = (patch: Partial<AppearanceConfig["sidebar"]>) =>
    upd((d) => ({ ...d, sidebar: { ...d.sidebar, ...patch } }));

  const updButtons = (patch: Partial<AppearanceConfig["buttons"]>) =>
    upd((d) => ({ ...d, buttons: { ...d.buttons, ...patch } }));

  const updForms = (patch: Partial<AppearanceConfig["forms"]>) =>
    upd((d) => ({ ...d, forms: { ...d.forms, ...patch } }));

  const updMenu = (fn: (m: AppearanceConfig["menu"]) => AppearanceConfig["menu"]) =>
    upd((d) => ({ ...d, menu: fn(d.menu) }));

  /* ————— ذخیره ————— */
  async function handleSave() {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ config: AppearanceConfig }>("/api/admin/appearance", {
        method: "PUT",
        body: JSON.stringify({ config: draft }),
      });
      const saved = parseAppearanceConfig(res.config);
      setConfig(saved);
      setDraft(cloneAppearance(saved));
      // به پوسته‌ی پنل خبر بده تا منوها/سایدبار را تازه کند
      window.dispatchEvent(new Event("avid:appearance-saved"));
      router.refresh();
      toast.success("تنظیمات ظاهر ذخیره شد و روی سایت اعمال شد");
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveFonts() {
    if (fontSaving) return;
    setFontSaving(true);
    try {
      const updated = await apiFetch<{
        sloganFont?: string;
        headerFont?: string;
        footerFont?: string;
      }>("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          sloganFont: fontDraft.sloganFont,
          headerFont: fontDraft.headerFont,
          footerFont: fontDraft.footerFont,
        }),
      });
      const f = {
        sloganFont: updated.sloganFont ?? fontDraft.sloganFont,
        headerFont: updated.headerFont ?? fontDraft.headerFont,
        footerFont: updated.footerFont ?? fontDraft.footerFont,
      };
      setFontDraft(f);
      setFontSaved(f);
      router.refresh();
      toast.success("فونت‌های سایت ذخیره شد");
    } catch (error) {
      toastApiError(error);
    } finally {
      setFontSaving(false);
    }
  }

  const activeColors = draft.colors[colorMode][colorDevice];

  /* ————— داده‌های ویرایش منو ————— */
  const groupedKeys = new Set(draft.menu.groups.flatMap((g) => g.items));
  const standalonePool = ALL_MODULE_KEYS.filter((k) => !groupedKeys.has(k));
  const moduleLabel = (k: string) => MODULE_LABELS[k] ?? k;

  return (
    <div className="space-y-5">
      {/* استایل پیش‌نویس — پیش‌نمایش زنده‌ی تغییرات روی خود پنل */}
      {draftCss ? (
        <style id="avid-appearance-draft" dangerouslySetInnerHTML={{ __html: draftCss }} />
      ) : null}

      <ModuleHeader
        title="مدیریت ظاهر"
        description="رنگ‌بندی، سایدبار و منوها، دکمه‌ها، فرم‌ها و فونت‌های سایت — با تفکیک حالت تیره/روشن و موبایل/تبلت/دسکتاپ"
      >
        <Button
          onClick={() => setPreviewOpen(true)}
          className="rounded-xl bg-[image:linear-gradient(to_left,var(--grad-from,#2dd4bf),var(--grad-to,#059669))] font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:brightness-110"
        >
          <Eye className="size-4" />
          پیش‌نمایش زنده‌ی ظاهر
        </Button>
        <Button
          onClick={handleSave}
          disabled={!dirty || saving}
          className="rounded-xl bg-[image:linear-gradient(to_left,var(--grad-from,#2dd4bf),var(--grad-to,#059669))] font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:brightness-110"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? "در حال ذخیره..." : "ذخیره‌ی تغییرات"}
        </Button>
      </ModuleHeader>

      {/* نوار وضعیت */}
      <div className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.7rem] font-black",
            dirty
              ? "bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300"
              : "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300"
          )}
        >
          <Sparkles className="size-3" />
          {dirty ? "تغییرات ذخیره‌نشده" : "همه‌ی تغییرات ذخیره شده"}
        </span>
        <p className="text-[0.7rem] leading-5 text-muted-foreground">
          پیش‌نمایش زنده، تغییرات را پیش از ذخیره نشان می‌دهد؛ ذخیره‌ی نهایی روی
          همه‌ی صفحات سایت اعمال می‌شود.
        </p>
        <div className="ms-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl text-xs"
            disabled={!dirty}
            onClick={() => setDraft(cloneAppearance(config))}
          >
            <RotateCcw className="size-3.5" />
            بازگشت به ذخیره‌شده
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl text-xs"
            onClick={() => setDraft(defaultAppearanceConfig())}
          >
            بازنشانی به پیش‌فرض
          </Button>
        </div>
      </div>

      {/* ————— باکس ۱: مدیریت رنگ‌بندی ————— */}
      <AppearanceBox
        icon={Palette}
        title="۱. مدیریت رنگ‌بندی"
        description="رنگ اصلی و مکمل، پس‌زمینه، متون، عناوین، آیکون‌ها و حاشیه‌ها — جدا برای حالت تیره/روشن و هر دستگاه"
        defaultOpen
      >
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={colorMode}
            onChange={setColorMode}
            options={THEME_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          />
          <Segmented
            value={colorDevice}
            onChange={setColorDevice}
            options={DEVICE_KEYS.map((d) => ({
              value: d,
              label: DEVICE_LABELS[d],
              icon: d === "mobile" ? Smartphone : d === "tablet" ? Tablet : Monitor,
            }))}
          />
          {colorDevice !== "desktop" ? (
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-[0.7rem]"
              onClick={copyColorsFromDesktop}
            >
              کپی رنگ‌های دسکتاپ به {DEVICE_LABELS[colorDevice]}
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ColorField
            label="رنگ اصلی"
            value={activeColors.primary}
            onChange={(v) => updColors({ primary: v })}
            hint="دکمه‌ها، لینک‌ها و عناصر برجسته"
          />
          <ColorField
            label="رنگ مکمل"
            value={activeColors.accent}
            onChange={(v) => updColors({ accent: v })}
            hint="تاکیدهای ثانویه و متن روی رنگ اصلی"
          />
          <ColorField
            label="رنگ پس‌زمینه"
            value={activeColors.background}
            onChange={(v) => updColors({ background: v })}
          />
          <ColorField
            label="سطح کارت‌ها و دیالوگ‌ها"
            value={activeColors.surface}
            onChange={(v) => updColors({ surface: v })}
          />
          <ColorField
            label="رنگ متون"
            value={activeColors.text}
            onChange={(v) => updColors({ text: v })}
          />
          <ColorField
            label="رنگ عناوین"
            value={activeColors.heading}
            onChange={(v) => updColors({ heading: v })}
            hint="عناوینی که رنگ صریح ندارند"
          />
          <ColorField
            label="رنگ آیکون‌ها"
            value={activeColors.icon}
            onChange={(v) => updColors({ icon: v })}
            hint="آیکون‌های منوی پنل و دکمه‌ها"
          />
          <ColorField
            label="رنگ حاشیه‌ها"
            value={activeColors.border}
            onChange={(v) => updColors({ border: v })}
            hint="مقدار rgba هم مجاز است"
          />
        </div>

        {/* پیش‌نمایش پالت */}
        <div className="rounded-xl border border-border bg-foreground/[0.02] p-4 dark:bg-white/[0.02]">
          <p className="mb-2 text-[0.7rem] font-bold text-muted-foreground">
            پالت {MODE_LABELS[colorMode]} — {DEVICE_LABELS[colorDevice]}
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["primary", "اصلی"],
                ["accent", "مکمل"],
                ["background", "پس‌زمینه"],
                ["surface", "کارت"],
                ["text", "متن"],
                ["heading", "عنوان"],
                ["icon", "آیکون"],
                ["border", "حاشیه"],
              ] as [keyof ColorSet, string][]
            ).map(([k, label]) => (
              <span
                key={k}
                className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[0.65rem] font-bold text-muted-foreground"
              >
                <span
                  className="size-4 rounded-full border border-foreground/10"
                  style={{ background: activeColors[k] }}
                  aria-hidden
                />
                {label}
              </span>
            ))}
          </div>
        </div>
      </AppearanceBox>

      {/* ————— باکس ۲: مدیریت سایدبار و منوها ————— */}
      <AppearanceBox
        icon={PanelRight}
        title="۲. مدیریت سایدبار و منوها"
        description="عرض سایدبار، رنگ و شفافیت، اندازه و سبک آیکون‌ها، ترتیب و گروه‌بندی منوها"
      >
        {/* ابعاد per-device */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">ابعاد و اندازه‌ی آیکون</h3>
          <Segmented
            value={sideDevice}
            onChange={setSideDevice}
            options={DEVICE_KEYS.map((d) => ({
              value: d,
              label: DEVICE_LABELS[d],
              icon: d === "mobile" ? Smartphone : d === "tablet" ? Tablet : Monitor,
            }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {sideDevice === "desktop" ? (
              <NumberField
                label="عرض سایدبار در دسکتاپ"
                value={draft.sidebar.widthDesktop}
                onChange={(v) => updSidebar({ widthDesktop: v })}
                min={180}
                max={400}
              />
            ) : null}
            {sideDevice === "tablet" ? (
              <NumberField
                label="عرض سایدبار در تبلت"
                value={draft.sidebar.widthTablet}
                onChange={(v) => updSidebar({ widthTablet: v })}
                min={180}
                max={400}
              />
            ) : null}
            {sideDevice === "mobile" ? (
              <NumberField
                label="عرض کشوی منو در موبایل"
                value={draft.sidebar.drawerWidthMobile}
                onChange={(v) => updSidebar({ drawerWidthMobile: v })}
                min={220}
                max={400}
              />
            ) : null}
            <NumberField
              label={`اندازه‌ی آیکون در ${DEVICE_LABELS[sideDevice]}`}
              value={
                sideDevice === "desktop"
                  ? draft.sidebar.iconSizeDesktop
                  : sideDevice === "tablet"
                    ? draft.sidebar.iconSizeTablet
                    : draft.sidebar.iconSizeMobile
              }
              onChange={(v) =>
                updSidebar(
                  sideDevice === "desktop"
                    ? { iconSizeDesktop: v }
                    : sideDevice === "tablet"
                      ? { iconSizeTablet: v }
                      : { iconSizeMobile: v }
                )
              }
              min={12}
              max={30}
            />
            <NumberField
              label="شعاع گوشه‌ی آیتم‌های منو"
              value={draft.sidebar.itemRadius}
              onChange={(v) => updSidebar({ itemRadius: v })}
              min={0}
              max={24}
            />
            <NumberField
              label="میزان بلور (شفافیت شیشه‌ای)"
              value={draft.sidebar.blur}
              onChange={(v) => updSidebar({ blur: v })}
              min={0}
              max={24}

            />
          </div>
        </div>

        {/* رنگ و شفافیت per-mode */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">رنگ و شفافیت سایدبار</h3>
          <Segmented
            value={sideMode}
            onChange={setSideMode}
            options={THEME_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ColorField
              label={`رنگ پس‌زمینه‌ی سایدبار (${MODE_LABELS[sideMode]})`}
              value={sideMode === "light" ? draft.sidebar.bgLight : draft.sidebar.bgDark}
              onChange={(v) =>
                updSidebar(sideMode === "light" ? { bgLight: v } : { bgDark: v })
              }
            />
            <NumberField
              label={`شفافیت سایدبار (${MODE_LABELS[sideMode]})`}
              value={sideMode === "light" ? draft.sidebar.opacityLight : draft.sidebar.opacityDark}
              onChange={(v) =>
                updSidebar(sideMode === "light" ? { opacityLight: v } : { opacityDark: v })
              }
              min={20}
              max={100}
              unit="%"
            />
          </div>
          <SelectField
            label="سبک آیکون‌های منو"
            value={draft.sidebar.iconStyle}
            onChange={(v) =>
              updSidebar({ iconStyle: v as AppearanceConfig["sidebar"]["iconStyle"] })
            }
            options={[
              { value: "plain", label: "ساده (فقط آیکون)" },
              { value: "rounded", label: "پس‌زمینه‌ی گرد" },
              { value: "circle", label: "پس‌زمینه‌ی دایره‌ای" },
              { value: "filled", label: "پرشده با رنگ آیکون" },
            ]}
          />
        </div>

        {/* ترتیب و گروه‌بندی منوها */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">ترتیب و گروه‌بندی منوها</h3>
          <p className="text-[0.7rem] leading-5 text-muted-foreground">
            گروه‌ها به‌ترتیب زیر نمایش داده می‌شوند؛ با فلش‌ها جابه‌جا کنید، نام و
            آیکون گروه را تغییر دهید و ماژول‌ها را با کلیک از گروه حذف/افزودن کنید.
          </p>

          {draft.menu.groups.map((g, gi) => (
            <div
              key={g.key}
              className="space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-4 dark:bg-white/[0.02]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-lg bg-[image:linear-gradient(to_bottom_right,var(--grad-from,#2dd4bf),var(--grad-to,#059669))]">
                  {(() => {
                    const Icon = APPEARANCE_ICONS[g.iconKey];
                    return Icon ? <Icon className="size-4 text-white" /> : <Layers className="size-4 text-white" />;
                  })()}
                </span>
                <input
                  value={g.label}
                  onChange={(e) =>
                    updMenu((m) => ({
                      ...m,
                      groups: m.groups.map((x, i) =>
                        i === gi ? { ...x, label: e.target.value.slice(0, 60) } : x
                      ),
                    }))
                  }
                  className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-xs font-bold text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  aria-label={`نام گروه ${g.label}`}
                />
                <select
                  value={g.iconKey}
                  onChange={(e) =>
                    updMenu((m) => ({
                      ...m,
                      groups: m.groups.map((x, i) =>
                        i === gi ? { ...x, iconKey: e.target.value } : x
                      ),
                    }))
                  }
                  className="h-9 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground"
                  aria-label="آیکون گروه"
                >
                  {APPEARANCE_ICON_KEY_LIST.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={gi === 0}
                    onClick={() =>
                      updMenu((m) => {
                        const groups = [...m.groups];
                        [groups[gi - 1], groups[gi]] = [groups[gi], groups[gi - 1]];
                        return { ...m, groups };
                      })
                    }
                    aria-label="انتقال گروه به بالا"
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={gi === draft.menu.groups.length - 1}
                    onClick={() =>
                      updMenu((m) => {
                        const groups = [...m.groups];
                        [groups[gi + 1], groups[gi]] = [groups[gi], groups[gi + 1]];
                        return { ...m, groups };
                      })
                    }
                    aria-label="انتقال گروه به پایین"
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 hover:bg-destructive/10 hover:text-destructive"
                    onClick={() =>
                      updMenu((m) => ({ ...m, groups: m.groups.filter((_, i) => i !== gi) }))
                    }
                    aria-label="حذف گروه"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>

              {/* آیتم‌های داخل گروه */}
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((k, ii) => (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[0.7rem] font-bold text-accent-foreground"
                  >
                    {moduleLabel(k)}
                    <button
                      type="button"
                      className="opacity-60 hover:opacity-100"
                      aria-label={`حذف ${moduleLabel(k)} از گروه`}
                      onClick={() =>
                        updMenu((m) => ({
                          ...m,
                          groups: m.groups.map((x, i) =>
                            i === gi ? { ...x, items: x.items.filter((_, j) => j !== ii) } : x
                          ),
                        }))
                      }
                    >
                      ×
                    </button>
                    <button
                      type="button"
                      className="opacity-60 hover:opacity-100"
                      aria-label={`انتقال ${moduleLabel(k)} به بالا`}
                      onClick={() =>
                        updMenu((m) => ({
                          ...m,
                          groups: m.groups.map((x, i) => {
                            if (i !== gi) return x;
                            const items = [...x.items];
                            [items[ii - 1], items[ii]] = [items[ii], items[ii - 1]];
                            return { ...x, items };
                          }),
                        }))
                      }
                      disabled={ii === 0}
                    >
                      ↑
                    </button>
                  </span>
                ))}
                <select
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    updMenu((m) => ({
                      ...m,
                      groups: m.groups.map((x, i) =>
                        i === gi && !x.items.includes(v)
                          ? { ...x, items: [...x.items, v] }
                          : x
                      ),
                    }));
                  }}
                  className="h-7 rounded-full border border-dashed border-border bg-transparent px-2 text-[0.65rem] text-muted-foreground"
                  aria-label="افزودن ماژول به گروه"
                >
                  <option value="">+ افزودن ماژول</option>
                  {standalonePool
                    .filter((k) => !g.items.includes(k))
                    .map((k) => (
                      <option key={k} value={k}>
                        {moduleLabel(k)}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          ))}

          <Button
            variant="outline"
            size="sm"
            className="rounded-xl text-xs"
            onClick={() =>
              updMenu((m) => ({
                ...m,
                groups: [
                  ...m.groups,
                  { key: `g-${Date.now()}`, label: "گروه جدید", iconKey: "layers", items: [] },
                ],
              }))
            }
          >
            <Plus className="size-3.5" />
            افزودن گروه جدید
          </Button>
        </div>

        {/* آیتم‌های مستقل */}
        <div className="space-y-3">
          <h3 className="text-xs font-black text-foreground">آیتم‌های مستقل (بالای گروه‌ها)</h3>
          <p className="text-[0.7rem] leading-5 text-muted-foreground">
            ماژول‌هایی که در هیچ گروهی نیستند و بالای منو نمایش داده می‌شوند؛
            بقیه‌ی ماژول‌ها خودکار پایین منو می‌روند.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {draft.menu.standaloneOrder.map((k, i) => (
              <span
                key={k}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-foreground/[0.03] px-2.5 py-1 text-[0.7rem] font-bold text-foreground dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  className="opacity-50 hover:opacity-100 disabled:opacity-20"
                  disabled={i === 0}
                  aria-label={`انتقال ${moduleLabel(k)} به بالا`}
                  onClick={() =>
                    updMenu((m) => {
                      const arr = [...m.standaloneOrder];
                      [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
                      return { ...m, standaloneOrder: arr };
                    })
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="opacity-50 hover:opacity-100 disabled:opacity-20"
                  disabled={i === draft.menu.standaloneOrder.length - 1}
                  aria-label={`انتقال ${moduleLabel(k)} به پایین`}
                  onClick={() =>
                    updMenu((m) => {
                      const arr = [...m.standaloneOrder];
                      [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
                      return { ...m, standaloneOrder: arr };
                    })
                  }
                >
                  ↓
                </button>
                {moduleLabel(k)}
                <button
                  type="button"
                  className="opacity-60 hover:opacity-100"
                  aria-label={`حذف ${moduleLabel(k)} از آیتم‌های مستقل`}
                  onClick={() =>
                    updMenu((m) => ({
                      ...m,
                      standaloneOrder: m.standaloneOrder.filter((x) => x !== k),
                    }))
                  }
                >
                  ×
                </button>
              </span>
            ))}
            <select
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                updMenu((m) => ({
                  ...m,
                  standaloneOrder: m.standaloneOrder.includes(v)
                    ? m.standaloneOrder
                    : [...m.standaloneOrder, v],
                }));
              }}
              className="h-7 rounded-full border border-dashed border-border bg-transparent px-2 text-[0.65rem] text-muted-foreground"
              aria-label="افزودن آیتم مستقل"
            >
              <option value="">+ افزودن</option>
              {standalonePool
                .filter((k) => !draft.menu.standaloneOrder.includes(k))
                .map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* آیکون اختصاصی هر ماژول */}
        <div className="space-y-3">
          <h3 className="text-xs font-black text-foreground">تغییر آیکون ماژول‌ها</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {ALL_MODULE_KEYS.map((k) => (
              <div
                key={k}
                className="flex items-center gap-2 rounded-xl border border-border bg-foreground/[0.02] px-3 py-2 dark:bg-white/[0.02]"
              >
                {(() => {
                  const Icon = APPEARANCE_ICONS[draft.menu.icons[k] ?? ""] ?? null;
                  return (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                      {Icon ? <Icon className="size-4 text-primary" /> : <span className="text-[0.6rem] text-muted-foreground">—</span>}
                    </span>
                  );
                })()}
                <span className="min-w-0 flex-1 truncate text-[0.7rem] font-bold text-foreground">
                  {moduleLabel(k)}
                </span>
                <select
                  value={draft.menu.icons[k] ?? ""}
                  onChange={(e) =>
                    updMenu((m) => {
                      const icons = { ...m.icons };
                      if (e.target.value) icons[k] = e.target.value;
                      else delete icons[k];
                      return { ...m, icons };
                    })
                  }
                  className="h-8 max-w-28 rounded-lg border border-input bg-transparent px-1.5 text-[0.65rem] text-foreground"
                  aria-label={`آیکون ${k}`}
                >
                  <option value="">پیش‌فرض</option>
                  {APPEARANCE_ICON_KEY_LIST.map((ik) => (
                    <option key={ik} value={ik}>
                      {ik}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      </AppearanceBox>

      {/* ————— باکس ۳: مدیریت دکمه‌ها ————— */}
      <AppearanceBox
        icon={MousePointerClick}
        title="۳. مدیریت دکمه‌ها"
        description="رنگ و گرادیانت، شفافیت و جلوه‌ی شیشه‌ای، اندازه، شعاع گوشه، حاشیه و سایه + حالت‌های Hover/Active/Focus/Disabled/Loading"
      >
        {/* رنگ دکمه‌ها */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-black text-foreground">رنگ و گرادیانت</h3>
            <Segmented
              value={btnMode}
              onChange={setBtnMode}
              options={THEME_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ColorField
              label={`رنگ دکمه‌ی اصلی (${MODE_LABELS[btnMode]})`}
              value={btnMode === "light" ? draft.buttons.primary.bg : draft.buttons.primary.bgDark}
              onChange={(v) =>
                updButtons({
                  primary: {
                    ...draft.buttons.primary,
                    [btnMode === "light" ? "bg" : "bgDark"]: v,
                  },
                })
              }
            />
            <ColorField
              label={`رنگ متن دکمه‌ی اصلی (${MODE_LABELS[btnMode]})`}
              value={btnMode === "light" ? draft.buttons.primary.fg : draft.buttons.primary.fgDark}
              onChange={(v) =>
                updButtons({
                  primary: {
                    ...draft.buttons.primary,
                    [btnMode === "light" ? "fg" : "fgDark"]: v,
                  },
                })
              }
            />
            <ColorField
              label={`رنگ دکمه‌ی ثانویه (${MODE_LABELS[btnMode]})`}
              value={btnMode === "light" ? draft.buttons.secondary.bg : draft.buttons.secondary.bgDark}
              onChange={(v) =>
                updButtons({
                  secondary: {
                    ...draft.buttons.secondary,
                    [btnMode === "light" ? "bg" : "bgDark"]: v,
                  },
                })
              }
            />
            <NumberField
              label={`شفافیت دکمه‌ی ثانویه (${MODE_LABELS[btnMode]})`}
              value={btnMode === "light" ? draft.buttons.secondaryOpacityLight : draft.buttons.secondaryOpacityDark}
              onChange={(v) =>
                updButtons(btnMode === "light" ? { secondaryOpacityLight: v } : { secondaryOpacityDark: v })
              }
              min={0}
              max={100}
              unit="%"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ToggleRow
              label="گرادیانت روی دکمه‌ی اصلی"
              hint="رنگ دوم گرادیانت در همان حالت"
              checked={draft.buttons.primary.gradient}
              onChange={(v) =>
                updButtons({ primary: { ...draft.buttons.primary, gradient: v } })
              }
            />
            {draft.buttons.primary.gradient ? (
              <ColorField
                label={`رنگ دوم گرادیانت (${MODE_LABELS[btnMode]})`}
                value={btnMode === "light" ? draft.buttons.primary.gradientTo : draft.buttons.primary.gradientToDark}
                onChange={(v) =>
                  updButtons({
                    primary: {
                      ...draft.buttons.primary,
                      [btnMode === "light" ? "gradientTo" : "gradientToDark"]: v,
                    },
                  })
                }
              />
            ) : null}
          </div>
        </div>

        {/* اندازه و ابعاد */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-black text-foreground">اندازه و ابعاد</h3>
            <Segmented
              value={btnDevice}
              onChange={setBtnDevice}
              options={DEVICE_KEYS.map((d) => ({
                value: d,
                label: DEVICE_LABELS[d],
                icon: d === "mobile" ? Smartphone : d === "tablet" ? Tablet : Monitor,
              }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <NumberField
              label={`ارتفاع دکمه در ${DEVICE_LABELS[btnDevice]}`}
              value={
                btnDevice === "mobile"
                  ? draft.buttons.heightMobile
                  : btnDevice === "tablet"
                    ? draft.buttons.heightTablet
                    : draft.buttons.heightDesktop
              }
              onChange={(v) =>
                updButtons(
                  btnDevice === "mobile"
                    ? { heightMobile: v }
                    : btnDevice === "tablet"
                      ? { heightTablet: v }
                      : { heightDesktop: v }
                )
              }
              min={28}
              max={64}
            />
            <NumberField
              label="شعاع گوشه‌ی دکمه‌ها"
              value={draft.buttons.radius}
              onChange={(v) => updButtons({ radius: v })}
              min={0}
              max={28}
              hint="۰ = گوشه‌ی تیز"
            />
            <NumberField
              label="اندازه‌ی فونت دکمه"
              value={draft.buttons.fontSize}
              onChange={(v) => updButtons({ fontSize: v })}
              min={11}
              max={22}
            />
            <NumberField
              label="ضخامت فونت دکمه"
              value={draft.buttons.fontWeight}
              onChange={(v) => updButtons({ fontWeight: v })}
              min={300}
              max={900}
              step={100}
              unit=""
            />
            <NumberField
              label="اندازه‌ی آیکون دکمه"
              value={draft.buttons.iconSize}
              onChange={(v) => updButtons({ iconSize: v })}
              min={12}
              max={26}
            />
            <SelectField
              label="موقعیت آیکون نسبت به متن"
              value={draft.buttons.iconPosition}
              onChange={(v) =>
                updButtons({ iconPosition: v as "start" | "end" })
              }
              options={[
                { value: "start", label: "قبل از متن (راست در RTL)" },
                { value: "end", label: "بعد از متن (چپ در RTL)" },
              ]}
            />
          </div>
        </div>

        {/* جلوه‌ها */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">جلوه‌های بصری</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ToggleRow
              label="شفافیت و جلوه‌ی شیشه‌ای دکمه‌ی اصلی"
              hint="پس‌زمینه‌ی نیمه‌شفاف + بلور پشت دکمه"
              checked={draft.buttons.glass}
              onChange={(v) => updButtons({ glass: v })}
            />
            <NumberField
              label="شفافیت حالت شیشه‌ای"
              value={draft.buttons.glassOpacity}
              onChange={(v) => updButtons({ glassOpacity: v })}
              min={5}
              max={100}
              unit="%"
            />
            <SelectField
              label="سایه‌ی دکمه"
              value={draft.buttons.shadow}
              onChange={(v) => updButtons({ shadow: v as AppearanceConfig["buttons"]["shadow"] })}
              options={[
                { value: "none", label: "بدون سایه" },
                { value: "sm", label: "سایه‌ی کم" },
                { value: "md", label: "سایه‌ی متوسط" },
                { value: "lg", label: "سایه‌ی زیاد" },
                { value: "glow", label: "هاله‌ی رنگ اصلی" },
              ]}
            />
            <ToggleRow
              label="حاشیه‌ی دکمه"
              checked={draft.buttons.border}
              onChange={(v) => updButtons({ border: v })}
            />
            {draft.buttons.border ? (
              <ColorField
                label="رنگ حاشیه‌ی دکمه"
                value={draft.buttons.borderColor}
                onChange={(v) => updButtons({ borderColor: v })}
              />
            ) : null}
          </div>
        </div>

        {/* حالت‌ها */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">حالت‌های تعاملی</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <NumberField
              label="روشنایی در Hover"
              value={draft.buttons.hoverBrightness}
              onChange={(v) => updButtons({ hoverBrightness: v })}
              min={80}
              max={130}
              unit="%"
            />
            <NumberField
              label="مقیاس در Hover"
              value={Math.round(draft.buttons.hoverScale * 100)}
              onChange={(v) => updButtons({ hoverScale: v / 100 })}
              min={95}
              max={108}
              unit="%"
            />
            <ToggleRow
              label="هاله در Hover"
              checked={draft.buttons.hoverGlow}
              onChange={(v) => updButtons({ hoverGlow: v })}
            />
            <NumberField
              label="مقیاس در Active/Pressed"
              value={Math.round(draft.buttons.activeScale * 100)}
              onChange={(v) => updButtons({ activeScale: v / 100 })}
              min={90}
              max={102}
              unit="%"
            />
            <ColorField
              label="رنگ حلقه‌ی Focus"
              value={draft.buttons.focusRingColor}
              onChange={(v) => updButtons({ focusRingColor: v })}
            />
            <NumberField
              label="ضخامت حلقه‌ی Focus"
              value={draft.buttons.focusRingWidth}
              onChange={(v) => updButtons({ focusRingWidth: v })}
              min={0}
              max={8}
            />
            <NumberField
              label="شفافیت حالت Disabled"
              value={draft.buttons.disabledOpacity}
              onChange={(v) => updButtons({ disabledOpacity: v })}
              min={20}
              max={80}
              unit="%"
            />
            <SelectField
              label="سبک حالت Loading"
              value={draft.buttons.loadingStyle}
              onChange={(v) =>
                updButtons({ loadingStyle: v as AppearanceConfig["buttons"]["loadingStyle"] })
              }
              options={[
                { value: "spinner", label: "چرخنده" },
                { value: "dots", label: "نقطه‌های متحرک" },
                { value: "bar", label: "نوار کشسان" },
              ]}
            />
          </div>
        </div>
      </AppearanceBox>

      {/* ————— باکس ۴: مدیریت فرم‌ها و ورودی‌ها ————— */}
      <AppearanceBox
        icon={Brush}
        title="۴. مدیریت فرم‌ها و ورودی‌ها"
        description="ظاهر فیلدها، انتخابگرها، Checkbox/Radio، Switch/Slider، ورودی‌های مالی و تاریخ، Label و Placeholder، حالت فعال و خطا"
      >
        {/* رنگ‌ها */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-black text-foreground">رنگ فیلدها و متن‌ها</h3>
            <Segmented
              value={formMode}
              onChange={setFormMode}
              options={THEME_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <ColorField
              label={`پس‌زمینه‌ی فیلد (${MODE_LABELS[formMode]})`}
              value={formMode === "light" ? draft.forms.bgLight : draft.forms.bgDark}
              onChange={(v) =>
                updForms(formMode === "light" ? { bgLight: v } : { bgDark: v })
              }
              hint="transparent = بدون پس‌زمینه"
            />
            <NumberField
              label="شفافیت پس‌زمینه‌ی فیلد"
              value={draft.forms.bgOpacity}
              onChange={(v) => updForms({ bgOpacity: v })}
              min={10}
              max={100}
              unit="%"
            />
            <ColorField
              label={`رنگ حاشیه‌ی فیلد (${MODE_LABELS[formMode]})`}
              value={formMode === "light" ? draft.forms.borderLight : draft.forms.borderDark}
              onChange={(v) =>
                updForms(formMode === "light" ? { borderLight: v } : { borderDark: v })
              }
            />
            <ColorField
              label={`رنگ Label (${MODE_LABELS[formMode]})`}
              value={formMode === "light" ? draft.forms.labelColor : draft.forms.labelColorDark}
              onChange={(v) =>
                updForms(formMode === "light" ? { labelColor: v } : { labelColorDark: v })
              }
            />
            <ColorField
              label={`رنگ Placeholder (${MODE_LABELS[formMode]})`}
              value={formMode === "light" ? draft.forms.placeholderColor : draft.forms.placeholderColorDark}
              onChange={(v) =>
                updForms(
                  formMode === "light" ? { placeholderColor: v } : { placeholderColorDark: v }
                )
              }
            />
            <ColorField
              label="رنگ ورودی‌های مالی"
              value={draft.forms.currencyColor}
              onChange={(v) => updForms({ currencyColor: v })}
              hint="فیلدهای مبلغ (inputmode=decimal)"
            />
          </div>
        </div>

        {/* ابعاد */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-black text-foreground">ابعاد و فاصله‌ها</h3>
            <Segmented
              value={formDevice}
              onChange={setFormDevice}
              options={DEVICE_KEYS.map((d) => ({
                value: d,
                label: DEVICE_LABELS[d],
                icon: d === "mobile" ? Smartphone : d === "tablet" ? Tablet : Monitor,
              }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <NumberField
              label={`ارتفاع فیلد در ${DEVICE_LABELS[formDevice]}`}
              value={
                formDevice === "mobile"
                  ? draft.forms.heightMobile
                  : formDevice === "tablet"
                    ? draft.forms.heightTablet
                    : draft.forms.heightDesktop
              }
              onChange={(v) =>
                updForms(
                  formDevice === "mobile"
                    ? { heightMobile: v }
                    : formDevice === "tablet"
                      ? { heightTablet: v }
                      : { heightDesktop: v }
                )
              }
              min={28}
              max={64}
            />
            <NumberField
              label="شعاع گوشه‌ی فیلدها"
              value={draft.forms.radius}
              onChange={(v) => updForms({ radius: v })}
              min={0}
              max={24}
            />
            <NumberField
              label="فاصله‌ی بین فیلدها"
              value={draft.forms.spacing}
              onChange={(v) => updForms({ spacing: v })}
              min={8}
              max={40}
            />
            <NumberField
              label="اندازه‌ی فونت Label"
              value={draft.forms.labelSize}
              onChange={(v) => updForms({ labelSize: v })}
              min={11}
              max={20}
            />
            <NumberField
              label="اندازه‌ی Checkbox/Radio"
              value={draft.forms.controlSize}
              onChange={(v) => updForms({ controlSize: v })}
              min={12}
              max={30}
            />
            <NumberField
              label="ضخامت فونت ورودی مالی"
              value={draft.forms.currencyWeight}
              onChange={(v) => updForms({ currencyWeight: v })}
              min={300}
              max={900}
              step={100}
              unit=""
            />
          </div>
        </div>

        {/* فوکوس و خطا */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">حالت فعال و خطاهای اعتبارسنجی</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <ColorField
              label="رنگ حاشیه در حالت فوکوس"
              value={draft.forms.focusBorderColor}
              onChange={(v) => updForms({ focusBorderColor: v })}
            />
            <ColorField
              label="رنگ حلقه‌ی فوکوس"
              value={draft.forms.focusRingColor}
              onChange={(v) => updForms({ focusRingColor: v })}
            />
            <ColorField
              label="رنگ خطای اعتبارسنجی"
              value={draft.forms.errorColor}
              onChange={(v) => updForms({ errorColor: v })}
            />
            <SelectField
              label="سبک نمایش خطا"
              value={draft.forms.errorStyle}
              onChange={(v) => updForms({ errorStyle: v as AppearanceConfig["forms"]["errorStyle"] })}
              options={[
                { value: "border", label: "حاشیه‌ی قرمز" },
                { value: "filled", label: "حاشیه + پس‌زمینه‌ی رنگی" },
                { value: "border-text", label: "حاشیه + رنگ متن" },
              ]}
            />
          </div>
        </div>

        {/* کنترل‌ها */}
        <div className="space-y-4">
          <h3 className="text-xs font-black text-foreground">رنگ کنترل‌های انتخابی</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <ColorField
              label="Checkbox"
              value={draft.forms.checkboxColor}
              onChange={(v) => updForms({ checkboxColor: v })}
            />
            <ColorField
              label="Radio"
              value={draft.forms.radioColor}
              onChange={(v) => updForms({ radioColor: v })}
            />
            <ColorField
              label="Switch"
              value={draft.forms.switchColor}
              onChange={(v) => updForms({ switchColor: v })}
            />
            <ColorField
              label="Slider"
              value={draft.forms.sliderColor}
              onChange={(v) => updForms({ sliderColor: v })}
            />
          </div>
          <p className="text-[0.7rem] leading-5 text-muted-foreground">
            ظاهر انتخابگرها (Select)، تقویم و انتخابگر تاریخ هم از همین رنگ‌های
            اصلی و حاشیه پیروی می‌کند.
          </p>
        </div>
      </AppearanceBox>

      {/* ————— باکس ۵: فونت‌ها ————— */}
      <AppearanceBox
        icon={Type}
        title="۵. فونت‌ها"
        description="نقش فونت‌های سایت (اسلوگان، هدر، فوتر) و کتابخانه‌ی فونت‌های نصب‌شده — بخش فونت‌های قبلی در همینجا ادغام شده است"
      >
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={fontTab}
            onChange={setFontTab}
            options={[
              { value: "roles", label: "نقش فونت‌ها" },
              { value: "library", label: "کتابخانه‌ی فونت‌ها" },
            ]}
          />
          {fontTab === "roles" ? (
            <div className="ms-auto flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="rounded-xl text-xs"
                disabled={!fontsDirty}
                onClick={() => setFontDraft(fontSaved)}
              >
                بازگشت
              </Button>
              <Button
                size="sm"
                onClick={handleSaveFonts}
                disabled={!fontsDirty || fontSaving}
                className="rounded-xl bg-[image:linear-gradient(to_left,var(--grad-from,#2dd4bf),var(--grad-to,#059669))] font-black text-teal-950 hover:brightness-110"
              >
                {fontSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                ذخیره‌ی فونت‌ها
              </Button>
            </div>
          ) : null}
        </div>

        {fontTab === "roles" ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">فونت اسلوگان صفحه‌ی اصلی</Label>
              <FontPicker
                value={fontDraft.sloganFont}
                onChange={(key) => setFontDraft((f) => ({ ...f, sloganFont: key }))}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">فونت هدر (نوار بالا)</Label>
              <FontPicker
                value={fontDraft.headerFont}
                onChange={(key) => setFontDraft((f) => ({ ...f, headerFont: key }))}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">فونت فوتر (پاورقی)</Label>
              <FontPicker
                value={fontDraft.footerFont}
                onChange={(key) => setFontDraft((f) => ({ ...f, footerFont: key }))}
              />
            </div>
          </div>
        ) : (
          <FontLibrary />
        )}
      </AppearanceBox>

      {/* ————— پیش‌نمایش زنده ————— */}
      <AppearancePreview open={previewOpen} onOpenChange={setPreviewOpen} config={draft} />

      {/* راهنمای بازگشت */}
      <div className="glass flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-6 text-muted-foreground">
          تغییرات ظاهر پس از «ذخیره‌ی تغییرات» روی سایت اعمال می‌شود؛ برای
          بازگردانی کامل، «بازنشانی به پیش‌فرض» را بزنید و ذخیره کنید.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="rounded-xl text-xs font-bold"
          onClick={() => setActive("settings")}
        >
          تنظیمات سایت
        </Button>
      </div>
    </div>
  );

}
