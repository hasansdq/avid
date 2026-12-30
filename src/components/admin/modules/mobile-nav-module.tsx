"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  ImageUp,
  Loader2,
  PhoneCall,
  RotateCcw,
  Save,
  Smartphone,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { btnGradient } from "@/components/admin/shared/styles";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import {
  MOBILE_NAV_ICON_OPTIONS,
  MOBILE_NAV_ICONS,
  getMobileNavIcon,
  mobileNavIconIsUrl,
  type MobileNavItemData,
} from "@/lib/mobile-nav";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * ماژول «تنظیمات منوی موبایل» — زیرمجموعه‌ی «مدیریت صفحات»:
 * ویرایش کامل پنج دکمه‌ی منوی پایین موبایل (Curved Bottom Navigation):
 *  • متن دکمه‌ها (برچسب زیر آیکون و aria-label دکمه‌ی وسط)
 *  • لینک متصل به هر دکمه — مسیر داخلی (/panel)، شماره‌ی تماس (دکمه‌ی تماس)
 *    یا آدرس خارجی http(s)
 *  • آیکون هر دکمه — انتخاب از مجموعه‌ی آماده یا آپلود SVG اختصاصی
 *  • شماره‌ی تماس متصل به دکمه‌ی تماس
 *  • جابجایی جایگاه همه‌ی دکمه‌ها (حتی دکمه‌ی وسط) — جایگاه سوم = دکمه‌ی
 *    برجسته‌ی مرکزی داخل فرورفتگی منحنی
 */

interface MobileNavState {
  items: MobileNavItemData[];
}

const SLOT_TITLES: Record<string, string> = {
  home: "خانه",
  account: "حساب کاربری",
  call: "تماس با ما",
  samples: "نمونه سوال",
  videos: "ویدئوها",
};

const SLOT_HINTS: Record<string, string> = {
  home: "صفحه‌ی اصلی سایت",
  account: "پنل کاربران",
  call: "شماره‌گیری مستقیم با لینک tel: — شماره از همین‌جا مدیریت می‌شود",
  samples: "صفحه‌ی نمونه سوالات",
  videos: "صفحه‌ی ویدئوهای آموزشی",
};

/** برچسب جایگاه — ۱ و ۲ سمت راست، ۳ وسط (برجسته)، ۴ و ۵ سمت چپ */
function positionLabel(order: number): string {
  if (order === 2) return "جایگاه ۳ — وسط (دکمه‌ی برجسته)";
  if (order < 2) return `جایگاه ${faDigits(order + 1)} — سمت راست`;
  return `جایگاه ${faDigits(order + 1)} — سمت چپ`;
}

export function MobileNavModule() {
  const [items, setItems] = React.useState<MobileNavItemData[] | null>(null);
  /** تصویر لحظه‌ای وضعیت ذخیره‌شده — برای تشخیص تغییرات ذخیره‌نشده */
  const [baseline, setBaseline] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [uploadingSlot, setUploadingSlot] = React.useState<string | null>(null);
  /** درصد پیشرفت آپلود SVG — null یعنی آپلودی در جریان نیست */
  const [svgPct, setSvgPct] = React.useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState<string | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadTargetSlot = React.useRef<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<MobileNavState>("/api/admin/mobile-nav");
      setItems(data.items);
      setBaseline(JSON.stringify(data.items));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** آیتم تماس — برای هشدار شماره‌ی ثبت‌نشده */
  const callItem = items?.find((i) => i.slot === "call");

  /** تغییرات ذخیره‌نشده؟ (مقایسه‌ی وضعیت فعلی با تصویر ذخیره‌شده) */
  const dirty = React.useMemo(
    () => !!items && JSON.stringify([...items].sort((a, b) => a.slot.localeCompare(b.slot))) !== baseline,
    [items, baseline]
  );

  function updateItem(slot: string, patch: Partial<MobileNavItemData>) {
    setItems((prev) =>
      prev ? prev.map((i) => (i.slot === slot ? { ...i, ...patch } : i)) : prev
    );
  }

  /** جابه‌جایی دکمه با همسایه — dir=1 به چپ (جایگاه بزرگ‌تر)، dir=-1 به راست */
  function moveItem(slot: string, dir: 1 | -1) {
    setItems((prev) => {
      if (!prev) return prev;
      const sorted = [...prev].sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = sorted.findIndex((i) => i.slot === slot);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= sorted.length) return prev;
      const a = sorted[idx];
      const b = sorted[target];
      return prev.map((i) => {
        if (i.slot === a.slot) return { ...i, sortOrder: b.sortOrder };
        if (i.slot === b.slot) return { ...i, sortOrder: a.sortOrder };
        return i;
      });
    });
  }

  /** آپلود SVG اختصاصی برای آیکون یک دکمه — از آپلودر عمومی پنل (kind=image) */
  async function handleUploadSvg(file: File) {
    const slot = uploadTargetSlot.current;
    if (!slot || !items) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("حجم SVG نباید بیش از ۱۰ مگابایت باشد.");
      return;
    }
    try {
      setUploadingSlot(slot);
      setSvgPct(0);
      // آپلود با پیشرفت از هلپر مشترک (apiFetch هدر Content-Type: application/json
      // می‌گذارد و مرز multipart از بین می‌رود)
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "image");
      const data = await uploadWithProgress<{ url?: string }>(
        "/api/admin/upload",
        form,
        { onProgress: (p) => setSvgPct(p.percent) }
      );
      if (!data?.url) {
        throw new Error("خطا در بارگذاری آیکون SVG.");
      }
      updateItem(slot, { icon: data.url });
      toast.success("آیکون SVG آپلود شد.", {
        description: "برای اعمال در سایت، تغییرات را ذخیره کنید.",
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در بارگذاری آیکون SVG."
      );
    } finally {
      setUploadingSlot(null);
      setSvgPct(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function save() {
    if (!items) return;
    try {
      setSaving(true);
      const data = await apiFetch<MobileNavState>("/api/admin/mobile-nav", {
        method: "PUT",
        body: JSON.stringify({ items }),
      });
      setItems(data.items);
      setBaseline(JSON.stringify(data.items));
      toast.success("تنظیمات منوی موبایل ذخیره شد.", {
        description: "منوی پایین موبایل سایت به‌روز شد.",
      });
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  /** پیش‌نمایش آیکون یک آیتم — رجیستری یا فایل آپلودی */
  function IconPreview({ icon, className }: { icon: string; className?: string }) {
    if (mobileNavIconIsUrl(icon)) {
      return (
        <img src={icon} alt="" aria-hidden className={cn("size-5 object-contain", className)} />
      );
    }
    const Comp = getMobileNavIcon(icon);
    return <Comp className={cn("size-5", className)} strokeWidth={2.2} />;
  }

  const sorted = items ? [...items].sort((a, b) => a.sortOrder - b.sortOrder) : [];

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="تنظیمات منوی موبایل"
        description="مدیریت دکمه‌های منوی پایین موبایل (Curved Bottom Navigation) — متن، لینک، آیکون، شماره‌ی تماس و جایگاه همه‌ی دکمه‌ها (حتی دکمه‌ی وسط)"
      >
        <Button
          asChild
          variant="outline"
          className="h-10 rounded-xl px-4 text-sm font-bold"
        >
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" />
            مشاهده‌ی سایت (موبایل)
          </a>
        </Button>
      </ModuleHeader>

      {/* ورودی مخفی آپلود SVG */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadSvg(file);
        }}
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : !items ? (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-6 text-sm font-bold text-red-700 dark:text-red-300">
          تنظیمات منوی موبایل دریافت نشد — صفحه را دوباره بارگذاری کنید.
        </div>
      ) : (
        <>
          {/* — کارت راهنما + پیش‌نمایش چیدمان — */}
          <Card className="border-foreground/[0.08] dark:border-white/[0.08]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-lg shadow-teal-500/25">
                  <Smartphone className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    منوی پایین موبایل
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    منوی منحنی ثابت پایین صفحات موبایل. «جایگاه ۳» (وسط) به‌صورت
                    دکمه‌ی برجسته‌ی دایره‌ای داخل فرورفتگی منو نمایش داده می‌شود؛
                    با دکمه‌های جابه‌جایی، هر دکمه‌ای — حتی دکمه‌ی وسط — را می‌توانید
                    به جایگاه دیگری ببرید.
                  </p>
                </div>
              </div>

              {/* پیش‌نمایش چیدمان فعلی — راست به چپ با جایگاه وسط برجسته */}
              <div className="flex items-end justify-center gap-2 rounded-2xl border border-foreground/[0.07] bg-background/60 p-4 dark:border-white/[0.07]">
                {sorted.map((item) => {
                  const isCenter = item.sortOrder === 2;
                  return isCenter ? (
                    <span
                      key={item.slot}
                      className="flex size-14 shrink-0 -translate-y-3 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-lg shadow-teal-500/30 ring-[3px] ring-teal-500/70 dark:from-teal-300 dark:to-emerald-400 dark:ring-teal-300/70"
                      title={item.label}
                    >
                      <IconPreview icon={item.icon} className="size-6" />
                    </span>
                  ) : (
                    <span
                      key={item.slot}
                      className="flex h-12 min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-foreground/[0.04] px-2 dark:bg-white/[0.05]"
                      title={item.label}
                    >
                      <IconPreview icon={item.icon} />
                      <span className="w-full truncate text-center text-[0.6rem] font-bold text-muted-foreground">
                        {item.label}
                      </span>
                    </span>
                  );
                })}
              </div>

              {callItem && !callItem.href ? (
                <p className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[0.7rem] font-bold leading-5 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                  <PhoneCall className="size-3.5 shrink-0" />
                  شماره‌ی تماس ثبت نشده است — بدون شماره، دکمه‌ی تماس در منو
                  نمایش داده نمی‌شود.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* — کارت هر دکمه — به ترتیب جایگاه — */}
          {sorted.map((item) => {
            const isCenter = item.sortOrder === 2;
            const isCall = item.slot === "call";
            const order = item.sortOrder;
            return (
              <Card
                key={item.slot}
                className={cn(
                  "transition-colors",
                  isCenter
                    ? "border-teal-500/35 bg-teal-500/[0.04] dark:border-teal-400/30 dark:bg-teal-400/[0.04]"
                    : "border-foreground/[0.08] dark:border-white/[0.08]"
                )}
              >
                <CardContent className="space-y-4 p-5 sm:p-6">
                  {/* سربرگ: جایگاه + هویت + دکمه‌های جابه‌جایی */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-lg",
                          isCenter
                            ? "bg-gradient-to-br from-teal-400 to-emerald-600 shadow-teal-500/25"
                            : "bg-gradient-to-br from-slate-500 to-slate-700 shadow-slate-500/20 dark:from-slate-400 dark:to-slate-600"
                        )}
                      >
                        <IconPreview icon={item.icon} className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-black text-foreground">
                            {SLOT_TITLES[item.slot] ?? item.slot}
                          </h3>
                          <Badge
                            variant="outline"
                            className={cn(
                              "h-5 rounded-full px-2 text-[0.6rem] font-black",
                              isCenter
                                ? "border-teal-500/45 bg-teal-500/10 text-teal-700 dark:border-teal-400/40 dark:text-teal-300"
                                : "border-foreground/15 bg-foreground/[0.04] text-muted-foreground"
                            )}
                          >
                            {positionLabel(order)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          {SLOT_HINTS[item.slot] ?? ""}
                        </p>
                      </div>
                    </div>

                    {/* جابه‌جایی — همه‌ی دکمه‌ها حتی وسط */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={order <= 0}
                        onClick={() => moveItem(item.slot, -1)}
                        aria-label="انتقال به راست"
                        title="انتقال به راست"
                        className="h-9 rounded-xl px-3"
                      >
                        <ArrowRight className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={order >= sorted.length - 1}
                        onClick={() => moveItem(item.slot, 1)}
                        aria-label="انتقال به چپ"
                        title="انتقال به چپ"
                        className="h-9 rounded-xl px-3"
                      >
                        <ArrowLeft className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {/* متن دکمه */}
                    <div className="space-y-2">
                      <Label className="flex items-center gap-1.5 text-[0.8rem]">
                        متن دکمه
                      </Label>
                      <Input
                        dir="rtl"
                        value={item.label}
                        maxLength={40}
                        onChange={(e) => updateItem(item.slot, { label: e.target.value })}
                        placeholder={SLOT_TITLES[item.slot]}
                        className="leading-7"
                      />
                      <p className="text-[0.65rem] leading-4 text-muted-foreground">
                        زیر آیکون دکمه نمایش داده می‌شود (حداکثر ۴۰ نویسه).
                      </p>
                    </div>

                    {/* لینک / شماره‌ی تماس */}
                    {isCall ? (
                      <div className="space-y-2">
                        <Label className="flex items-center gap-1.5 text-[0.8rem]">
                          <PhoneCall className="size-3.5 text-teal-600 dark:text-teal-300" />
                          شماره‌ی تماس پشتیبانی
                        </Label>
                        <Input
                          dir="ltr"
                          inputMode="tel"
                          value={
                            item.href.startsWith("tel:") ? item.href.slice(4) : ""
                          }
                          onChange={(e) => {
                            const phone = e.target.value.replace(/[^\d+\-\s]/g, "");
                            updateItem(item.slot, {
                              href: phone.trim() ? `tel:${phone.trim()}` : "",
                            });
                          }}
                          placeholder="02191004400"
                          className="text-left font-bold tabular-nums"
                        />
                        <p className="text-[0.65rem] leading-4 text-muted-foreground">
                          با لمس دکمه، همین شماره با لینک استاندارد{" "}
                          <span dir="ltr" className="font-mono">tel:</span> شماره‌گیری
                          می‌شود. خالی = دکمه‌ی تماس نمایش داده نمی‌شود.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Label className="flex items-center gap-1.5 text-[0.8rem]">
                          لینک دکمه
                        </Label>
                        <Input
                          dir="ltr"
                          value={item.href}
                          maxLength={300}
                          onChange={(e) => updateItem(item.slot, { href: e.target.value.trim() })}
                          placeholder="/panel"
                          className="text-left font-mono text-sm"
                        />
                        <p className="text-[0.65rem] leading-4 text-muted-foreground">
                          مسیر داخلی مثل <span dir="ltr" className="font-mono">/panel</span>،
                          لینک تماس <span dir="ltr" className="font-mono">tel:09121234567</span> یا
                          آدرس کامل <span dir="ltr" className="font-mono">https://…</span>
                        </p>
                      </div>
                    )}
                  </div>

                  {/* آیکون — انتخاب از مجموعه یا آپلود SVG */}
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5 text-[0.8rem]">
                      آیکون دکمه
                    </Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex size-11 items-center justify-center rounded-xl border border-foreground/[0.1] bg-foreground/[0.03] dark:border-white/10 dark:bg-white/[0.04]">
                        <IconPreview icon={item.icon} className="size-5" />
                      </span>
                      <Popover
                        open={pickerOpen === item.slot}
                        onOpenChange={(open) =>
                          setPickerOpen(open ? item.slot : null)
                        }
                      >
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-10 rounded-xl px-4 text-xs font-bold"
                          >
                            <ImageUp className="size-4" />
                            انتخاب از مجموعه
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          dir="rtl"
                          align="start"
                          className="w-80 rounded-2xl p-3"
                        >
                          <p className="mb-2 px-1 text-[0.7rem] font-black text-foreground">
                            آیکون دکمه را انتخاب کنید
                          </p>
                          <div className="grid max-h-64 grid-cols-6 gap-1.5 overflow-y-auto p-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/15 [&::-webkit-scrollbar]:w-1.5">
                            {MOBILE_NAV_ICON_OPTIONS.map((opt) => {
                              const Comp = MOBILE_NAV_ICONS[opt.value as keyof typeof MOBILE_NAV_ICONS];
                              const active = item.icon === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  title={opt.label}
                                  aria-label={`آیکون ${opt.label}`}
                                  onClick={() => {
                                    updateItem(item.slot, { icon: opt.value });
                                    setPickerOpen(null);
                                  }}
                                  className={cn(
                                    "flex size-10 items-center justify-center rounded-xl border transition-colors",
                                    active
                                      ? "border-teal-500/60 bg-teal-500/15 text-teal-700 dark:border-teal-400/60 dark:text-teal-300"
                                      : "border-foreground/[0.08] bg-foreground/[0.03] text-muted-foreground hover:border-teal-500/35 hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.04]"
                                  )}
                                >
                                  <Comp className="size-4.5" strokeWidth={2.2} />
                                </button>
                              );
                            })}
                          </div>
                        </PopoverContent>
                      </Popover>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingSlot === item.slot}
                        onClick={() => {
                          uploadTargetSlot.current = item.slot;
                          fileInputRef.current?.click();
                        }}
                        className="h-10 rounded-xl px-4 text-xs font-bold"
                      >
                        {uploadingSlot === item.slot ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Upload className="size-4" />
                        )}
                        آپلود SVG
                      </Button>
                      <GalleryPickerButton
                        onPick={(file) => {
                          updateItem(item.slot, { icon: file.url });
                          toast.success("آیکون از گالری درج شد.", {
                            description: "برای اعمال در سایت، تغییرات را ذخیره کنید.",
                          });
                        }}
                        categories={["image"]}
                        label="از گالری"
                        className="h-10 rounded-xl px-4 text-xs font-bold"
                        disabled={uploadingSlot === item.slot}
                      />
                      {mobileNavIconIsUrl(item.icon) ? (
                        <Badge
                          variant="outline"
                          className="h-6 rounded-full border-violet-500/35 bg-violet-500/10 px-2 text-[0.6rem] font-black text-violet-700 dark:border-violet-400/30 dark:text-violet-300"
                        >
                          SVG اختصاصی
                        </Badge>
                      ) : null}
                    </div>
                    {svgPct !== null && uploadingSlot === item.slot ? (
                      <UploadProgressBar
                        percent={svgPct}
                        label="در حال بارگذاری SVG…"
                        className="max-w-xs"
                      />
                    ) : null}
                    <p className="text-[0.65rem] leading-4 text-muted-foreground">
                      برای آپلود، فایل SVG با پس‌زمینه‌ی شفاف و رنگ روشن (مناسب
                      دکمه‌ی گرادیانی) انتخاب کنید؛ حداکثر ۱۰ مگابایت.
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {/* — نوار ذخیره — */}
          <div className="sticky bottom-4 z-10 flex items-center justify-between gap-2 rounded-2xl border border-foreground/[0.08] bg-card/95 p-3 shadow-xl shadow-black/10 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#08110e]/95">
            <p className="flex min-w-0 items-center gap-1.5 text-[0.7rem] font-semibold leading-5 text-muted-foreground">
              <Smartphone className="size-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
              تغییرات پس از ذخیره بلافاصله در منوی پایین موبایل سایت اعمال می‌شود.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                className="h-10 rounded-xl px-4 text-sm font-bold"
                disabled={saving}
                onClick={() => void load()}
              >
                <RotateCcw className="size-4" />
                لغو تغییرات
              </Button>
              <Button
                className={cn("h-10 rounded-xl px-5 text-sm", btnGradient)}
                disabled={
                  saving ||
                  !items ||
                  !dirty ||
                  items.some((i) => !i.label.trim() || (i.slot !== "call" && !i.href.trim()))
                }
                onClick={() => void save()}
              >
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                ذخیره‌ی تنظیمات
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
