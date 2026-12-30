"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Info,
  Loader2,
  Monitor,
  Palette,
  Save,
  Smartphone,
  Tablet,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ImageUrlField } from "@/components/admin/shared/image-url-field";
import { useUploadUrl } from "@/components/admin/shared/upload-url-context";
import { uploadWithProgress } from "@/lib/upload-client";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { faDigits } from "@/lib/fa";
import {
  HOMEPAGE_BACKGROUNDS,
  type HomepageBackgroundKey,
} from "@/lib/homepage-background";
import {
  HERO_VIDEO_OVERLAY_MAX,
  heroVideoOverlayStyle,
  parseHexColor,
  type HeroVideoConfig,
} from "@/lib/hero-video";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { tileGradient } from "@/components/admin/shared/styles";
import {
  HOMEPAGE_SECTIONS,
  PLATFORM_LABELS,
  type HomepageSectionKey,
  type SectionVisibility,
} from "@/lib/homepage-sections";
import {
  HERO_ANIMATIONS,
  type HeroAnimationKey,
} from "@/lib/hero-animations";
import { cn } from "@/lib/utils";

/* — انواع پاسخ API — */

/** یک سطر پاسخ GET /api/admin/homepage-sections */
interface SectionState extends SectionVisibility {
  key: HomepageSectionKey;
  updatedAt: string | null;
}

/** یک سطر پاسخ GET /api/admin/hero-animations — زیرمجموعه‌ی هیرو */
interface AnimationState extends SectionVisibility {
  key: HeroAnimationKey;
  updatedAt: string | null;
}

/* — ثابت‌های نمایش — */

const PLATFORM_COLUMNS = [
  { field: "mobile", icon: Smartphone },
  { field: "tablet", icon: Tablet },
  { field: "desktop", icon: Monitor },
] as const;

/**
 * پیش‌نمایش کوچکِ هر سبک پس‌زمینه — نمای ایستای شماتیک (بدون انیمیشن)
 * با همان خانواده‌ی رنگ: «اتمی مشبک» (شبکه + هاله‌ها + ذرات) و
 * «تکنولوژی ۱» (مدارها + گره‌ها + جریان داده).
 */
function BackgroundPreview({ which }: { which: HomepageBackgroundKey }) {
  return (
    <div
      aria-hidden="true"
      className="relative h-24 w-full overflow-hidden rounded-xl border border-foreground/[0.06] bg-gradient-to-br from-teal-500/[0.08] via-background to-violet-500/[0.08] dark:border-white/[0.08]"
    >
      {which === "atomic-lattice" ? (
        <>
          {/* شبکه‌ی مشبک */}
          <div
            className="absolute inset-0 opacity-70"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(13,148,136,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(13,148,136,0.14) 1px, transparent 1px)",
              backgroundSize: "14px 14px",
              maskImage: "radial-gradient(ellipse at 50% 45%, black 45%, transparent 100%)",
              WebkitMaskImage:
                "radial-gradient(ellipse at 50% 45%, black 45%, transparent 100%)",
            }}
          />
          <span className="absolute -right-4 -top-6 size-16 rounded-full bg-teal-400/40 blur-xl dark:bg-teal-500/30" />
          <span className="absolute -bottom-8 left-6 size-20 rounded-full bg-violet-400/30 blur-xl dark:bg-violet-500/25" />
          <span className="absolute left-[30%] top-[30%] size-1.5 rounded-full bg-teal-500/70" />
          <span className="absolute left-[60%] top-[55%] size-1 rounded-full bg-emerald-500/70" />
          <span className="absolute left-[42%] top-[70%] size-1.5 rounded-full bg-violet-500/60" />
        </>
      ) : (
        <>
          {/* مدارهای الکترونیکی */}
          <svg
            className="absolute inset-0 size-full"
            viewBox="0 0 200 80"
            preserveAspectRatio="xMidYMid slice"
          >
            <path className="tech-trace" d="M-5 18 L60 18 L72 30 L130 30 L142 42 L205 42" />
            <path className="tech-trace tech-trace--soft" d="M205 62 L120 62 L108 50 L40 50 L28 62 L-5 62" />
            <path className="tech-trace" d="M30 -5 L30 28 L42 40 L42 60" />
            <circle className="tech-node" cx="60" cy="18" r="2.4" />
            <circle className="tech-node" cx="130" cy="30" r="2.4" />
            <circle className="tech-node" cx="120" cy="62" r="2" />
            <circle className="tech-node" cx="30" cy="28" r="2" />
            {/* پالس ایستا برای نشاندادن مفهوم */}
            <circle className="tech-pulse" cx="142" cy="42" r="2.4" />
            <circle className="tech-pulse--violet" cx="28" cy="62" r="2" />
          </svg>
          {/* جریان داده + گره */}
          <span className="absolute left-[70%] top-0 h-10 w-0.5 rounded-full bg-gradient-to-b from-transparent to-teal-500/50" />
          <span className="absolute left-[18%] top-[62%] flex size-2">
            <span className="absolute inset-0 rounded-full border border-violet-500/50" />
            <span className="relative size-2 rounded-full bg-violet-500" />
          </span>
          <span className="absolute -left-4 -top-4 size-14 rounded-full bg-teal-400/30 blur-lg dark:bg-teal-500/25" />
          <span className="font-mono absolute right-3 top-2 text-[0.55rem] font-black text-teal-600/70 dark:text-teal-300/70" dir="ltr">01</span>
        </>
      )}
    </div>
  );
}

/** وضعیت خلاصه‌ی هر سطر: کجا نمایان/مخفی است */
function summarize(v: SectionVisibility): string {
  const hidden = (["mobile", "tablet", "desktop"] as const).filter(
    (f) => !v[f]
  );
  if (hidden.length === 0) return "نمایان در همه‌ی پلتفرم‌ها";
  if (hidden.length === 3) return "مخفی در همه‌ی پلتفرم‌ها";
  return `مخفی در: ${hidden.map((f) => PLATFORM_LABELS[f].label).join("، ")}`;
}

/* ————————————————— زیرمجموعه‌ی «ویدئوی پس‌زمینه»ی هیرو ————————————————— */

const HERO_VIDEO_ACCEPT = "video/mp4,video/webm,video/ogg,video/quicktime,.mp4,.webm,.ogv,.mov";
const HERO_VIDEO_MAX_BYTES = 256 * 1024 * 1024;

/**
 * فیلد ویدئوی هیرو — آدرس یا آپلود مستقیم از سیستم یا «درج از گالری»،
 * همراه با پیش‌نمایش قابل پخش. (همان الگوی فیلدهای ویدئوی آزمون‌ها)
 */
function HeroVideoField({
  id,
  label,
  value,
  onChange,
  hint,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadUrl = useUploadUrl();

  async function handleUpload(file: File | undefined) {
    if (!file || uploading) return;
    if (file.size > HERO_VIDEO_MAX_BYTES) {
      toast.error("حجم ویدئو حداکثر ۲۵۶ مگابایت می‌تواند باشد.");
      return;
    }
    setUploading(true);
    setPct(0);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", "video");
      body.append("section", "settings");
      const data = await uploadWithProgress<{ url?: string }>(uploadUrl, body, {
        onProgress: (p) => setPct(p.percent),
      });
      if (!data?.url) throw new Error("خطا در بارگذاری ویدئو.");
      onChange(data.url);
      toast.success("ویدئو بارگذاری شد");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در بارگذاری ویدئو."
      );
    } finally {
      setUploading(false);
      setPct(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          dir="ltr"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="آدرس ویدئو یا بارگذاری از سیستم"
          className="min-w-40 flex-1 text-left"
          autoComplete="off"
          disabled={disabled || uploading}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => fileRef.current?.click()}
          className="shrink-0 rounded-lg text-[0.7rem] font-bold"
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          بارگذاری ویدئو
        </Button>
        <GalleryPickerButton
          onPick={(file) => {
            onChange(file.url);
            toast.success("ویدئو از گالری درج شد", {
              description: file.originalName || file.name || undefined,
            });
          }}
          categories={["video"]}
          label="از گالری"
          disabled={disabled || uploading}
        />
        {value.trim() ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange("")}
            aria-label={`حذف ویدئوی ${label}`}
            title="حذف ویدئو"
            className="shrink-0 text-muted-foreground hover:text-destructive"
          >
            <X className="size-4" />
          </Button>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept={HERO_VIDEO_ACCEPT}
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            void handleUpload(e.target.files?.[0]);
          }}
        />
      </div>
      {pct !== null ? (
        <UploadProgressBar percent={pct} label="در حال بارگذاری ویدئو…" />
      ) : null}
      {value.trim() ? (
        <video
          key={value.trim()}
          src={value.trim()}
          controls
          preload="metadata"
          className="aspect-video w-full max-w-xs rounded-xl border border-border bg-black"
        />
      ) : null}
      {hint ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/**
 * پیش‌نمایش زنده‌ی ویدئوی پس‌زمینه‌ی هیرو — ویدئو/Poster + لایه‌ی
 * Gradient Overlay با همان منطق رندر سایت + متن و دکمه‌ی نمونه.
 */
function HeroVideoPreview({ config }: { config: HeroVideoConfig }) {
  const src = config.desktop || config.mobile;
  return (
    <div className="relative h-48 overflow-hidden rounded-2xl border border-foreground/[0.08] bg-gradient-to-br from-teal-500/10 via-background to-violet-500/10 sm:h-56 dark:border-white/[0.08]">
      {config.poster ? (
        <img
          src={config.poster}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
      {src ? (
        <video
          key={src}
          src={src}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : !config.poster ? (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center">
          <p className="text-[0.7rem] font-bold leading-5 text-muted-foreground">
            هنوز ویدئو یا تصویر Poster انتخاب نشده — پس از انتخاب، پیش‌نمایش
            همین‌جا نمایش داده می‌شود.
          </p>
        </div>
      ) : null}
      {/* لایه‌ی Overlay — همان گرادیان سایت */}
      <div
        className="absolute inset-0"
        style={{
          background: heroVideoOverlayStyle(
            config.overlayColor,
            config.overlayOpacity
          ),
        }}
      />
      {/* متن و دکمه‌ی نمونه — شبیه لایه‌های هیرو */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center">
        <p className="max-w-[30ch] text-sm font-black leading-6 text-foreground sm:text-base">
          یادگیری هر مهارتی، سرمایه‌ی شما در آینده است
        </p>
        <span className="rounded-full bg-gradient-to-l from-teal-400 to-emerald-500 px-4 py-1.5 text-[0.7rem] font-black text-teal-950 shadow-lg shadow-teal-500/30">
          ثبت‌نام در دوره‌ها
        </span>
      </div>
    </div>
  );
}

/**
 * ویرایشگر ویدئوی پس‌زمینه‌ی هیرو — پیش‌نویس محلی + دکمه‌ی ذخیره:
 * فعال‌سازی، ویدئوی مجزای دسکتاپ/موبایل، تصویر Poster و رنگ/شفافیت
 * لایه‌ی Gradient Overlay همراه با پیش‌نمایش زنده.
 */
function HeroVideoEditor({
  saved,
  saving,
  onSave,
}: {
  saved: HeroVideoConfig;
  saving: boolean;
  onSave: (draft: HeroVideoConfig) => void;
}) {
  const [draft, setDraft] = useState<HeroVideoConfig>(saved);
  // پس از ذخیره/بارگذاری مجدد، پیش‌نویس با مقدار سرور همگام می‌ماند
  useEffect(() => setDraft(saved), [saved]);

  const dirty = useMemo(
    () =>
      draft.enabled !== saved.enabled ||
      draft.desktop !== saved.desktop ||
      draft.mobile !== saved.mobile ||
      draft.poster !== saved.poster ||
      draft.overlayColor !== saved.overlayColor ||
      draft.overlayOpacity !== saved.overlayOpacity,
    [draft, saved]
  );

  const colorInvalid =
    draft.overlayColor !== "" && !parseHexColor(draft.overlayColor);
  const autoColor = draft.overlayColor === "";

  function set<K extends keyof HeroVideoConfig>(
    key: K,
    value: HeroVideoConfig[K]
  ) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function save() {
    if (colorInvalid) {
      toast.error(
        "رنگ لایه‌ی Overlay معتبر نیست — کد هگز مثل #0f172a وارد کنید یا حالت «رنگ خودکار» را روشن کنید."
      );
      return;
    }
    if (draft.enabled && !draft.desktop && !draft.mobile) {
      toast.error(
        "برای فعال‌سازی ویدئوی پس‌زمینه، ابتدا ویدئوی دسکتاپ یا موبایل را تعیین کنید."
      );
      return;
    }
    onSave({ ...draft, overlayColor: draft.overlayColor.trim() });
  }

  return (
    <div className="space-y-4">
      {/* — فعال‌سازی — */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-foreground/[0.07] bg-background/60 p-3 dark:border-white/[0.08]">
        <Switch
          id="hero-video-enabled"
          checked={draft.enabled}
          onCheckedChange={(v) => set("enabled", v)}
          disabled={saving}
          aria-label="فعال‌سازی ویدئوی پس‌زمینه هیرو"
        />
        <div className="min-w-0 flex-1">
          <Label
            htmlFor="hero-video-enabled"
            className="cursor-pointer text-[0.8rem] font-black text-foreground"
          >
            فعال‌سازی ویدئوی پس‌زمینه
          </Label>
          <p className="mt-0.5 text-[0.68rem] leading-5 text-muted-foreground">
            ویدئو تمام پس‌زمینه‌ی بخش اول سایت را می‌پوشاند (خودکار، بی‌صدا
            و پیوسته) و متن‌ها و دکمه‌ها به‌صورت لایه‌ای روی آن قرار
            می‌گیرند. اگر مرورگر یا دستگاه پخش خودکار را پشتیبانی نکند،
            پس‌زمینه‌ی عادی سایت نمایش داده می‌شود.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* — ستون ویدئوها + Poster — */}
        <div className="space-y-4">
          <HeroVideoField
            id="hero-video-desktop"
            label="ویدئوی دسکتاپ (تبلت و بالاتر)"
            value={draft.desktop}
            onChange={(v) => set("desktop", v)}
            hint="نسبت افقی (مثل ۱۶:۹) و کدک H.264/mp4 — برای سرعت بارگذاری، ویدئوی کوتاه (۱۰ تا ۲۰ ثانیه) و کم‌حجم (ترجیحاً زیر ۸ مگابایت) به‌کار ببرید."
            disabled={saving}
          />
          <HeroVideoField
            id="hero-video-mobile"
            label="ویدئوی موبایل (اختیاری)"
            value={draft.mobile}
            onChange={(v) => set("mobile", v)}
            hint="نسخه‌ی سبک‌تر و عمودی‌تر برای عرض زیر ۷۶۸ پیکسل — خالی بماند یعنی همان ویدئوی دسکتاپ در موبایل هم پخش می‌شود."
            disabled={saving}
          />
          <ImageUrlField
            id="hero-video-poster"
            label="تصویر Poster (اختیاری)"
            value={draft.poster}
            onChange={(v) => set("poster", v)}
            hint="تا لحظه‌ی آماده‌شدن ویدئو نمایش داده می‌شود — برای شروع سریع‌تر صفحه توصیه می‌شود."
            previewClassName="h-20 w-32"
            section="settings"
          />
        </div>

        {/* — ستون لایه‌ی Overlay + پیش‌نمایش — */}
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-foreground/[0.07] bg-background/60 p-3 dark:border-white/[0.08]">
            <p className="text-[0.8rem] font-black text-foreground">
              لایه‌ی Gradient Overlay
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                id="hero-video-overlay-auto"
                checked={autoColor}
                onCheckedChange={(v) => set("overlayColor", v ? "" : "#0f172a")}
                disabled={saving}
                aria-label="رنگ خودکار لایه‌ی Overlay"
              />
              <div className="min-w-0 flex-1">
                <Label
                  htmlFor="hero-video-overlay-auto"
                  className="cursor-pointer text-xs font-bold text-foreground"
                >
                  رنگ خودکار (هماهنگ با تم سایت)
                </Label>
                <p className="mt-0.5 text-[0.65rem] leading-4 text-muted-foreground">
                  در تم روشن روشن و در تم تاریک تیره — همیشه هماهنگ با
                  رنگ‌بندی برند.
                </p>
              </div>
            </div>
            {!autoColor ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={colorInvalid ? "#0f172a" : draft.overlayColor}
                  onChange={(e) => set("overlayColor", e.target.value)}
                  aria-label="انتخاب رنگ لایه‌ی Overlay"
                  disabled={saving}
                  className="h-9 w-14 shrink-0 cursor-pointer rounded-lg border border-border bg-background p-1"
                />
                <Input
                  dir="ltr"
                  value={draft.overlayColor}
                  onChange={(e) => set("overlayColor", e.target.value)}
                  placeholder="#0f172a"
                  className="w-32 font-mono text-xs"
                  aria-label="کد هگز رنگ لایه‌ی Overlay"
                  autoComplete="off"
                  disabled={saving}
                />
                {colorInvalid ? (
                  <span className="text-[0.65rem] font-bold text-destructive">
                    کد هگز نامعتبر
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold">
                  شفافیت لایه
                </Label>
                <span className="text-xs font-black text-teal-700 dark:text-teal-300">
                  {faDigits(draft.overlayOpacity)}٪
                </span>
              </div>
              <Slider
                value={[draft.overlayOpacity]}
                min={0}
                max={HERO_VIDEO_OVERLAY_MAX}
                step={1}
                onValueChange={([v]) => set("overlayOpacity", v)}
                disabled={saving}
                aria-label="شفافیت لایه‌ی Overlay"
              />
              <p className="text-[0.65rem] leading-4 text-muted-foreground">
                بیشتر = ویدئو محوتر و متن‌ها خواناتر · کمتر = ویدئو
                برجسته‌تر. گرادیان به سمت پایین هیرو قوی‌تر می‌شود.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[0.8rem] font-black text-foreground">
              پیش‌نمایش زنده
            </p>
            <HeroVideoPreview config={draft} />
          </div>
        </div>
      </div>

      {/* — ذخیره — */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="rounded-xl font-bold"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          ذخیره‌ی تنظیمات ویدئو
        </Button>
        {dirty ? (
          <span className="text-[0.7rem] font-bold text-amber-600 dark:text-amber-300">
            تغییرات ذخیره‌نشده دارید
          </span>
        ) : (
          <span className="text-[0.7rem] font-bold text-muted-foreground/80">
            ذخیره شده — با رفرش صفحه‌ی اصلی اعمال می‌شود.
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * HomepageSectionsModule — مدیریت صفحه‌ی اول سایت.
 *
 * ۸ سکشن اصلی صفحه‌ی اول به‌صورت لیستی نمایش داده می‌شوند و روبروی هرکدام
 * سه سوئیچ (موبایل · تبلت · دسکتاپ) قرار دارد؛ با خاموش‌کردن هر سوئیچ،
 * همان سکشن در آن پلتفرم مخفی می‌شود (مثلاً: «نمونه سوالات» فقط در
 * دسکتاپ نمایان و در موبایل/تبلت مخفی). سوئیچ‌های سکشن «هیرو» کل
 * هیرو (متن، دکمه‌ها و همه‌چیز) را مخفی می‌کنند.
 *
 * سکشن «هیرو» زیرمجموعه‌ی «انیمیشن‌ها» دارد (دکمه‌ی بازشونده):
 * فقط انیمیشن «اتم ↔ اثر انگشت» با سه سوئیچ پلتفرمی کنترل می‌شود؛
 * نمادهای شناور (π، ∑، ∞، </>)، آیکون‌ها و متن‌ها همیشه نمایان
 * می‌مانند و با سوئیچ‌های انیمیشن مخفی نمی‌شوند.
 *
 * هر تغییر بلافاصله در سرور ذخیره می‌شود (PUT) و صفحه‌ی اصلی سایت در
 * رندر بعدی (رفرش) آن را اعمال می‌کند.
 */
export function HomepageSectionsModule() {
  const [sections, setSections] = useState<SectionState[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  /* زیرمجموعه‌ی «انیمیشن‌ها»ی هیرو */
  const [animations, setAnimations] = useState<AnimationState[] | null>(null);
  const [savingAnim, setSavingAnim] = useState<string | null>(null);
  const [heroOpen, setHeroOpen] = useState(false);

  /* زیرمجموعه‌ی «ویدئوی پس‌زمینه»ی هیرو — تنظیمات از /api/admin/hero-video */
  const [heroVideo, setHeroVideo] = useState<HeroVideoConfig | null>(null);
  const [heroVideoError, setHeroVideoError] = useState<string | null>(null);
  const [heroVideoOpen, setHeroVideoOpen] = useState(false);
  const [heroVideoSaving, setHeroVideoSaving] = useState(false);

  /* پس‌زمینه‌ی صفحه‌ی اول — سبک انتخابی */
  const [bgStyle, setBgStyle] = useState<HomepageBackgroundKey | null>(null);
  const [bgSaving, setBgSaving] = useState(false);

  /* بارگذاری اولیه */
  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ sections: SectionState[] }>(
        "/api/admin/homepage-sections"
      );
      setSections(data.sections);
    } catch (error) {
      toastApiError(error);
      setSections([]);
    }
    try {
      const data = await apiFetch<{ animations: AnimationState[] }>(
        "/api/admin/hero-animations"
      );
      setAnimations(data.animations);
    } catch (error) {
      toastApiError(error);
      setAnimations([]);
    }
    try {
      const data = await apiFetch<{ style: HomepageBackgroundKey }>(
        "/api/admin/homepage-background"
      );
      setBgStyle(data.style);
    } catch (error) {
      toastApiError(error);
      setBgStyle(null);
    }
    try {
      const data = await apiFetch<HeroVideoConfig>("/api/admin/hero-video");
      setHeroVideo(data);
      setHeroVideoError(null);
    } catch (error) {
      toastApiError(error);
      setHeroVideo(null);
      setHeroVideoError(
        error instanceof Error ? error.message : "خطا در دریافت تنظیمات ویدئوی هیرو."
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* تغییر یک سوئیچ سکشن — ذخیره‌ی فوری با به‌روزرسانی خوش‌بینانه */
  const toggle = useCallback(
    async (key: HomepageSectionKey, field: keyof SectionVisibility, next: boolean) => {
      const current = sections?.find((s) => s.key === key);
      if (!current) return;
      const updated: SectionState = { ...current, [field]: next };

      // خوش‌بینانه: سوئیچ فوری جابه‌جا می‌شود
      setSections((list) =>
        list ? list.map((s) => (s.key === key ? updated : s)) : list
      );
      setSaving(`${key}:${field}`);

      try {
        await apiFetch<SectionState>("/api/admin/homepage-sections", {
          method: "PUT",
          body: JSON.stringify({
            key,
            mobile: updated.mobile,
            tablet: updated.tablet,
            desktop: updated.desktop,
          }),
        });
        toast.success(
          `سکشن «${
            HOMEPAGE_SECTIONS.find((s) => s.key === key)?.label ?? key
          }» ${next ? "نمایان" : "مخفی"} شد در ${
            PLATFORM_LABELS[field].label
          } — با رفرش سایت اعمال می‌شود.`
        );
      } catch (error) {
        // شکست: برگرداندن سوئیچ به وضعیت قبلی
        setSections((list) =>
          list ? list.map((s) => (s.key === key ? current : s)) : list
        );
        toastApiError(error);
      } finally {
        setSaving(null);
      }
    },
    [sections]
  );

  /* تغییر یک سوئیچ انیمیشن هیرو — همان الگو با endpoint انیمیشن‌ها */
  const toggleAnimation = useCallback(
    async (key: HeroAnimationKey, field: keyof SectionVisibility, next: boolean) => {
      const current = animations?.find((s) => s.key === key);
      if (!current) return;
      const updated: AnimationState = { ...current, [field]: next };

      setAnimations((list) =>
        list ? list.map((s) => (s.key === key ? updated : s)) : list
      );
      setSavingAnim(`${key}:${field}`);

      try {
        await apiFetch<AnimationState>("/api/admin/hero-animations", {
          method: "PUT",
          body: JSON.stringify({
            key,
            mobile: updated.mobile,
            tablet: updated.tablet,
            desktop: updated.desktop,
          }),
        });
        toast.success(
          `انیمیشن «${
            HERO_ANIMATIONS.find((s) => s.key === key)?.label ?? key
          }» ${next ? "روشن" : "خاموش"} شد در ${
            PLATFORM_LABELS[field].label
          } — با رفرش سایت اعمال می‌شود.`
        );
      } catch (error) {
        setAnimations((list) =>
          list ? list.map((s) => (s.key === key ? current : s)) : list
        );
        toastApiError(error);
      } finally {
        setSavingAnim(null);
      }
    },
    [animations]
  );

  /* انتخاب سبک پس‌زمینه — ذخیره‌ی فوری با به‌روزرسانی خوش‌بینانه */
  const selectBackground = useCallback(
    async (next: HomepageBackgroundKey) => {
      if (bgSaving || bgStyle === next) return;
      const prev = bgStyle;
      setBgStyle(next);
      setBgSaving(true);
      try {
        await apiFetch("/api/admin/homepage-background", {
          method: "PUT",
          body: JSON.stringify({ style: next }),
        });
        toast.success(
          `پس‌زمینه‌ی «${
            HOMEPAGE_BACKGROUNDS.find((b) => b.key === next)?.label ?? next
          }» فعال شد — با رفرش صفحه‌ی اصلی اعمال می‌شود.`
        );
      } catch (error) {
        setBgStyle(prev);
        toastApiError(error);
      } finally {
        setBgSaving(false);
      }
    },
    [bgSaving, bgStyle]
  );

  /* ذخیره‌ی تنظیمات ویدئوی پس‌زمینه‌ی هیرو — PUT /api/admin/hero-video */
  const saveHeroVideo = useCallback(
    async (draft: HeroVideoConfig) => {
      if (heroVideoSaving) return;
      setHeroVideoSaving(true);
      try {
        const data = await apiFetch<HeroVideoConfig>("/api/admin/hero-video", {
          method: "PUT",
          body: JSON.stringify(draft),
        });
        setHeroVideo(data);
        setHeroVideoError(null);
        toast.success(
          data.enabled
            ? "تنظیمات ویدئوی پس‌زمینه‌ی هیرو ذخیره شد — با رفرش صفحه‌ی اصلی اعمال می‌شود."
            : "تنظیمات ذخیره شد (ویدئوی پس‌زمینه فعلاً غیرفعال است)."
        );
      } catch (error) {
        toastApiError(error);
      } finally {
        setHeroVideoSaving(false);
      }
    },
    [heroVideoSaving]
  );

  const summary = useMemo(
    () => (key: HomepageSectionKey) => {
      const s = sections?.find((x) => x.key === key);
      return s ? summarize(s) : "";
    },
    [sections]
  );

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="مدیریت صفحه اول سایت"
        description="سکشن‌های صفحه‌ی اصلی، انیمیشن‌های هیرو و پس‌زمینه به تفکیک پلتفرم — سوئیچ‌های سکشن کل سکشن را مخفی می‌کنند؛ سوئیچ‌های انیمیشن‌ها صحنه‌ی اتم ↔ اثر انگشت، نمادهای شناور هیرو و آیکون‌های شناور پس‌زمینه را جداگانه کنترل می‌کنند."
      />

      {/* راهنمای بریک‌پوینت‌ها */}
      <Card className="border-teal-600/20 bg-teal-500/[0.04] dark:border-teal-400/20 dark:bg-teal-400/[0.05]">
        <CardContent className="flex items-start gap-3 p-4">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-700 dark:text-teal-300">
            <Info className="size-4.5" />
          </span>
          <div className="min-w-0 text-xs leading-6 text-muted-foreground">
            محدوده‌ی هر پلتفرم:{" "}
            <span className="font-bold text-foreground">
              موبایل &lt; ۷۶۸px
            </span>{" "}
            ·{" "}
            <span className="font-bold text-foreground">
              تبلت ۷۶۸ تا ۱۰۲۳px
            </span>{" "}
            ·{" "}
            <span className="font-bold text-foreground">
              دسکتاپ ≥ ۱۰۲۴px
            </span>
            . سکشن «هیرو» دو گروه سوئیچ جدا دارد: سوئیچ‌های خودِ سطر هیرو کل
            سکشن هیرو را مخفی می‌کنند و زیرمجموعه‌ی «انیمیشن‌ها» سه چیز را
            جداگانه کنترل می‌کند: صحنه‌ی «اتم ↔ اثر انگشت» (پیش‌فرض خاموش)،
            نمادهای شناور هیرو (π، ∑، ∞، √x، λ، &lt;/&gt;) و آیکون‌های شناور
            پس‌زمینه‌ی «اتمی مشبک» (مغز، کد، …) — متن‌ها همیشه نمایان می‌مانند.
            تغییرات بلافاصله ذخیره می‌شوند و در رفرش بعدی صفحه‌ی اصلی
            سایت اعمال می‌گردند.
          </div>
        </CardContent>
      </Card>

      {/* ————— پس‌زمینه‌ی صفحه‌ی اول — سوئیچ بین سبک‌ها ————— */}
      <section aria-label="پس‌زمینه‌ی صفحه‌ی اول">
        <Card className="border-teal-600/20 bg-teal-500/[0.04] dark:border-teal-400/20 dark:bg-teal-400/[0.05]">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-700 dark:text-teal-300">
                <Palette className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-black text-foreground">پس‌زمینه</h3>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  سبک پس‌زمینه‌ی تزئینی پشت صفحه‌ی اول — المان‌های متحرک هر
                  سبک فقط در دسکتاپ فعال‌اند؛ موبایل و تبلت نسخه‌ی ایستا را
                  می‌بینند. تغییرات بلافاصله ذخیره می‌شوند.
                </p>
              </div>
              {bgSaving ? (
                <Loader2 className="size-4 animate-spin text-teal-600 dark:text-teal-300" />
              ) : null}
            </div>

            <div
              role="radiogroup"
              aria-label="انتخاب سبک پس‌زمینه"
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              {HOMEPAGE_BACKGROUNDS.map((bg) => {
                const selected = bgStyle === bg.key;
                return (
                  <button
                    key={bg.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void selectBackground(bg.key)}
                    disabled={bgSaving || bgStyle === null}
                    className={cn(
                      "group relative overflow-hidden rounded-2xl border-2 p-3 text-right transition-all duration-200 disabled:cursor-not-allowed",
                      selected
                        ? "border-teal-500/60 bg-teal-500/[0.06] shadow-lg shadow-teal-500/10 dark:border-teal-400/60 dark:bg-teal-400/[0.07]"
                        : "border-foreground/[0.08] bg-background/60 hover:border-teal-500/35 dark:border-white/[0.08]"
                    )}
                  >
                    {/* نشان انتخاب */}
                    {selected ? (
                      <span className="absolute left-3 top-3 flex size-6 items-center justify-center rounded-full bg-teal-600 text-white shadow-md shadow-teal-500/30 dark:bg-teal-400 dark:text-black">
                        <Check className="size-3.5" strokeWidth={3} />
                      </span>
                    ) : null}

                    {/* پیش‌نمایش کوچک */}
                    <BackgroundPreview which={bg.key} />

                    <p className="mt-3 text-sm font-black text-foreground">
                      {bg.label}
                    </p>
                    <p className="mt-1 text-[0.7rem] leading-5 text-muted-foreground">
                      {bg.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* جدول سکشن‌ها × سوئیچ‌ها */}
      {sections === null ? (
        /* اسکلتون بارگذاری */
        <div className="space-y-2">
          {HOMEPAGE_SECTIONS.map((s) => (
            <div key={s.key} className="flex items-center gap-4 rounded-xl border border-foreground/[0.07] p-4">
              <Skeleton className="size-10 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <div className="hidden gap-6 sm:flex">
                <Skeleton className="h-6 w-11" />
                <Skeleton className="h-6 w-11" />
                <Skeleton className="h-6 w-11" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-foreground/[0.07] dark:border-white/[0.08]">
          <Table>
            <TableHeader>
              <TableRow className="bg-foreground/[0.03] hover:bg-foreground/[0.03] dark:bg-white/[0.03]">
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead>سکشن صفحه‌ی اول</TableHead>
                {PLATFORM_COLUMNS.map(({ field, icon: ColIcon }) => (
                  <TableHead key={field} className="w-24 text-center">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <ColIcon className="size-3.5 text-teal-600 dark:text-teal-300" />
                      {PLATFORM_LABELS[field].label}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {HOMEPAGE_SECTIONS.map((def, index) => {
                const state = sections.find((s) => s.key === def.key);
                const Icon = def.icon;
                const isHero = def.key === "hero";
                return (
                  <Fragment key={def.key}>
                    <TableRow className="group">
                      <TableCell className="text-center text-xs font-bold text-muted-foreground">
                        {index + 1}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl text-teal-950 shadow-md shadow-teal-500/20",
                              tileGradient
                            )}
                          >
                            <Icon className="size-5" strokeWidth={2.1} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-black text-foreground">
                                {def.label}
                              </p>
                              {isHero ? (
                                <>
                                  {/* دکمه‌ی بازشونده‌ی زیرمجموعه‌ی «انیمیشن‌ها» —
                                     فقط سطر هیرو */}
                                  <button
                                    type="button"
                                    onClick={() => setHeroOpen((v) => !v)}
                                    aria-expanded={heroOpen}
                                    aria-controls="hero-animations-sub"
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.7rem] font-bold transition-colors",
                                      heroOpen
                                        ? "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:border-teal-400/40 dark:bg-teal-400/10 dark:text-teal-200"
                                        : "border-foreground/[0.12] bg-foreground/[0.03] text-muted-foreground hover:border-teal-500/40 hover:text-teal-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-teal-400/40 dark:hover:text-teal-200"
                                    )}
                                  >
                                    <ChevronDown
                                      className={cn(
                                        "size-3.5 transition-transform duration-200",
                                        heroOpen && "rotate-180"
                                      )}
                                    />
                                    انیمیشن‌ها
                                  </button>
                                  {/* دکمه‌ی بازشونده‌ی زیرمجموعه‌ی «ویدئوی
                                      پس‌زمینه» — فقط سطر هیرو؛ نشان
                                      «فعال» وقتی ویدئو روشن است */}
                                  <button
                                    type="button"
                                    onClick={() => setHeroVideoOpen((v) => !v)}
                                    aria-expanded={heroVideoOpen}
                                    aria-controls="hero-video-sub"
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.7rem] font-bold transition-colors",
                                      heroVideoOpen
                                        ? "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:border-teal-400/40 dark:bg-teal-400/10 dark:text-teal-200"
                                        : "border-foreground/[0.12] bg-foreground/[0.03] text-muted-foreground hover:border-teal-500/40 hover:text-teal-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-teal-400/40 dark:hover:text-teal-200"
                                    )}
                                  >
                                    <ChevronDown
                                      className={cn(
                                        "size-3.5 transition-transform duration-200",
                                        heroVideoOpen && "rotate-180"
                                      )}
                                    />
                                    ویدئوی پس‌زمینه
                                    {heroVideo?.enabled ? (
                                      <span className="rounded-full bg-teal-600 px-1.5 py-px text-[0.55rem] font-black text-white dark:bg-teal-400 dark:text-black">
                                        فعال
                                      </span>
                                    ) : null}
                                  </button>
                                </>
                              ) : null}
                            </div>
                            <p className="mt-1 hidden max-w-xl text-xs leading-5 text-muted-foreground md:block">
                              {def.description}
                            </p>
                            <p
                              className={cn(
                                "mt-1.5 text-[0.65rem] font-bold",
                                state && (state.mobile && state.tablet && state.desktop)
                                  ? "text-muted-foreground/80"
                                  : "text-amber-600 dark:text-amber-300"
                              )}
                            >
                              {state ? summary(def.key) : "—"}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      {PLATFORM_COLUMNS.map(({ field }) => {
                        const cellSaving =
                          saving === `${def.key}:${field}`;
                        return (
                          <TableCell key={field} className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {cellSaving ? (
                                <Loader2 className="size-4 animate-spin text-muted-foreground" />
                              ) : null}
                              <Switch
                                checked={state ? state[field] : true}
                                onCheckedChange={(next) =>
                                  void toggle(def.key, field, next)
                                }
                                disabled={!state || cellSaving}
                                aria-label={`${PLATFORM_LABELS[field].label} — ${def.label}`}
                              />
                            </div>
                          </TableCell>
                        );
                      })}
                    </TableRow>

                    {/* زیرمجموعه‌ی «انیمیشن‌ها» — فقط سطر هیرو، بازشونده */}
                    {isHero && heroOpen ? (
                      <TableRow
                        key="hero-animations"
                        className="bg-teal-500/[0.035] hover:bg-teal-500/[0.035] dark:bg-teal-400/[0.04]"
                      >
                        <TableCell colSpan={5} className="p-0">
                          <div
                            id="hero-animations-sub"
                            className="border-t border-teal-500/15 px-4 pb-4 pt-3 dark:border-teal-400/15 md:px-6"
                          >
                            {/* عنوان زیرمجموعه */}
                            <p className="mb-3 flex flex-wrap items-center gap-2 text-xs font-black text-teal-700 dark:text-teal-200">
                              <span aria-hidden="true">—</span>
                              انیمیشن‌ها
                              <span className="font-normal text-muted-foreground">
                                (زیرمجموعه‌ی هیرو — جدا از سوئیچ‌های خودِ هیرو؛ صحنه‌ی اتم ↔ اثر انگشت، نمادهای شناور هیرو و آیکون‌های شناور پس‌زمینه)
                              </span>
                            </p>

                            {animations === null ? (
                              <div className="space-y-2">
                                {HERO_ANIMATIONS.map((a) => (
                                  <div
                                    key={a.key}
                                    className="flex items-center gap-4 rounded-xl border border-foreground/[0.07] bg-background/60 p-3"
                                  >
                                    <Skeleton className="size-8 rounded-lg" />
                                    <div className="flex-1 space-y-1.5">
                                      <Skeleton className="h-3.5 w-32" />
                                      <Skeleton className="h-3 w-56 max-w-full" />
                                    </div>
                                    <div className="hidden gap-6 sm:flex">
                                      <Skeleton className="h-6 w-11" />
                                      <Skeleton className="h-6 w-11" />
                                      <Skeleton className="h-6 w-11" />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="grid gap-2">
                                {HERO_ANIMATIONS.map((a) => {
                                  const animState = animations.find(
                                    (s) => s.key === a.key
                                  );
                                  const AnimIcon = a.icon;
                                  return (
                                    <div
                                      key={a.key}
                                      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-foreground/[0.07] bg-background/60 p-3 dark:border-white/[0.08]"
                                    >
                                      <span
                                        className={cn(
                                          "flex size-8 shrink-0 items-center justify-center rounded-lg text-teal-950 shadow-md shadow-teal-500/20",
                                          tileGradient
                                        )}
                                      >
                                        <AnimIcon className="size-4" strokeWidth={2.1} />
                                      </span>
                                      <div className="min-w-[9rem] flex-1">
                                        <p className="text-[0.8rem] font-black text-foreground">
                                          {a.label}
                                        </p>
                                        <p className="mt-0.5 hidden text-[0.68rem] leading-5 text-muted-foreground sm:block">
                                          {a.description}
                                        </p>
                                        <p
                                          className={cn(
                                            "mt-1 text-[0.62rem] font-bold",
                                            animState &&
                                              animState.mobile &&
                                              animState.tablet &&
                                              animState.desktop
                                              ? "text-muted-foreground/80"
                                              : "text-amber-600 dark:text-amber-300"
                                          )}
                                        >
                                          {animState
                                            ? summarize(animState)
                                            : "—"}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-3 sm:gap-5">
                                        {PLATFORM_COLUMNS.map(({ field }) => {
                                          const cellSaving =
                                            savingAnim === `${a.key}:${field}`;
                                          return (
                                            <div
                                              key={field}
                                              className="flex w-16 flex-col items-center gap-1 sm:w-20"
                                            >
                                              <span className="flex items-center gap-1 text-[0.62rem] font-bold text-muted-foreground sm:hidden">
                                                {PLATFORM_LABELS[field].label}
                                              </span>
                                              <div className="flex items-center gap-1.5">
                                                {cellSaving ? (
                                                  <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                                                ) : null}
                                                <Switch
                                                  checked={
                                                    animState
                                                      ? animState[field]
                                                      : true
                                                  }
                                                  onCheckedChange={(next) =>
                                                    void toggleAnimation(
                                                      a.key,
                                                      field,
                                                      next
                                                    )
                                                  }
                                                  disabled={
                                                    !animState || cellSaving
                                                  }
                                                  aria-label={`${PLATFORM_LABELS[field].label} — انیمیشن ${a.label}`}
                                                />
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                    {/* زیرمجموعه‌ی «ویدئوی پس‌زمینه» — فقط سطر هیرو، بازشونده:
                        تنظیمات ویدئوی پس‌زمینه‌ی هیرو (فعال‌سازی، ویدئوی
                        مجزای دسکتاپ/موبایل، Poster و لایه‌ی Overlay) */}
                    {isHero && heroVideoOpen ? (
                      <TableRow
                        key="hero-video"
                        className="bg-teal-500/[0.035] hover:bg-teal-500/[0.035] dark:bg-teal-400/[0.04]"
                      >
                        <TableCell colSpan={5} className="p-0">
                          <div
                            id="hero-video-sub"
                            className="border-t border-teal-500/15 px-4 pb-4 pt-3 dark:border-teal-400/15 md:px-6"
                          >
                            {/* عنوان زیرمجموعه */}
                            <p className="mb-3 flex flex-wrap items-center gap-2 text-xs font-black text-teal-700 dark:text-teal-200">
                              <span aria-hidden="true">—</span>
                              ویدئوی پس‌زمینه
                              <span className="font-normal text-muted-foreground">
                                (زیرمجموعه‌ی هیرو — پوشش کامل پس‌زمینه‌ی بخش اول سایت با ویدئو؛ ویدئوی مجزای دسکتاپ/موبایل، تصویر Poster و لایه‌ی Gradient Overlay با رنگ و شفافیتِ قابل تنظیم)
                              </span>
                            </p>

                            {heroVideo === null ? (
                              heroVideoError ? (
                                <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-6 text-center">
                                  <p className="text-xs font-bold text-destructive">
                                    {heroVideoError}
                                  </p>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="rounded-xl text-xs font-bold"
                                    onClick={() => void load()}
                                  >
                                    تلاش مجدد
                                  </Button>
                                </div>
                              ) : (
                                /* اسکلتون بارگذاری */
                                <div className="space-y-3">
                                  <Skeleton className="h-14 w-full rounded-xl" />
                                  <div className="grid gap-3 lg:grid-cols-2">
                                    <div className="space-y-3">
                                      <Skeleton className="h-28 w-full rounded-xl" />
                                      <Skeleton className="h-28 w-full rounded-xl" />
                                    </div>
                                    <Skeleton className="h-64 w-full rounded-xl" />
                                  </div>
                                </div>
                              )
                            ) : (
                              <HeroVideoEditor
                                saved={heroVideo}
                                saving={heroVideoSaving}
                                onSave={(draft) => void saveHeroVideo(draft)}
                              />
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
