"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  File,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  HardDrive,
  ImageIcon,
  Images,
  Loader2,
  PackageOpen,
  Search,
  SearchX,
  Type,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/components/admin/api";
import {
  CATEGORY_LABELS,
  GALLERY_SECTIONS,
  sectionLabel,
  type FileCategory,
  type GalleryFile,
} from "@/lib/gallery-shared";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * «درج از گالری» — انتخابگر فایل از آرشیو فایل‌های بارگذاری‌شده‌ی سایت.
 *
 * هرجا که امکان درج فایل/تصویر/ویدئو وجود دارد (تمرین‌ها، نمونه سوالات،
 * آزمون‌ها، ویدئوها، گواهینامه‌ها، ویرایشگر متن و…) این دکمه کنار
 * «آپلود از سیستم» قرار می‌گیرد و پنجره‌ی گالری را باز می‌کند.
 *
 * نکته‌ی امنیتی: API گالری (/api/admin/gallery) فقط با نشست مدیر کل
 * پاسخ می‌دهد؛ بنابراین این کامپوننت باید فقط در بافت پنل مدیریت
 * رندر شود (پنل استاد/کاربر آن را نمی‌بیند).
 */

/* ————————————————— کمکی‌ها ————————————————— */

/** فرمت فارسی حجم فایل */
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "۰ بایت";
  if (bytes < 1024) return `${faDigits(bytes)} بایت`;
  if (bytes < 1024 ** 2) return `${faDigits((bytes / 1024).toFixed(1))} کیلوبایت`;
  if (bytes < 1024 ** 3) return `${faDigits((bytes / 1024 ** 2).toFixed(1))} مگابایت`;
  return `${faDigits((bytes / 1024 ** 3).toFixed(2))} گیگابایت`;
}

/** آیکون دسته‌ی فرمت */
function CategoryIcon({ category }: { category: FileCategory }) {
  switch (category) {
    case "image":
      return <ImageIcon className="size-6" />;
    case "video":
      return <FileVideo className="size-6" />;
    case "audio":
      return <FileAudio className="size-6" />;
    case "font":
      return <Type className="size-6" />;
    case "document":
      return <FileText className="size-6" />;
    case "archive":
      return <FileArchive className="size-6" />;
    default:
      return <File className="size-6" />;
  }
}

/** آیکون‌های دسته برای تب‌ها (کوچک‌تر) */
function CategoryTabIcon({ category }: { category: FileCategory }) {
  switch (category) {
    case "image":
      return <ImageIcon className="size-3.5" />;
    case "video":
      return <Film className="size-3.5" />;
    case "audio":
      return <FileAudio className="size-3.5" />;
    case "font":
      return <Type className="size-3.5" />;
    case "document":
      return <FileSpreadsheet className="size-3.5" />;
    case "archive":
      return <FileArchive className="size-3.5" />;
    default:
      return <File className="size-3.5" />;
  }
}

/* ————————————————— کش سبک فهرست گالری ————————————————— */

/**
 * کش ماژول‌سطح فهرست گالری — پنجره‌ی انتخابگر ممکن است در چند فرم باز
 * شود؛ آخرین فهرست برای «نمایش فوری» نگه داشته می‌شود و همزمان همیشه
 * نسخه‌ی تازه از سرور گرفته می‌شود (پارادایم stale-while-revalidate).
 */
let galleryCache: { at: number; files: GalleryFile[] } | null = null;

/** فهرست گالری — از سرور (پیش‌فرض) یا کش */
async function fetchGalleryFiles(force = true): Promise<GalleryFile[]> {
  const now = Date.now();
  if (!force && galleryCache) {
    return galleryCache.files;
  }
  const data = await apiFetch<{ files?: GalleryFile[] }>("/api/admin/gallery");
  const files = Array.isArray(data?.files) ? data.files : [];
  galleryCache = { at: now, files };
  return files;
}

/** فهرست کش‌شده برای نمایش فوری (بدون درخواست) — ممکن است null باشد */
function peekGalleryCache(): GalleryFile[] | null {
  return galleryCache?.files ?? null;
}

/** باطل کردن کش (پس از آپلود موفق جدید در همان صفحه) */
export function invalidateGalleryCache() {
  galleryCache = null;
}

/** بخش‌هایی که فایل‌هایشان در مسیر /uploads محافظت‌شده/خصوصی‌اند */
const PRIVATE_SECTIONS = new Set(["exercises", "certificates", "assignments", "streamChat"]);

/* ————————————————— کارت فایل ————————————————— */

function PickerFileCard({
  file,
  onPick,
}: {
  file: GalleryFile;
  onPick: () => void;
}) {
  const section = GALLERY_SECTIONS.find((s) => s.key === file.section);
  return (
    <button
      type="button"
      onClick={onPick}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-foreground/[0.02] text-right transition-all hover:-translate-y-0.5 hover:border-teal-500/40 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-white/[0.03]"
      aria-label={`درج فایل ${file.originalName || file.name}`}
    >
      {/* پیش‌نمایش */}
      <span className="relative flex aspect-video items-center justify-center overflow-hidden bg-foreground/[0.03] dark:bg-white/[0.03]">
        {file.category === "image" ? (
          // فایل‌های آپلودی محلی — بارگذاری تنبل + بدون بهینه‌ساز
          <img
            src={file.url}
            alt={file.originalName || file.name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400/20 to-emerald-600/20 text-teal-700 dark:from-teal-400/15 dark:to-emerald-500/15 dark:text-teal-300">
            <CategoryIcon category={file.category} />
          </span>
        )}
        <span
          dir="ltr"
          className="absolute bottom-1.5 start-1.5 rounded-full bg-background/85 px-2 py-0.5 text-[0.55rem] font-black uppercase text-foreground backdrop-blur-sm dark:bg-black/60 dark:text-white"
        >
          .{file.ext || "—"}
        </span>
        {PRIVATE_SECTIONS.has(file.section) ? (
          <span
            title="فایل خصوصی است — فقط برای کاربران مجاز همان بخش نمایش داده می‌شود"
            className="absolute top-1.5 end-1.5 rounded-full border border-amber-500/40 bg-amber-500/85 px-1.5 py-0.5 text-[0.55rem] font-black text-amber-950"
          >
            خصوصی
          </span>
        ) : null}
      </span>

      {/* فراداده */}
      <span className="flex flex-1 flex-col gap-1.5 p-3">
        <span dir="ltr" className="truncate text-left text-[0.7rem] font-black text-foreground">
          {file.originalName || file.name}
        </span>
        <span className="flex items-center gap-1.5 text-[0.6rem] font-bold text-muted-foreground">
          <HardDrive className="size-3 shrink-0" />
          {formatBytes(file.size)}
          <span className="text-foreground/10 dark:text-white/10">|</span>
          <CalendarClock className="size-3 shrink-0" />
          {new Intl.DateTimeFormat("fa-IR", {
            year: "numeric",
            month: "long",
            day: "numeric",
          }).format(new Date(file.createdAt))}
        </span>
        <span
          className={cn(
            "mt-auto inline-flex w-fit select-none items-center gap-1 rounded-full border px-2 py-0.5 text-[0.55rem] font-black",
            section?.badge ??
              "border-foreground/15 bg-foreground/[0.05] text-muted-foreground dark:border-white/15 dark:bg-white/[0.05]"
          )}
        >
          {sectionLabel(file.section)}
        </span>
      </span>
    </button>
  );
}

/* ————————————————— دکمه + پنجره‌ی انتخاب ————————————————— */

export function GalleryPickerButton({
  onPick,
  /** فقط این دسته‌های فرمت نمایش داده شوند (مثلاً ["image"] برای فیلد تصویر) */
  categories,
  label = "درج از گالری",
  icon: Icon = Images,
  variant = "outline",
  size = "sm",
  className,
  disabled,
  title,
}: {
  onPick: (file: GalleryFile) => void;
  categories?: readonly FileCategory[];
  label?: string;
  icon?: typeof Images;
  variant?: "outline" | "ghost" | "secondary" | "default";
  size?: "sm" | "default" | "icon";
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<GalleryFile[] | null>(null);
  const [category, setCategory] = useState<FileCategory | "all">("all");
  const [query, setQuery] = useState("");
  const fetchedRef = useRef(false);
  /** بارگذاری فهرست هنگام باز شدن پنجره — کش برای نمایش فوری +
   *  همگام‌سازی همیشگی از سرور تا فایل تازه‌ی آپلودشده هم برسد */
  useEffect(() => {
    if (!open || fetchedRef.current) return;
    fetchedRef.current = true;
    let alive = true;
    const cached = peekGalleryCache();
    if (cached) setFiles(cached);
    else setLoading(true);
    fetchGalleryFiles(true)
      .then((list) => {
        if (!alive) return;
        setFiles(list);
        setError(null);
      })
      .catch((err) => {
        if (!alive) return;
        // اگر کشی برای نمایش هست، خطای سرور را بی‌صدا رد می‌کنیم
        if (!cached) {
          setError(err instanceof Error ? err.message : "خطا در دریافت گالری فایل‌ها.");
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  /** بستن پنجره → ریست فیلترها برای دفعه‌ی بعد */
  function close() {
    setOpen(false);
    setCategory("all");
    setQuery("");
    fetchedRef.current = false;
  }

  /** دسته‌های قابل نمایش — با فیلتر پیش‌فرض props */
  const allowed: readonly FileCategory[] = useMemo(
    () => categories ?? ["image", "video", "audio", "font", "document", "archive", "other"],
    [categories]
  );

  const visible = useMemo(() => {
    if (!files) return [];
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (category !== "all" && f.category !== category) return false;
      if (categories && !categories.includes(f.category)) return false;
      if (q) {
        const hay = `${f.originalName || ""} ${f.name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [files, category, query, categories]);

  /** شمار هر دسته در میان فایل‌های مجاز (برای نمایش روی تب‌ها) */
  const counts = useMemo(() => {
    const map = new Map<FileCategory, number>();
    for (const f of files ?? []) {
      if (categories && !categories.includes(f.category)) continue;
      map.set(f.category, (map.get(f.category) ?? 0) + 1);
    }
    return map;
  }, [files, categories]);

  const tabs = useMemo(
    () => allowed.filter((c) => (counts.get(c) ?? 0) > 0),
    [allowed, counts]
  );

  const pick = useCallback(
    (file: GalleryFile) => {
      onPick(file);
      close();
    },
    [onPick]
  );

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn("shrink-0 rounded-lg text-[0.7rem] font-bold", className)}
        title={title ?? label}
      >
        <Icon className="size-3.5" />
        {size === "icon" ? <span className="sr-only">{label}</span> : label}
      </Button>

      <Dialog open={open} onOpenChange={(v) => (v ? setOpen(true) : close())}>
        <DialogContent dir="rtl" className="rounded-2xl sm:max-w-3xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">درج از گالری</DialogTitle>
            <DialogDescription className="text-right">
              فایلی که قبلاً در سایت بارگذاری شده را انتخاب کنید؛ فایل به‌جای
              بارگذاری مجدد، از همان نشانی موجود استفاده می‌شود.
            </DialogDescription>
          </DialogHeader>

          {/* — کنترل‌ها: تب دسته + جست‌وجو — */}
          <div className="flex flex-wrap items-center gap-2">
            {tabs.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-foreground/[0.02] p-1 dark:bg-white/[0.03]"
                role="tablist"
                aria-label="دسته‌ی فرمت فایل"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={category === "all"}
                  onClick={() => setCategory("all")}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors",
                    category === "all"
                      ? "bg-foreground text-background shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  همه
                  <span className="tabular-nums">
                    {faDigits([...counts.values()].reduce((a, b) => a + b, 0))}
                  </span>
                </button>
                {tabs.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={category === cat}
                    onClick={() => setCategory(cat)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors",
                      category === cat
                        ? "bg-foreground text-background shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <CategoryTabIcon category={cat} />
                    {CATEGORY_LABELS[cat]}
                    <span className="tabular-nums">{faDigits(counts.get(cat) ?? 0)}</span>
                  </button>
                ))}
              </div>
            ) : null}

            <div className="relative ms-auto w-full sm:w-56">
              <Search className="absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جست‌وجوی نام فایل…"
                className="h-9 rounded-xl ps-8 text-xs"
                aria-label="جست‌وجوی نام فایل در گالری"
              />
            </div>
          </div>

          {/* — شبکه‌ی فایل‌ها (اسکرول داخلی) — */}
          <div className="max-h-[55vh] overflow-y-auto">
            {loading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-44 animate-pulse rounded-2xl bg-foreground/[0.05] dark:bg-white/[0.05]"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-8 text-center">
                <SearchX className="size-8 text-muted-foreground" />
                <p className="text-xs font-bold text-destructive">{error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs font-bold"
                  onClick={() => {
                    fetchedRef.current = false;
                    setOpen(false);
                    setTimeout(() => setOpen(true), 50);
                  }}
                >
                  تلاش مجدد
                </Button>
              </div>
            ) : !files || files.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-8 text-center">
                <PackageOpen className="size-8 text-muted-foreground" />
                <p className="text-sm font-black text-foreground">
                  هنوز فایلی در گالری نیست
                </p>
                <p className="max-w-sm text-xs leading-6 text-muted-foreground">
                  فایل‌هایی که در بخش‌های مختلف پنل بارگذاری می‌شوند به‌طور خودکار
                  این‌جا آرشیو می‌شوند؛ ابتدا یک فایل بارگذاری کنید.
                </p>
              </div>
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-8 text-center">
                <SearchX className="size-8 text-muted-foreground" />
                <p className="text-sm font-black text-foreground">
                  فایلی با این فیلترها یافت نشد
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs font-bold"
                  onClick={() => {
                    setCategory("all");
                    setQuery("");
                  }}
                >
                  نمایش همه‌ی فایل‌ها
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {visible.map((file) => (
                  <PickerFileCard key={file.id} file={file} onPick={() => pick(file)} />
                ))}
              </div>
            )}
          </div>

          {loading && files === null ? (
            <p className="flex items-center justify-center gap-2 text-xs font-bold text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              در حال دریافت فهرست فایل‌ها…
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
