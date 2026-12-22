"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ConfirmDelete } from "@/components/admin/shared/confirm-delete";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { ImageUrlField } from "@/components/admin/shared/image-url-field";
import { FontPicker } from "@/components/admin/shared/font-picker";
import { JalaliDateTimeField } from "@/components/admin/shared/jalali-datetime-field";
import { PromoFestivity } from "@/components/site/promo-banner";
import { btnGradient } from "@/components/admin/shared/styles";
import {
  PROMO_PAGES,
  PROMO_STATUS_LABELS,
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
  formatTehranJalali,
  isValidHexColor,
  type PromoPageKey,
  type PromoStatus,
} from "@/lib/promo-banner";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * ماژول «بنر تخفیف» — مدیریت کمپین‌های بنر زمان‌دار بالای هدر سایت.
 *
 *  • لیست کمپین‌ها با وضعیت زمانی (پیش‌نویس/زمان‌بندی‌شده/فعال/منقضی)
 *  • ایجاد/ویرایش: محتوا (عنوان، توضیح، عنوان موبایل، کد تخفیف، لینک)،
 *    تصویر (آپلود/تعویض/حذف)، زمان‌بندی جلالی (به وقت تهران)، صفحات،
 *    ظاهر (ارتفاع جداگانه دسکتاپ/موبایل + رنگ‌ها + انیمیشن + فونت و
 *    اندازه‌ی متن‌ها) با پیش‌نمایش زنده‌ی دسکتاپ و موبایل
 *  • انتشار/لغو انتشار؛ تداخل زمان‌بندی صفحات مشترک سمت سرور رد و
 *    نمایش داده می‌شود (هر صفحه در هر لحظه فقط یک بنر).
 */

interface DiscountCodeOption {
  id: string;
  code: string;
  value: number;
  valueType: string;
  active: boolean;
  expiresAt: string | null;
}

interface PromoBannerRow {
  id: string;
  title: string;
  description: string;
  mobileTitle: string;
  discountCodeId: string | null;
  discountCode: DiscountCodeOption | null;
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
  startsAt: string;
  endsAt: string;
  pages: PromoPageKey[];
  published: boolean;
  status: PromoStatus;
  createdAt: string;
  updatedAt: string;
}

interface BannerForm {
  title: string;
  description: string;
  mobileTitle: string;
  discountCodeId: string;
  linkUrl: string;
  imageUrl: string;
  desktopHeight: string;
  mobileHeight: string;
  desktopImageWidth: string;
  desktopImageHeight: string;
  mobileImageWidth: string;
  mobileImageHeight: string;
  mobileImageEnabled: boolean;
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
  titleSize: string;
  descSize: string;
  mobileTitleSize: string;
  codeSize: string;
  timerSize: string;
  startsAt: string;
  endsAt: string;
  pages: PromoPageKey[];
  published: boolean;
}

const STATUS_BADGES: Record<PromoStatus, string> = {
  draft:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  scheduled:
    "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300",
  active:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  expired:
    "border-foreground/15 bg-foreground/[0.05] text-muted-foreground dark:border-white/15 dark:bg-white/[0.05]",
};

function toInt(v: string): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : 0;
}

function clampInt(v: string, min: number, max: number, fallback: number): number {
  const n = toInt(v) || fallback;
  return Math.min(max, Math.max(min, n));
}

function rowToForm(row: PromoBannerRow): BannerForm {
  return {
    title: row.title,
    description: row.description,
    mobileTitle: row.mobileTitle,
    discountCodeId: row.discountCodeId ?? "",
    linkUrl: row.linkUrl,
    imageUrl: row.imageUrl,
    desktopHeight: String(row.desktopHeight),
    mobileHeight: String(row.mobileHeight),
    desktopImageWidth: String(row.desktopImageWidth),
    desktopImageHeight: String(row.desktopImageHeight),
    mobileImageWidth: row.mobileImageWidth > 0 ? String(row.mobileImageWidth) : "96",
    mobileImageHeight: row.mobileImageHeight > 0 ? String(row.mobileImageHeight) : "48",
    mobileImageEnabled: row.mobileImageWidth > 0 && row.mobileImageHeight > 0,
    imageFit: row.imageFit,
    imageScale: row.imageScale,
    bgColor: row.bgColor,
    textColor: row.textColor,
    accentColor: row.accentColor,
    timerColor: row.timerColor,
    animation: row.animation,
    dismissible: row.dismissible,
    collapseOnScroll: row.collapseOnScroll,
    scrollThreshold: row.scrollThreshold,
    secondsMode: row.secondsMode,
    animationStyle: row.animationStyle,
    animationIntensity: row.animationIntensity,
    imagePosition: row.imagePosition,
    fontKey: row.fontKey,
    titleSize: String(row.titleSize),
    descSize: String(row.descSize),
    mobileTitleSize: String(row.mobileTitleSize),
    codeSize: String(row.codeSize),
    timerSize: String(row.timerSize),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    pages: row.pages ?? [],
    published: row.published,
  };
}

function emptyForm(): BannerForm {
  return {
    title: "",
    description: "",
    mobileTitle: "",
    discountCodeId: "",
    linkUrl: "",
    imageUrl: "",
    desktopHeight: "48",
    mobileHeight: "64",
    desktopImageWidth: "160",
    desktopImageHeight: "36",
    mobileImageWidth: "96",
    mobileImageHeight: "48",
    mobileImageEnabled: false,
    imageFit: "cover",
    imageScale: 100,
    bgColor: "#0b5138",
    textColor: "#ffffff",
    accentColor: "#ffd166",
    timerColor: "#ffe9a8",
    animation: true,
    dismissible: true,
    collapseOnScroll: true,
    scrollThreshold: 80,
    secondsMode: "always",
    animationStyle: "confetti",
    animationIntensity: 50,
    imagePosition: "center",
    fontKey: "",
    titleSize: "15",
    descSize: "12",
    mobileTitleSize: "13",
    codeSize: "13",
    timerSize: "13",
    startsAt: "",
    endsAt: "",
    pages: ["home", "courses"],
    published: false,
  };
}

function formToPayload(form: BannerForm) {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    mobileTitle: form.mobileTitle.trim(),
    discountCodeId: form.discountCodeId,
    linkUrl: form.linkUrl.trim(),
    imageUrl: form.imageUrl.trim(),
    desktopHeight: clampInt(form.desktopHeight, PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX, 48),
    mobileHeight: clampInt(form.mobileHeight, PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX, 64),
    desktopImageWidth: clampInt(form.desktopImageWidth, PROMO_IMAGE_WIDTH_MIN, PROMO_IMAGE_WIDTH_MAX, 160),
    desktopImageHeight: clampInt(
      form.desktopImageHeight,
      PROMO_IMAGE_HEIGHT_MIN,
      Math.min(PROMO_IMAGE_HEIGHT_MAX, clampInt(form.desktopHeight, PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX, 48) - 4),
      36,
    ),
    mobileImageWidth: form.mobileImageEnabled
      ? clampInt(form.mobileImageWidth, PROMO_MOBILE_IMAGE_WIDTH_MIN, PROMO_MOBILE_IMAGE_WIDTH_MAX, 96)
      : 0,
    mobileImageHeight: form.mobileImageEnabled
      ? clampInt(
          form.mobileImageHeight,
          PROMO_MOBILE_IMAGE_HEIGHT_MIN,
          Math.min(PROMO_MOBILE_IMAGE_HEIGHT_MAX, clampInt(form.mobileHeight, PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX, 64) - 8),
          48,
        )
      : 0,
    imageFit: (PROMO_IMAGE_FITS as readonly string[]).includes(form.imageFit) ? form.imageFit : "cover",
    imageScale: Math.min(PROMO_IMAGE_SCALE_MAX, Math.max(PROMO_IMAGE_SCALE_MIN, Math.round(form.imageScale) || 100)),
    bgColor: form.bgColor,
    textColor: form.textColor,
    accentColor: form.accentColor,
    timerColor: form.timerColor,
    animation: form.animation,
    dismissible: form.dismissible,
    collapseOnScroll: form.collapseOnScroll,
    scrollThreshold: form.scrollThreshold,
    secondsMode: form.secondsMode,
    animationStyle: form.animationStyle,
    animationIntensity: form.animationIntensity,
    imagePosition: form.imagePosition,
    fontKey: form.fontKey,
    titleSize: clampInt(form.titleSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 15),
    descSize: clampInt(form.descSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 12),
    mobileTitleSize: clampInt(form.mobileTitleSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13),
    codeSize: clampInt(form.codeSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13),
    timerSize: clampInt(form.timerSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13),
    startsAt: form.startsAt,
    endsAt: form.endsAt,
    pages: form.pages,
    published: form.published,
  };
}

/** برچسب کمپین تخفیف کد */
function codeValueLabel(code: DiscountCodeOption): string {
  return code.valueType === "percent"
    ? `٪${faDigits(code.value)}`
    : `${code.value.toLocaleString("fa-IR")} تومان`;
}

/* ————————————— پیش‌نمایش زنده‌ی بنر ————————————— */

function BannerPreview({ form, variant }: { form: BannerForm; variant: "desktop" | "mobile" }) {
  const height =
    variant === "desktop"
      ? clampInt(form.desktopHeight, PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX, 48)
      : clampInt(form.mobileHeight, PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX, 64);

  /** باکس تصویر با ابعاد شخصی‌سازی‌شده — در پیش‌نمایش ~نصف مقیاس */
  const imgBox = (scale: number) => {
    if (!form.imageUrl) return null;
    if (variant === "desktop") {
      const w = clampInt(form.desktopImageWidth, PROMO_IMAGE_WIDTH_MIN, PROMO_IMAGE_WIDTH_MAX, 160);
      const h = clampInt(form.desktopImageHeight, PROMO_IMAGE_HEIGHT_MIN, PROMO_IMAGE_HEIGHT_MAX, 36);
      return { w: Math.max(20, Math.round(w * scale)), h: Math.max(12, Math.round(Math.min(h, height - 4) * scale)), scale };
    }
    if (!form.mobileImageEnabled) return null;
    const w = clampInt(form.mobileImageWidth, PROMO_MOBILE_IMAGE_WIDTH_MIN, PROMO_MOBILE_IMAGE_WIDTH_MAX, 96);
    const h = clampInt(form.mobileImageHeight, PROMO_MOBILE_IMAGE_HEIGHT_MIN, PROMO_MOBILE_IMAGE_HEIGHT_MAX, 48);
    return { w: Math.round(w * scale), h: Math.round(Math.min(h, height - 8) * scale), scale };
  };
  const box = imgBox(variant === "desktop" ? 0.5 : 0.7);
  const fitClass =
    form.imageFit === "contain" ? "object-contain" : form.imageFit === "fill" ? "object-fill" : "object-cover";

  const timerBoxes = (
    <div dir="ltr" className="flex items-center gap-1">
      {["۰۵", "۰۸", "۲۴", "۱۰"].map((v, i) => (
        <span
          key={i}
          className="flex min-w-[2rem] flex-col items-center rounded px-1 leading-tight"
          style={{
            fontSize: `${clampInt(form.timerSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13) - 3}px`,
            color: form.timerColor,
            background: "rgba(255,255,255,0.10)",
            border: `1px solid ${form.timerColor}33`,
          }}
        >
          <span className="font-black tabular-nums">{v}</span>
        </span>
      ))}
    </div>
  );

  return (
    <div
      dir="rtl"
      className="relative isolate w-full overflow-hidden rounded-xl"
      style={{ background: form.bgColor, color: form.textColor }}
      role="img"
      aria-label={`پیش‌نمایش بنر — ${variant === "desktop" ? "دسکتاپ" : "موبایل"}`}
    >
      {form.animation && <PromoFestivity accent={form.accentColor} mode={form.animationStyle} intensity={form.animationIntensity} isDesktop={variant === "desktop"} percentLabel={null} />}
      {variant === "desktop" ? (
        <div className="relative flex items-center gap-2 px-2" style={{ height }}>
          {box ? (
            <span
              className={`relative shrink-0 overflow-hidden rounded-md ring-1 ring-inset ring-white/15 ${fitClass}`}
              style={{ width: box.w, height: box.h }}
            >
              <Image
                src={form.imageUrl}
                alt=""
                fill
                sizes="200px"
                style={{
                  objectPosition: form.imagePosition,
                  transform: form.imageScale > 100 ? `scale(${form.imageScale / 100})` : undefined,
                }}
              />
            </span>
          ) : (
            <Megaphone className="size-4 shrink-0" style={{ color: form.accentColor }} />
          )}
          <span
            className="min-w-0 flex-1 truncate font-black"
            style={{ fontSize: `${clampInt(form.titleSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 15) - 3}px` }}
          >
            {form.title.trim() || "عنوان جشنواره"}
          </span>
          <span
            className="hidden truncate opacity-80 xl:inline"
            style={{ fontSize: `${clampInt(form.descSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 12) - 3}px` }}
          >
            {form.description.trim() || "توضیح کوتاه پیشنهاد"}
          </span>
          {form.discountCodeId ? (
            <span
              className="shrink-0 rounded-md px-2 py-0.5 font-black"
              style={{
                fontSize: `${clampInt(form.codeSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13) - 3}px`,
                color: form.bgColor,
                background: form.accentColor,
              }}
              dir="ltr"
            >
              CODE · کپی
            </span>
          ) : null}
          {timerBoxes}
        </div>
      ) : (
        <div className="relative flex w-full flex-col justify-center gap-1 px-2" style={{ minHeight: height }}>
          <div className="flex items-center gap-1">
            {box ? (
              <span
                className={`relative shrink-0 overflow-hidden rounded ring-1 ring-inset ring-white/15 ${fitClass}`}
                style={{ width: box.w, height: box.h }}
              >
                <Image
                  src={form.imageUrl}
                  alt=""
                  fill
                  sizes="120px"
                  style={{
                    objectPosition: form.imagePosition,
                    transform: form.imageScale > 100 ? `scale(${form.imageScale / 100})` : undefined,
                  }}
                />
              </span>
            ) : null}
            <span
              className="min-w-0 flex-1 truncate font-black"
              style={{ fontSize: `${clampInt(form.mobileTitleSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13) - 2}px` }}
            >
              {form.mobileTitle.trim() || form.title.trim() || "عنوان کوتاه موبایل"}
            </span>
            <span className="shrink-0 opacity-70">✕</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            {form.discountCodeId ? (
              <span
                className="shrink-0 rounded-md px-1.5 py-0.5 font-black"
                style={{
                  fontSize: `${clampInt(form.codeSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13) - 2}px`,
                  color: form.bgColor,
                  background: form.accentColor,
                }}
                dir="ltr"
              >
                CODE · کپی
              </span>
            ) : (
              <span className="truncate opacity-80" style={{ fontSize: `${clampInt(form.descSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 12) - 2}px` }}>
                {form.description.trim() || "توضیح کوتاه"}
              </span>
            )}
            <span
              dir="ltr"
              className="flex shrink-0 items-center gap-1 whitespace-nowrap font-bold"
              style={{
                fontSize: `${clampInt(form.timerSize, PROMO_TEXT_SIZE_MIN, PROMO_TEXT_SIZE_MAX, 13) - 3}px`,
                color: form.timerColor,
              }}
            >
              ۵روز ۰۸ساعت
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ————————————— فیلد کمکی ————————————— */

function Field({
  label,
  htmlFor,
  children,
  hint,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-sm font-bold">
        {label}
      </Label>
      {children}
      {hint ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* ————————————— ماژول اصلی ————————————— */

export function PromoBannersModule() {
  const [rows, setRows] = useState<PromoBannerRow[] | null>(null);
  const [codes, setCodes] = useState<DiscountCodeOption[] | null>(null);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PromoBannerRow | null>(null);
  const [form, setForm] = useState<BannerForm | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [bannerRows, codeRows] = await Promise.all([
        apiFetch<PromoBannerRow[]>("/api/admin/promo-banners"),
        apiFetch<DiscountCodeOption[]>("/api/admin/discount-codes"),
      ]);
      setRows(bannerRows);
      setCodes(codeRows);
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function set<K extends keyof BannerForm>(key: K, value: BannerForm[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setDialogOpen(true);
  }

  function openEdit(row: PromoBannerRow) {
    setEditing(row);
    setForm(rowToForm(row));
    setDialogOpen(true);
  }

  /** اعتبارسنجی کلاینت — خطاها فارسی */
  function validate(): string | null {
    if (!form) return "فرم آماده نیست.";
    if (form.title.trim().length < 2 || form.title.trim().length > 90)
      return "عنوان جشنواره باید بین ۲ تا ۹۰ نویسه باشد.";
    if (form.description.trim().length > 160)
      return "توضیح کوتاه حداکثر ۱۶۰ نویسه است.";
    if (form.mobileTitle.trim().length > 50)
      return "عنوان کوتاه موبایل حداکثر ۵۰ نویسه است.";
    if (form.pages.length === 0) return "حداقل یک صفحه‌ی نمایش انتخاب کنید.";
    if (!form.startsAt) return "زمان شروع را انتخاب کنید.";
    if (!form.endsAt) return "زمان پایان را انتخاب کنید.";
    if (new Date(form.endsAt).getTime() <= new Date(form.startsAt).getTime())
      return "زمان پایان باید بعد از زمان شروع باشد.";
    for (const c of [form.bgColor, form.textColor, form.accentColor, form.timerColor]) {
      if (!isValidHexColor(c)) return "رنگ‌ها باید کد hex معتبر باشند.";
    }
    return null;
  }

  async function handleSave(publishedOverride?: boolean) {
    if (!form || saving) return;
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }
    const payload = formToPayload(form);
    if (publishedOverride !== undefined) payload.published = publishedOverride;

    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/admin/promo-banners/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("کمپین ذخیره شد");
      } else {
        await apiFetch("/api/admin/promo-banners", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("کمپین جدید ایجاد شد");
      }
      setDialogOpen(false);
      await load();
    } catch (err) {
      toastApiError(err);
    } finally {
      setSaving(false);
    }
  }

  /** انتشار/لغو انتشار — ارسال کامل فرم با سوییچ published */
  async function togglePublish(row: PromoBannerRow) {
    try {
      const payload = formToPayload(rowToForm(row));
      payload.published = !row.published;
      await apiFetch(`/api/admin/promo-banners/${row.id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      toast.success(
        payload.published
          ? `کمپین «${row.title}» منتشر شد`
          : `انتشار کمپین «${row.title}» لغو شد (پیش‌نویس)`
      );
      await load();
    } catch (error) {
      toastApiError(error);
    }
  }

  async function handleDelete(row: PromoBannerRow) {
    try {
      await apiFetch(`/api/admin/promo-banners/${row.id}`, { method: "DELETE" });
      toast.success("کمپین حذف شد");
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  const activeCount = useMemo(
    () => (rows ?? []).filter((r) => r.status === "active").length,
    [rows]
  );

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="بنر تخفیف"
        description={`کمپین‌های بنر زمان‌دار بالای هدر سایت — زمان‌بندی جلالی به وقت تهران، کد تخفیف متصل و پیش‌نمایش زنده. کمپین فعال: ${faDigits(activeCount)}`}
      >
        <Button onClick={openCreate} className={`rounded-xl ${btnGradient}`}>
          <Plus className="size-4" />
          کمپین جدید
        </Button>
      </ModuleHeader>

      {loading && rows === null ? (
        <div className="glass animate-pulse space-y-3 p-6">
          <div className="h-20 rounded-2xl bg-foreground/5" />
          <div className="h-20 rounded-2xl bg-foreground/5" />
        </div>
      ) : (rows ?? []).length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="هنوز کمپینی ساخته نشده"
          description="با ساخت کمپین، بنر تخفیف زمان‌دار بالای هدر صفحات انتخابی نمایش داده می‌شود — تا آن زمان این قابلیت خاموش است."
        >
          <Button onClick={openCreate} className={`rounded-xl ${btnGradient}`}>
            <Plus className="size-4" />
            اولین کمپین
          </Button>
        </EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {(rows ?? []).map((row) => {
            const code = row.discountCode;
            return (
              <article
                key={row.id}
                className="glass flex flex-col gap-3 rounded-2xl p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-black text-foreground">
                        {row.title}
                      </h3>
                      <span
                        className={cn(
                          "select-none rounded-full border px-2 py-0.5 text-[0.6rem] font-black",
                          STATUS_BADGES[row.status] ?? STATUS_BADGES.draft
                        )}
                      >
                        {PROMO_STATUS_LABELS[row.status] ?? "پیش‌نویس"}
                      </span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <CalendarClock className="size-3" />
                        {formatTehranJalali(new Date(row.startsAt))} تا{" "}
                        {formatTehranJalali(new Date(row.endsAt))}
                      </span>
                    </p>
                    <p className="mt-1 text-[0.65rem] font-bold text-muted-foreground">
                      صفحات:{" "}
                      {row.pages
                        .map(
                          (p) =>
                            PROMO_PAGES.find((x) => x.key === p)?.label ?? p
                        )
                        .join("، ")}
                    </p>
                  </div>
                  {row.imageUrl ? (
                    <span className="relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-foreground/10 dark:border-white/10">
                      <Image src={row.imageUrl} alt="" fill sizes="80px" className="object-cover" />
                    </span>
                  ) : null}
                </div>

                {code ? (
                  <p className="flex flex-wrap items-center gap-2 text-[0.7rem] font-bold">
                    <span
                      dir="ltr"
                      className="rounded-lg bg-foreground/[0.05] px-2 py-0.5 font-mono tracking-wide text-foreground dark:bg-white/[0.06]"
                    >
                      {code.code}
                    </span>
                    <span className="text-muted-foreground">
                      {codeValueLabel(code)}
                    </span>
                    {!code.active ? (
                      <span className="text-destructive">غیرفعال</span>
                    ) : null}
                  </p>
                ) : (
                  <p className="text-[0.65rem] text-muted-foreground">
                    بدون کد تخفیف متصل
                  </p>
                )}

                <div className="mt-auto flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-lg text-xs"
                    onClick={() => openEdit(row)}
                  >
                    <Pencil className="size-3.5" />
                    ویرایش
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "rounded-lg text-xs",
                      row.published
                        ? "text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                        : "text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                    )}
                    onClick={() => void togglePublish(row)}
                  >
                    {row.published ? "لغو انتشار" : "انتشار"}
                  </Button>
                  <ConfirmDelete
                    title="حذف کمپین"
                    description={`کمپین «${row.title}» حذف می‌شود؛ کد تخفیف متصل (در صورت وجود) دست‌نخورده می‌ماند.`}
                    onConfirm={() => handleDelete(row)}
                  >
                    <Button
                      variant="ghost"
                      size="icon"
                      className="ms-auto size-8 text-destructive hover:bg-destructive/10"
                      aria-label={`حذف کمپین ${row.title}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </ConfirmDelete>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ————— دیالوگ ایجاد/ویرایش ————— */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent dir="rtl" className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-3xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              {editing ? "ویرایش کمپین بنر تخفیف" : "کمپین جدید بنر تخفیف"}
            </DialogTitle>
            <DialogDescription className="text-right">
              زمان‌بندی به وقت تهران (جلالی) انتخاب و به‌صورت قطعی ذخیره می‌شود؛
              هر صفحه در هر لحظه فقط یک بنر نشان می‌دهد.
            </DialogDescription>
          </DialogHeader>

          {form ? (
            <div className="grid gap-5 md:grid-cols-2">
              {/* ————— محتوا ————— */}
              <div className="space-y-4">
                <Field label="عنوان جشنواره (دسکتاپ)" htmlFor="pb-title">
                  <Input
                    id="pb-title"
                    value={form.title}
                    onChange={(e) => set("title", e.target.value)}
                    maxLength={90}
                    placeholder="مثلاً: جشنواره نوروزی آوید"
                  />
                </Field>
                <Field label="توضیح کوتاه پیشنهاد" htmlFor="pb-desc" hint="فقط دسکتاپ و در فضای کافی نمایش داده می‌شود.">
                  <Textarea
                    id="pb-desc"
                    value={form.description}
                    onChange={(e) => set("description", e.target.value)}
                    className="min-h-16"
                    maxLength={160}
                    placeholder="مثلاً: ۲۰٪ تخفیف ویژه نوروز روی همه‌ی دوره‌ها"
                  />
                </Field>
                <Field label="عنوان کوتاه موبایل" htmlFor="pb-mobile-title" hint="خالی یعنی همان عنوان دسکتاپ.">
                  <Input
                    id="pb-mobile-title"
                    value={form.mobileTitle}
                    onChange={(e) => set("mobileTitle", e.target.value)}
                    maxLength={50}
                    placeholder="مثلاً: تخفیف ۲۰٪ نوروزی"
                  />
                </Field>
                <Field label="کد تخفیف متصل" hint="با پایان زمان کمپین، این کد خودکار منقضی می‌شود.">
                  <Select
                    value={form.discountCodeId || "none"}
                    onValueChange={(v) => set("discountCodeId", v === "none" ? "" : v)}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl text-sm font-bold" aria-label="کد تخفیف متصل">
                      <SelectValue placeholder="بدون کد" />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      <SelectItem value="none">بدون کد تخفیف</SelectItem>
                      {(codes ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.code} · {codeValueLabel(c)}
                          {!c.active ? " (غیرفعال)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="لینک (اختیاری)" htmlFor="pb-link" hint="مسیر داخلی مثل /register یا آدرس کامل https://">
                  <Input
                    id="pb-link"
                    value={form.linkUrl}
                    onChange={(e) => set("linkUrl", e.target.value)}
                    maxLength={500}
                    dir="ltr"
                    placeholder="/register"
                  />
                </Field>
              </div>

              {/* ————— زمان‌بندی و صفحات ————— */}
              <div className="space-y-4">
                <JalaliDateTimeField
                  id="pb-start"
                  label="شروع کمپین (تهران)"
                  value={form.startsAt}
                  onChange={(v) => set("startsAt", v)}
                />
                <JalaliDateTimeField
                  id="pb-end"
                  label="پایان کمپین (تهران)"
                  value={form.endsAt}
                  onChange={(v) => set("endsAt", v)}
                />
                <Field label="صفحات نمایش">
                  <div className="space-y-1.5 rounded-xl border border-border bg-foreground/[0.02] p-2.5 dark:bg-white/[0.03]">
                    {PROMO_PAGES.map((p) => {
                      const checked = form.pages.includes(p.key);
                      return (
                        <label
                          key={p.key}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors",
                            checked
                              ? "bg-teal-500/10 text-foreground dark:bg-teal-400/10"
                              : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              set(
                                "pages",
                                checked
                                  ? form.pages.filter((x) => x !== p.key)
                                  : [...form.pages, p.key]
                              )
                            }
                            className="size-3.5 accent-teal-600"
                          />
                          <span className="font-bold">{p.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[0.65rem] leading-5 text-muted-foreground">
                    پیش‌فرض: صفحه نخست و دوره‌ها. بنر هرگز در پنل مدیر، مراحل
                    پرداخت و اتاق کلاس نمایش داده نمی‌شود.
                  </p>
                </Field>

                {/* ————— تصویر ————— */}
                <ImageUrlField
                  id="pb-image"
                  label="تصویر جشنواره"
                  value={form.imageUrl}
                  onChange={(v) => set("imageUrl", v)}
                  section="settings"
                  previewClassName="h-[48px] w-40"
                  previewAlt="پیش‌نمایش تصویر جشنواره"
                  hint="تصویر اختصاصی جشنواره — دسکتاپ همیشه (در صورت وجود)؛ موبایل با کلید «نمایش تصویر در موبایل»."
                />
              </div>

              {/* ————— ظاهر ————— */}
              <div className="space-y-4 md:col-span-2">
                <h4 className="text-sm font-black text-foreground">ظاهر و چیدمان</h4>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field
                    label="ارتفاع دسکتاپ (px)"
                    htmlFor="pb-h-desktop"
                    hint={`بازه‌ی معتبر: ${faDigits(PROMO_DESKTOP_HEIGHT_MIN)} تا ${faDigits(PROMO_DESKTOP_HEIGHT_MAX)}`}
                  >
                    <Input
                      id="pb-h-desktop"
                      type="number"
                      min={PROMO_DESKTOP_HEIGHT_MIN}
                      max={PROMO_DESKTOP_HEIGHT_MAX}
                      value={form.desktopHeight}
                      onChange={(e) => set("desktopHeight", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="ارتفاع موبایل (px)"
                    htmlFor="pb-h-mobile"
                    hint={`بازه‌ی معتبر: ${faDigits(PROMO_MOBILE_HEIGHT_MIN)} تا ${faDigits(PROMO_MOBILE_HEIGHT_MAX)}`}
                  >
                    <Input
                      id="pb-h-mobile"
                      type="number"
                      min={PROMO_MOBILE_HEIGHT_MIN}
                      max={PROMO_MOBILE_HEIGHT_MAX}
                      value={form.mobileHeight}
                      onChange={(e) => set("mobileHeight", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="نحوه‌ی جا شدن تصویر"
                    hint="چطور خودِ تصویر داخل باکس قرار می‌گیرد."
                  >
                    <Select value={form.imageFit} onValueChange={(v) => set("imageFit", v)}>
                      <SelectTrigger aria-label="نحوه‌ی جا شدن تصویر">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cover">پرکردن باکس (برش هوشمند)</SelectItem>
                        <SelectItem value="contain">نمایش کامل (بدون برش)</SelectItem>
                        <SelectItem value="fill">کشیده‌شدن به اندازه‌ی باکس</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field
                    label={`بزرگ‌نمایی تصویر — ${faDigits(form.imageScale)}٪`}
                    hint={`از ${faDigits(PROMO_IMAGE_SCALE_MIN)} تا ${faDigits(PROMO_IMAGE_SCALE_MAX)}٪ — روی مرکز برش اعمال می‌شود.`}
                  >
                    <Input
                      type="range"
                      min={PROMO_IMAGE_SCALE_MIN}
                      max={PROMO_IMAGE_SCALE_MAX}
                      step={5}
                      value={form.imageScale}
                      onChange={(e) => set("imageScale", Number(e.target.value))}
                      aria-label="بزرگ‌نمایی تصویر"
                    />
                  </Field>
                </div>

                {/* ————— باکس تصویر: ابعاد مستقل دسکتاپ/موبایل ————— */}
                <div className="space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.03]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-bold">باکس تصویر جشنواره</Label>
                      <p className="text-[0.65rem] leading-5 text-muted-foreground">
                        عرض و ارتفاع باکس به‌صورت مستقل قابل تنظیم است؛ ارتفاع
                        هرگز از ارتفاع خود بنر بزرگ‌تر نمی‌شود.
                      </p>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-foreground/[0.03] px-2.5 py-1.5 dark:bg-white/[0.04]">
                      <Switch
                        checked={form.mobileImageEnabled}
                        onCheckedChange={(v) => set("mobileImageEnabled", v)}
                        aria-label="نمایش تصویر در موبایل"
                      />
                      <span className="text-xs font-bold">نمایش تصویر در موبایل</span>
                    </label>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Field
                      label="عرض باکس دسکتاپ (px)"
                      htmlFor="pb-img-w"
                      hint={`${faDigits(PROMO_IMAGE_WIDTH_MIN)} تا ${faDigits(PROMO_IMAGE_WIDTH_MAX)}`}
                    >
                      <Input
                        id="pb-img-w"
                        type="number"
                        min={PROMO_IMAGE_WIDTH_MIN}
                        max={PROMO_IMAGE_WIDTH_MAX}
                        value={form.desktopImageWidth}
                        onChange={(e) => set("desktopImageWidth", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="ارتفاع باکس دسکتاپ (px)"
                      htmlFor="pb-img-h"
                      hint={`${faDigits(PROMO_IMAGE_HEIGHT_MIN)} تا ${faDigits(
                        Math.min(
                          PROMO_IMAGE_HEIGHT_MAX,
                          clampInt(form.desktopHeight, PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX, 48) - 4,
                        ),
                      )}`}
                    >
                      <Input
                        id="pb-img-h"
                        type="number"
                        min={PROMO_IMAGE_HEIGHT_MIN}
                        max={Math.min(
                          PROMO_IMAGE_HEIGHT_MAX,
                          clampInt(form.desktopHeight, PROMO_DESKTOP_HEIGHT_MIN, PROMO_DESKTOP_HEIGHT_MAX, 48) - 4,
                        )}
                        value={form.desktopImageHeight}
                        onChange={(e) => set("desktopImageHeight", e.target.value)}
                      />
                    </Field>
                    {form.mobileImageEnabled ? (
                      <>
                        <Field
                          label="عرض باکس موبایل (px)"
                          htmlFor="pb-img-mw"
                          hint={`${faDigits(PROMO_MOBILE_IMAGE_WIDTH_MIN)} تا ${faDigits(PROMO_MOBILE_IMAGE_WIDTH_MAX)}`}
                        >
                          <Input
                            id="pb-img-mw"
                            type="number"
                            min={PROMO_MOBILE_IMAGE_WIDTH_MIN}
                            max={PROMO_MOBILE_IMAGE_WIDTH_MAX}
                            value={form.mobileImageWidth}
                            onChange={(e) => set("mobileImageWidth", e.target.value)}
                          />
                        </Field>
                        <Field
                          label="ارتفاع باکس موبایل (px)"
                          htmlFor="pb-img-mh"
                          hint={`${faDigits(PROMO_MOBILE_IMAGE_HEIGHT_MIN)} تا ${faDigits(
                            Math.min(
                              PROMO_MOBILE_IMAGE_HEIGHT_MAX,
                              clampInt(form.mobileHeight, PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX, 64) - 8,
                            ),
                          )}`}
                        >
                          <Input
                            id="pb-img-mh"
                            type="number"
                            min={PROMO_MOBILE_IMAGE_HEIGHT_MIN}
                            max={Math.min(
                              PROMO_MOBILE_IMAGE_HEIGHT_MAX,
                              clampInt(form.mobileHeight, PROMO_MOBILE_HEIGHT_MIN, PROMO_MOBILE_HEIGHT_MAX, 64) - 8,
                            )}
                            value={form.mobileImageHeight}
                            onChange={(e) => set("mobileImageHeight", e.target.value)}
                          />
                        </Field>
                      </>
                    ) : (
                      <p className="self-center text-[0.65rem] leading-5 text-muted-foreground sm:col-span-2">
                        در موبایل تصویری نمایش داده نمی‌شود — با روشن‌کردن «نمایش
                        تصویر در موبایل»، ابعاد باکس موبایل هم قابل تنظیم می‌شود.
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  {(
                    [
                      ["bgColor", "رنگ پس‌زمینه"],
                      ["textColor", "رنگ متن"],
                      ["accentColor", "رنگ کادر و دکمه‌ی کپی"],
                      ["timerColor", "رنگ تایمر"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field key={key} label={label} htmlFor={`pb-${key}`}>
                      <div className="flex items-center gap-2">
                        <input
                          id={`pb-${key}`}
                          type="color"
                          value={form[key]}
                          onChange={(e) => set(key, e.target.value)}
                          className="size-10 shrink-0 cursor-pointer rounded-xl border border-border bg-transparent p-1"
                          aria-label={label}
                        />
                        <Input
                          value={form[key]}
                          onChange={(e) => set(key, e.target.value)}
                          dir="ltr"
                          className="h-10 font-mono text-xs"
                        />
                      </div>
                    </Field>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.03]">
                  <div className="space-y-0.5">
                    <Label htmlFor="pb-animation" className="text-sm font-bold">
                      انیمیشن پس‌زمینه‌ی بنر
                    </Label>
                    <p className="text-[0.65rem] leading-5 text-muted-foreground">
                      موج درخشش و کانفتی ملایم با موضوع جشن.
                    </p>
                  </div>
                  <Switch
                    id="pb-animation"
                    checked={form.animation}
                    onCheckedChange={(v) => set("animation", v)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Label className="flex items-center justify-between">امکان بستن بنر تا رفرش بعدی <Switch checked={form.dismissible} onCheckedChange={v => set("dismissible", v)} /></Label>
                  <Label className="flex items-center justify-between">مخفی شدن با اسکرول <Switch checked={form.collapseOnScroll} onCheckedChange={v => set("collapseOnScroll", v)} /></Label>
                  <Field label="آستانه اسکرول (پیکسل)"><Input type="number" min={20} max={600} value={form.scrollThreshold} onChange={e => set("scrollThreshold", Number(e.target.value))} /></Field>
                  <Field label="نمایش ثانیه"><Select value={form.secondsMode} onValueChange={v => set("secondsMode", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="always">همیشه</SelectItem><SelectItem value="lastHour">ساعت آخر</SelectItem><SelectItem value="never">هرگز</SelectItem></SelectContent></Select></Field>
                  <Field label="نوع انیمیشن"><Select value={form.animationStyle} onValueChange={v => set("animationStyle", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="confetti">بارش کاغذ جشن و ستاره</SelectItem><SelectItem value="glow">موج نور و درخشش</SelectItem><SelectItem value="percent">نشان‌های درخشان تخفیف</SelectItem></SelectContent></Select></Field>
                  <Field label="شدت انیمیشن"><Input type="range" min={0} max={100} value={form.animationIntensity} onChange={e => set("animationIntensity", Number(e.target.value))} /></Field>
                  <Field label="مرکز برش تصویر"><Select value={form.imagePosition} onValueChange={v => set("imagePosition", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[ ["center", "وسط"], ["top", "بالا"], ["bottom", "پایین"], ["left", "چپ"], ["right", "راست"] ].map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></Field>
                </div>
                {/* فونت و اندازه‌ی متن‌ها */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label className="mb-2 text-sm font-bold">فونت متن‌های بنر</Label>
                    <FontPicker value={form.fontKey} onChange={(k) => set("fontKey", k)} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {(
                      [
                        ["titleSize", "اندازه‌ی عنوان"],
                        ["descSize", "اندازه‌ی توضیح"],
                        ["mobileTitleSize", "اندازه‌ی عنوان موبایل"],
                        ["codeSize", "اندازه‌ی کد"],
                        ["timerSize", "اندازه‌ی تایمر"],
                      ] as const
                    ).map(([key, label]) => (
                      <Field
                        key={key}
                        label={label}
                        htmlFor={`pb-${key}`}
                        hint={`${faDigits(PROMO_TEXT_SIZE_MIN)}–${faDigits(PROMO_TEXT_SIZE_MAX)}px`}
                      >
                        <Input
                          id={`pb-${key}`}
                          type="number"
                          min={PROMO_TEXT_SIZE_MIN}
                          max={PROMO_TEXT_SIZE_MAX}
                          value={form[key]}
                          onChange={(e) => set(key, e.target.value)}
                          className="h-9"
                        />
                      </Field>
                    ))}
                  </div>
                </div>

                {/* ————— پیش‌نمایش ————— */}
                <div className="space-y-2">
                  <Label className="text-sm font-bold">
                    پیش‌نمایش زنده — دسکتاپ و موبایل
                  </Label>
                  <div className="space-y-2 rounded-xl border border-dashed border-border p-2 dark:border-white/[0.12]">
                    <BannerPreview form={form} variant="desktop" />
                    <div className="mx-auto max-w-[300px]">
                      <BannerPreview form={form} variant="mobile" />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.03]">
                  <div className="space-y-0.5">
                    <Label htmlFor="pb-published" className="text-sm font-bold">
                      انتشار
                    </Label>
                    <p className="text-[0.65rem] leading-5 text-muted-foreground">
                      پیش‌نویس فقط در پنل دیده می‌شود؛ انتشار = نمایش در بازه‌ی
                      زمانی روی صفحات انتخابی.
                    </p>
                  </div>
                  <Switch
                    id="pb-published"
                    checked={form.published}
                    onCheckedChange={(v) => set("published", v)}
                  />
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <Button
              onClick={() => void handleSave()}
              disabled={saving}
              className={`rounded-xl ${btnGradient}`}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {editing ? "ذخیره تغییرات" : "ذخیره کمپین"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
              className="rounded-xl"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
