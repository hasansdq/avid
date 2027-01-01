"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Dumbbell,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  GraduationCap,
  Images,
  Layers,
  Link2,
  Loader2,
  Pencil,
  Paperclip,
  Plus,
  Presentation,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ImageUrlField } from "@/components/admin/shared/image-url-field";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { PublishSwitch } from "@/components/admin/shared/publish-switch";
import { btnGradient } from "@/components/admin/shared/styles";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import type {
  ExerciseCategoryWithMeta,
  ExerciseWithMeta,
} from "@/components/admin/types";
import {
  EXERCISE_FILE_EXTS,
  EXERCISE_MAX_FILES,
  EXERCISE_STATUS_LABELS,
  EXERCISE_FILE_KIND_LABELS,
  EXERCISES_GALLERY_SECTION,
  exerciseFileKindOf,
  exerciseFileSizeLabel,
  isExerciseStatus,
  nameOfPath,
  type ExerciseFileKind,
  type ExerciseFileMeta,
  type ExerciseStatus,
} from "@/lib/exercises";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";
import { MathTextInput } from "@/components/math/math-input";
import { MathText } from "@/components/math/math-text";
import { ExerciseReport } from "@/components/panel/course/exercise-report";
import { RichTextField } from "@/components/rich/rich-text-field";
import { richTextPreview } from "@/lib/rich/rich-html";

/**
 * ماژول «تمرین‌ها»ی پنل مدیریت —
 * دو سطح مدیریت در یک ماژول:
 *  ۱) دسته‌بندی تمرین‌ها: ایجاد/ویرایش/حذف + انتشار + اختصاص به ۰..n دوره
 *  ۲) تمرین‌ها: هر دسته چند تمرین با عنوان/توضیحات/پیوست‌های چندگانه
 *     (آپلود یا لینک) و وضعیت انتشار (منتشر شده | پیش‌نویس | منسوخ)
 * در پنل کاربر، صفحه‌ی «تمرین‌ها»ی هر دوره فقط دسته‌های همین دوره را
 * با تمرین‌های «منتشر شده» نشان می‌دهد.
 */

/* ————————————————— فرم‌ها ————————————————— */

interface CategoryForm {
  title: string;
  description: string;
  imageUrl: string;
  sortOrder: string;
  published: boolean;
  courseIds: string[];
}

interface ItemForm {
  categoryId: string;
  title: string;
  description: string;
  status: ExerciseStatus;
  sortOrder: string;
  files: ExerciseFileMeta[];
}

/** آیکون هر نوع پیوست */
const KIND_ICONS: Record<ExerciseFileKind, typeof File> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  zip: FileArchive,
  word: FileText,
  powerpoint: Presentation,
  excel: FileSpreadsheet,
  link: Link2,
  other: File,
};

/** نشان رنگی وضعیت تمرین */
const STATUS_BADGES: Record<ExerciseStatus, string> = {
  published:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  draft:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  deprecated:
    "border-foreground/15 bg-foreground/[0.05] text-muted-foreground dark:border-white/15 dark:bg-white/[0.05]",
};

/** سقف حجم کلاینت‌برای پیش‌چک آپلود (متناسب با نوع فایل) */
const MB = 1024 * 1024;
function maxBytesForFile(file: File): number {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["png","jpg","jpeg","webp","gif","avif","bmp","svg"].includes(ext)) return 10 * MB;
  if (["mp4","webm","ogv","ogg","mov","m4v","mkv"].includes(ext)) return 256 * MB;
  if (["mp3","wav","m4a"].includes(ext)) return 32 * MB;
  if (ext === "zip") return 64 * MB;
  if (["pdf","doc","docx","ppt","pptx","xls","xlsx"].includes(ext)) return 32 * MB;
  return 0;
}

/** برچسب فارسی نوع فایل */
function kindLabelOf(file: ExerciseFileMeta): string {
  return EXERCISE_FILE_KIND_LABELS[file.kind] ?? "فایل";
}

/* ————————————————— برچسب کمکی فرم ————————————————— */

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

/* ————————————————— مدیریت پیوست‌ها ————————————————— */

/**
 * AttachmentsField — پیوست‌های چندگانه‌ی یک تمرین: افزودن با «آپلود»
 * (kind=exercise → /uploads/exercises) یا «درج لینک»؛ هر ردیف با آیکون
 * نوع، نام، حجم و دکمه‌ی حذف.
 */
function AttachmentsField({
  files,
  onChange,
  disabled,
}: {
  files: ExerciseFileMeta[];
  onChange: (next: ExerciseFileMeta[]) => void;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<"upload" | "link" | "gallery">("upload");
  const [uploading, setUploading] = useState(false);
  /** درصد پیشرفت آپلود — null یعنی آپلودی در جریان نیست */
  const [pct, setPct] = useState<number | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const full = files.length >= EXERCISE_MAX_FILES;

  async function handleUpload(file: File | undefined) {
    if (!file || uploading || full) return;
    if (file.size === 0) {
      toast.error("فایل خالی است.");
      return;
    }
    if (!EXERCISE_FILE_EXTS.has(file.name.split(".").pop()?.toLowerCase() ?? "")) {
      toast.error(
        "فرمت پیوست باید تصویر، ویدئو، صدا، PDF، ZIP، ورد، پاورپوینت یا اکسل باشد."
      );
      return;
    }
    const max = maxBytesForFile(file);
    if (max && file.size > max) {
      const maxFa = max >= MB ? `${(max / MB).toLocaleString("en-US")} مگابایت` : `${max} بایت`;
      toast.error(`حجم این فایل حداکثر ${maxFa} می‌تواند باشد.`);
      return;
    }

    setUploading(true);
    setPct(0);
    try {
      // آپلود با پیشرفت از هلپر مشترک (fetch رویداد پیشرفت آپلود ندارد)
      const body = new FormData();
      body.append("file", file);
      body.append("kind", "exercise");
      body.append("section", EXERCISES_GALLERY_SECTION);
      const data = await uploadWithProgress<{
        url?: string;
        ext?: string;
        size?: number;
      }>("/api/admin/upload", body, {
        onProgress: (p) => setPct(p.percent),
      });
      if (!data?.url) {
        throw new Error("خطا در بارگذاری فایل.");
      }
      const ext = data.ext ?? file.name.split(".").pop()?.toLowerCase() ?? "";
      onChange([
        ...files,
        {
          url: data.url,
          name: file.name,
          ext,
          size: data.size ?? file.size,
          kind: exerciseFileKindOf(ext),
        },
      ]);
      toast.success("فایل پیوست شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در بارگذاری فایل.");
    } finally {
      setUploading(false);
      setPct(null);
    }
  }

  function addLink() {
    const url = linkUrl.trim();
    if (!url || full) return;
    if (!/^https?:\/\//i.test(url) && !url.startsWith("/uploads/exercises/")) {
      toast.error("لینک باید با http/https شروع شود یا مسیر آپلودی سایت باشد.");
      return;
    }
    const ext = url.includes("://")
      ? (new URL(url).pathname.split(".").pop() ?? "").toLowerCase()
      : (url.split(".").pop() ?? "").toLowerCase();
    onChange([
      ...files,
      {
        url,
        name: linkName.trim() || nameOfPath(url),
        ext: ext && ext.length <= 5 && !ext.includes("/") ? ext : "",
        size: 0,
        kind: exerciseFileKindOf(
          ext && !ext.includes("/") ? ext : "",
          /^https?:\/\//i.test(url)
        ),
      },
    ]);
    setLinkUrl("");
    setLinkName("");
  }

  /** افزودن فایل انتخاب‌شده از گالری سایت (بدون بارگذاری مجدد) */
  function addFromGallery(file: {
    url: string;
    originalName?: string;
    name?: string;
    ext?: string;
    size?: number;
  }) {
    if (full) return;
    // مسیر خارج از سایت (لینک اینترنتی در گالری ثبت نشده؛ همه نسبی‌اند)
    const ext =
      file.ext ||
      file.url.split(".").pop()?.toLowerCase() ||
      "";
    onChange([
      ...files,
      {
        url: file.url,
        name: file.originalName || file.name || nameOfPath(file.url),
        ext,
        size: file.size ?? 0,
        kind: exerciseFileKindOf(ext),
      },
    ]);
    toast.success("فایل از گالری پیوست شد");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-bold">
          پیوست‌های تمرین (فایل / لینک)
        </Label>
        <span className="text-[0.65rem] font-bold text-muted-foreground">
          {faDigits(files.length)} از {faDigits(EXERCISE_MAX_FILES)}
        </span>
      </div>

      {/* — فهرست پیوست‌های موجود — */}
      {files.length > 0 ? (
        <ul className="space-y-2">
          {files.map((f, i) => {
            const Icon = KIND_ICONS[f.kind] ?? File;
            return (
              <li
                key={`${f.url}-${i}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-foreground/[0.02] p-2.5 dark:bg-white/[0.03]"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                  <Icon className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-foreground">
                    {f.name}
                  </p>
                  <p className="text-[0.65rem] text-muted-foreground">
                    {kindLabelOf(f)}
                    {f.size > 0 ? ` · ${exerciseFileSizeLabel(f.size)}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-destructive hover:bg-destructive/10"
                  onClick={() => onChange(files.filter((_, j) => j !== i))}
                  aria-label={`حذف پیوست ${f.name}`}
                  disabled={disabled}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {full ? (
        <p className="text-[0.7rem] font-bold text-amber-700 dark:text-amber-300">
          حداکثر {faDigits(EXERCISE_MAX_FILES)} پیوست — برای افزودن، یکی را حذف کنید.
        </p>
      ) : (
        <div className="space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.03]">
          {/* — انتخاب روش — */}
          <div
            className="flex w-fit items-center gap-1 rounded-xl border border-border bg-background p-1"
            role="tablist"
            aria-label="روش افزودن پیوست"
          >
            {(
              [
                ["upload", "آپلود فایل", Upload],
                ["link", "درج لینک", Link2],
                ["gallery", "درج از گالری", Images],
              ] as const
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                disabled={disabled}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                  mode === m
                    ? "bg-foreground text-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>

          {mode === "upload" ? (
            <>
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center transition-colors hover:border-teal-500/40 hover:bg-teal-500/[0.03]">
                <Paperclip className="size-6 text-muted-foreground" />
                <span className="text-xs font-bold text-foreground">
                  {uploading ? "در حال بارگذاری…" : "انتخاب فایل برای آپلود"}
                </span>
                <span className="text-[0.65rem] leading-4 text-muted-foreground">
                  تصویر ≤۱۰MB · ویدئو ≤۲۵۶MB · صدا/PDF/آفیس ≤۳۲MB · ZIP ≤۶۴MB
                </span>
                <input
                  type="file"
                  className="hidden"
                  disabled={disabled || uploading}
                  onChange={(e) => {
                    void handleUpload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {uploading ? (
                  <Loader2 className="size-4 animate-spin text-teal-600" />
                ) : null}
              </label>
              {pct !== null ? (
                <UploadProgressBar percent={pct} label="در حال بارگذاری پیوست…" />
              ) : null}
            </>
          ) : mode === "gallery" ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center">
              <Images className="size-6 text-muted-foreground" />
              <span className="text-xs font-bold text-foreground">
                انتخاب از فایل‌های بارگذاری‌شده‌ی سایت
              </span>
              <span className="text-[0.65rem] leading-4 text-muted-foreground">
                تصویر، ویدئو، صدا، PDF، ZIP، آفیس — بدون مصرف دوباره‌ی حجم
              </span>
              <GalleryPickerButton
                onPick={addFromGallery}
                className="mt-1 rounded-xl"
                label="باز کردن گالری"
                disabled={disabled}
              />
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <Input
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com/file.pdf یا /uploads/exercises/…"
                  disabled={disabled}
                />
                <Input
                  value={linkName}
                  onChange={(e) => setLinkName(e.target.value)}
                  placeholder="نام نمایشی (اختیاری)"
                  disabled={disabled}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={addLink}
                disabled={disabled || !linkUrl.trim()}
              >
                <Plus className="size-4" />
                افزودن
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ————————————————— دیالوگ دسته‌بندی ————————————————— */

function CategoryDialog({
  open,
  onOpenChange,
  editing,
  courses,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: ExerciseCategoryWithMeta | null;
  courses: { id: string; title: string; published: boolean }[] | null;
  onSave: (form: CategoryForm, editing: ExerciseCategoryWithMeta | null) => Promise<void>;
}) {
  const [form, setForm] = useState<CategoryForm>(() => emptyCategoryForm(editing));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(emptyCategoryForm(editing));
  }, [open, editing]);

  function set<K extends keyof CategoryForm>(key: K, value: CategoryForm[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function toggleCourse(id: string) {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            courseIds: prev.courseIds.includes(id)
              ? prev.courseIds.filter((c) => c !== id)
              : [...prev.courseIds, id],
          }
        : prev
    );
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(form, editing);
      onOpenChange(false);
    } catch {
      /* toast در onSave */
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[88vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="text-base">
            {editing ? "ویرایش دسته‌بندی تمرین" : "دسته‌بندی جدید تمرین"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          <Field label="عنوان دسته" htmlFor="ex-cat-title">
            <MathTextInput
              id="ex-cat-title"
              preview={false}
              value={form.title}
              onChange={(v) => set("title", v)}
              maxLength={80}
              placeholder="مثلاً: تمرین‌های جلسه‌ی اول"
            />
          </Field>
          {/* — تصویر بندانگشتی دسته — در کارت دسته‌ی پنل کاربر سمت راست نمایش داده می‌شود — */}
          <ImageUrlField
            id="ex-cat-image"
            label="تصویر بندانگشتی دسته (اختیاری)"
            value={form.imageUrl}
            onChange={(v) => set("imageUrl", v)}
            hint="در پنل کاربر، سمت راست عنوان دسته نمایش داده می‌شود"
            previewClassName="h-16 w-16 rounded-xl"
            previewAlt="پیش‌نمایش تصویر دسته"
            section="exercises"
          />
          <Field label="توضیح کوتاه" htmlFor="ex-cat-desc" hint="اختیاری — توضیح کوتاه درباره‌ی این دسته">
            {/* توضیح دسته تمرین — ویرایشگر متن کلاسیک */}
            <RichTextField
              uploadKind="exercise"
              id="ex-cat-desc"
              value={form.description}
              onChange={(v) => set("description", v)}
              minHeight={130}
              maxChars={300}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ترتیب نمایش" htmlFor="ex-cat-sort">
              <Input
                id="ex-cat-sort"
                type="number"
                min={0}
                value={form.sortOrder}
                onChange={(e) => set("sortOrder", e.target.value)}
              />
            </Field>
            <div className="flex items-center justify-between rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.03]">
              <Label htmlFor="ex-cat-published" className="text-xs font-bold">
                منتشر شده
              </Label>
              <Switch
                id="ex-cat-published"
                checked={form.published}
                onCheckedChange={(v) => set("published", v)}
              />
            </div>
          </div>

          {/* — اختصاص دسته به دوره‌ها (۰ تا چند) — */}
          <Field
            label="اختصاص به دوره‌ها"

          >
            <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-foreground/[0.02] p-2.5 dark:bg-white/[0.03]">
              {courses === null ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری دوره‌ها…</p>
              ) : courses.length === 0 ? (
                <p className="text-xs text-muted-foreground">هنوز دوره‌ای ساخته نشده است.</p>
              ) : (
                courses.map((c) => {
                  const checked = form.courseIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                        checked
                          ? "bg-teal-500/10 text-foreground dark:bg-teal-400/10"
                          : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCourse(c.id)}
                        className="size-4 accent-teal-600"
                      />
                      <GraduationCap className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-bold">{c.title}</span>
                      {!c.published ? (
                        <span className="shrink-0 rounded-full border border-foreground/15 bg-foreground/[0.05] px-1.5 py-0.5 text-[0.55rem] text-muted-foreground">
                          پیش‌نویس
                        </span>
                      ) : null}
                    </label>
                  );
                })
              )}
            </div>
            {form.courseIds.length > 0 ? (
              <p className="text-[0.65rem] font-bold text-teal-700 dark:text-teal-300">
                {faDigits(form.courseIds.length)} دوره انتخاب شده
              </p>
            ) : null}
          </Field>
        </div>

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <Button onClick={handleSave} disabled={saving} className={`rounded-xl ${btnGradient}`}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {editing ? "ذخیره تغییرات" : "ایجاد دسته"}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="rounded-xl">
            انصراف
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function emptyCategoryForm(editing: ExerciseCategoryWithMeta | null): CategoryForm {
  return {
    title: editing?.title ?? "",
    description: editing?.description ?? "",
    imageUrl: editing?.imageUrl ?? "",
    sortOrder: editing ? String(editing.sortOrder) : "",
    published: editing?.published ?? true,
    courseIds: editing ? editing.courses.map((c) => c.id) : [],
  };
}

/* ————————————————— دیالوگ تمرین ————————————————— */

function ItemDialog({
  open,
  onOpenChange,
  editing,
  categories,
  defaultCategoryId,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: ExerciseWithMeta | null;
  categories: ExerciseCategoryWithMeta[];
  defaultCategoryId: string;
  onSave: (form: ItemForm, editing: ExerciseWithMeta | null) => Promise<void>;
}) {
  const [form, setForm] = useState<ItemForm>(() => emptyItemForm(editing, defaultCategoryId, categories));
  const [saving, setSaving] = useState(false);

  // فقط هنگام باز شدن دیالوگ مقداردهی اولیه — فرم داخل دیالوگ است و
  // تغییرات فیلدها نباید ریست شود
  useEffect(() => {
    if (open) setForm(emptyItemForm(editing, defaultCategoryId, categories));
  }, [open, editing, defaultCategoryId, categories.length, categories]);

  function set<K extends keyof ItemForm>(key: K, value: ItemForm[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(form, editing);
      onOpenChange(false);
    } catch {
      /* toast در onSave */
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="text-base">
            {editing ? "ویرایش تمرین" : "تمرین جدید"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="دسته‌بندی" htmlFor="ex-item-cat">
              <Select
                value={form.categoryId}
                onValueChange={(v) => set("categoryId", v)}
              >
                <SelectTrigger id="ex-item-cat" className="w-full">
                  <SelectValue placeholder="انتخاب دسته" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="وضعیت" htmlFor="ex-item-status">
              <Select
                value={form.status}
                onValueChange={(v) => {
                  if (isExerciseStatus(v)) set("status", v);
                }}
              >
                <SelectTrigger id="ex-item-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["published", "draft", "deprecated"] as const).map((s) => (
                    <SelectItem key={s} value={s}>
                      {EXERCISE_STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="عنوان تمرین" htmlFor="ex-item-title">
            <MathTextInput
              id="ex-item-title"
              preview={false}
              value={form.title}
              onChange={(v) => set("title", v)}
              maxLength={160}
              placeholder="مثلاً: تمرین حلقه‌های تکرار"
            />
          </Field>
          <Field label="توضیحات" htmlFor="ex-item-desc">
            {/* توضیحات تمرین — ویرایشگر متن کلاسیک */}
            <RichTextField
              uploadKind="exercise"
              id="ex-item-desc"
              value={form.description}
              onChange={(v) => set("description", v)}
              minHeight={200}
              maxChars={3000}
            />
          </Field>

          <AttachmentsField
            files={form.files}
            onChange={(next) => set("files", next)}
            disabled={saving}
          />

          <Field label="ترتیب نمایش" htmlFor="ex-item-sort">
            <Input
              id="ex-item-sort"
              type="number"
              min={0}
              value={form.sortOrder}
              onChange={(e) => set("sortOrder", e.target.value)}
            />
          </Field>
        </div>

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <Button onClick={handleSave} disabled={saving} className={`rounded-xl ${btnGradient}`}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {editing ? "ذخیره تغییرات" : "ایجاد تمرین"}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="rounded-xl">
            انصراف
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function emptyItemForm(
  editing: ExerciseWithMeta | null,
  defaultCategoryId: string,
  categories: ExerciseCategoryWithMeta[]
): ItemForm {
  const fallback =
    defaultCategoryId || categories[0]?.id || "";
  return {
    categoryId: editing?.categoryId ?? fallback,
    title: editing?.title ?? "",
    description: editing?.description ?? "",
    status: editing && isExerciseStatus(editing.status) ? editing.status : "draft",
    sortOrder: editing ? String(editing.sortOrder) : "",
    files: editing ? [...(editing.files ?? [])] : [],
  };
}

/* ————————————————— ماژول اصلی ————————————————— */

export function ExercisesModule() {
  const [categories, setCategories] = useState<ExerciseCategoryWithMeta[] | null>(null);
  const [items, setItems] = useState<ExerciseWithMeta[] | null>(null);
  const [courses, setCourses] = useState<{ id: string; title: string; published: boolean }[] | null>(null);
  const [loading, setLoading] = useState(true);

  // — دیالوگ دسته —
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ExerciseCategoryWithMeta | null>(null);

  // — دیالوگ تمرین —
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExerciseWithMeta | null>(null);
  const [itemDefaultCat, setItemDefaultCat] = useState("");

  // — فیلتر دسته در لیست تمرین‌ها —
  const [filterCat, setFilterCat] = useState("all");
  const [reportCourse, setReportCourse] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [cats, its, crs] = await Promise.all([
        apiFetch<ExerciseCategoryWithMeta[]>("/api/admin/exercises/categories"),
        apiFetch<ExerciseWithMeta[]>("/api/admin/exercises/items"),
        apiFetch<{ id: string; title: string; published: boolean }[]>("/api/admin/courses"),
      ]);
      setCategories(cats);
      setItems(its);
      setCourses(crs.map((c) => ({ id: c.id, title: c.title, published: c.published })));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* ————— ذخیره‌ی دسته (ایجاد/ویرایش + دوره‌های اختصاص‌یافته) ————— */
  async function handleSaveCat(form: CategoryForm, editing: ExerciseCategoryWithMeta | null) {
    const title = form.title.trim();
    if (title.length < 2 || title.length > 80) {
      toast.error("عنوان دسته باید بین ۲ تا ۸۰ نویسه باشد.");
      throw new Error("invalid");
    }
    const payload = {
      title,
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim(),
      sortOrder: Number(form.sortOrder) || 0,
      published: form.published,
      courseIds: form.courseIds,
    };
    try {
      if (editing) {
        await apiFetch(`/api/admin/exercises/categories/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("دسته‌بندی ویرایش شد");
      } else {
        await apiFetch("/api/admin/exercises/categories", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("دسته‌بندی جدید ایجاد شد");
      }
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  async function toggleCatPublish(cat: ExerciseCategoryWithMeta) {
    const next = !cat.published;
    setCategories((prev) =>
      prev ? prev.map((c) => (c.id === cat.id ? { ...c, published: next } : c)) : prev
    );
    try {
      await apiFetch(`/api/admin/exercises/categories/${cat.id}`, {
        method: "PUT",
        body: JSON.stringify({ published: next }),
      });
    } catch (error) {
      setCategories((prev) =>
        prev ? prev.map((c) => (c.id === cat.id ? { ...c, published: !next } : c)) : prev
      );
      toastApiError(error);
    }
  }

  async function handleDeleteCat(cat: ExerciseCategoryWithMeta) {
    try {
      await apiFetch(`/api/admin/exercises/categories/${cat.id}`, { method: "DELETE" });
      toast.success("دسته‌بندی حذف شد");
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  /* ————— ذخیره‌ی تمرین ————— */
  async function handleSaveItem(form: ItemForm, editing: ExerciseWithMeta | null) {
    const title = form.title.trim();
    if (!form.categoryId) {
      toast.error("دسته‌بندی تمرین را انتخاب کنید.");
      throw new Error("invalid");
    }
    if (title.length < 2 || title.length > 160) {
      toast.error("عنوان تمرین باید بین ۲ تا ۱۶۰ نویسه باشد.");
      throw new Error("invalid");
    }
    const payload = {
      categoryId: form.categoryId,
      title,
      description: form.description.trim(),
      status: form.status,
      sortOrder: Number(form.sortOrder) || 0,
      files: form.files,
    };
    try {
      if (editing) {
        await apiFetch(`/api/admin/exercises/items/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("تمرین ویرایش شد");
      } else {
        await apiFetch("/api/admin/exercises/items", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("تمرین جدید ایجاد شد");
      }
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  async function handleDeleteItem(item: ExerciseWithMeta) {
    try {
      await apiFetch(`/api/admin/exercises/items/${item.id}`, { method: "DELETE" });
      toast.success("تمرین حذف شد");
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  async function handleItemStatus(item: ExerciseWithMeta, status: ExerciseStatus) {
    if (item.status === status) return;
    setItems((prev) =>
      prev ? prev.map((i) => (i.id === item.id ? { ...i, status } : i)) : prev
    );
    try {
      await apiFetch(`/api/admin/exercises/items/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      });
    } catch (error) {
      setItems((prev) =>
        prev ? prev.map((i) => (i.id === item.id ? { ...i, status: item.status } : i)) : prev
      );
      toastApiError(error);
    }
  }

  const filteredItems = useMemo(() => {
    if (!items) return null;
    if (filterCat === "all") return items;
    return items.filter((i) => i.categoryId === filterCat);
  }, [items, filterCat]);

  const hasCategories = (categories?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="تمرین‌ها"
        description="دسته‌بندی تمرین‌ها و اختصاص آن‌ها به دوره‌ها؛ هر تمرین با عنوان، توضیحات و پیوست‌های چندگانه"
      >
        <Button
          onClick={() => {
            setEditingItem(null);
            setItemDefaultCat(filterCat === "all" ? "" : filterCat);
            setItemDialogOpen(true);
          }}
          disabled={!hasCategories}
          className={`rounded-xl ${btnGradient}`}
        >
          <Plus className="size-4" />
          تمرین جدید
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setEditingCat(null);
            setCatDialogOpen(true);
          }}
          className="rounded-xl"
        >
          <Layers className="size-4" />
          دسته‌بندی جدید
        </Button>
      </ModuleHeader>
      <section className="space-y-3 rounded-xl border border-border p-3">
        <Label>گزارش پیشرفت هنرجویان بر اساس دوره</Label>
        <Select value={reportCourse} onValueChange={setReportCourse}><SelectTrigger><SelectValue placeholder="انتخاب دوره" /></SelectTrigger><SelectContent>{(courses ?? []).map(c => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent></Select>
        {reportCourse && <ExerciseReport role="admin" courseId={reportCourse} />}
      </section>

      {loading && categories === null && items === null ? (
        <div className="glass animate-pulse space-y-4 p-6">
          <div className="h-8 w-40 rounded-full bg-foreground/10" />
          <div className="h-24 rounded-2xl bg-foreground/5" />
          <div className="h-24 rounded-2xl bg-foreground/5" />
        </div>
      ) : (
        <>
          {/* ————————— بخش ۱: دسته‌بندی‌ها ————————— */}
          <section aria-label="دسته‌بندی تمرین‌ها" className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
              <Layers className="size-4 text-teal-600 dark:text-teal-300" />
              دسته‌بندی‌ها
            </h2>
            {categories && categories.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="هنوز دسته‌بندی‌ای ساخته نشده"
                description="ابتدا یک دسته‌بندی بسازید و به دوره‌ها اختصاص دهید، سپس در هر دسته تمرین ایجاد کنید."
              >
                <Button
                  onClick={() => {
                    setEditingCat(null);
                    setCatDialogOpen(true);
                  }}
                  className={`rounded-xl ${btnGradient}`}
                >
                  <Plus className="size-4" />
                  دسته‌بندی جدید
                </Button>
              </EmptyState>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {(categories ?? []).map((cat) => (
                  <article
                    key={cat.id}
                    className="glass flex flex-col gap-3 rounded-2xl p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      {/* بندانگشتی دسته — کنار عنوان (در نبود تصویر، آیکون) */}
                      {cat.imageUrl ? (
                                                <img
                          src={cat.imageUrl}
                          alt=""
                          aria-hidden
                          className="size-11 shrink-0 rounded-xl border border-border object-cover"
                        />
                      ) : (
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                          <BookOpen className="size-4.5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-black text-foreground">
                          <MathText as="span" value={cat.title} />
                        </h3>
                        {cat.description ? (
                          /* پیش‌نمایش توضیح دسته — استخراج متن ساده از HTML غنی */
                          <MathText as="p" value={richTextPreview(cat.description)} className="mt-1 line-clamp-2 text-[0.7rem] leading-5 text-muted-foreground" />
                        ) : null}
                      </div>
                      <PublishSwitch
                        published={cat.published}
                        onToggle={() => void toggleCatPublish(cat)}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[0.65rem] font-bold">
                      <span className="rounded-full border border-border bg-foreground/[0.03] px-2 py-0.5 text-muted-foreground dark:bg-white/[0.04]">
                        <Dumbbell className="me-1 inline size-3" />
                        {faDigits(cat._count.items)} تمرین
                      </span>
                      <span className="rounded-full border border-teal-600/20 bg-teal-500/[0.07] px-2 py-0.5 text-teal-700 dark:border-teal-400/20 dark:bg-teal-400/[0.08] dark:text-teal-300">
                        <GraduationCap className="me-1 inline size-3" />
                        {faDigits(cat.courses.length)} دوره
                      </span>
                    </div>
                    {cat.courses.length > 0 ? (
                      <p className="line-clamp-1 text-[0.6rem] text-muted-foreground" title={cat.courses.map((c) => c.title).join("، ")}>
                        {cat.courses.map((c) => c.title).join("، ")}
                      </p>
                    ) : (
                      <p className="text-[0.6rem] font-bold text-amber-700 dark:text-amber-300">
                        به هیچ دوره‌ای اختصاص نیافته — برای کاربران نمایش داده نمی‌شود
                      </p>
                    )}

                    <div className="mt-auto flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-lg text-xs"
                        onClick={() => {
                          setEditingCat(cat);
                          setCatDialogOpen(true);
                        }}
                      >
                        <Pencil className="size-3.5" />
                        ویرایش
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-lg text-xs"
                        onClick={() => {
                          setEditingItem(null);
                          setItemDefaultCat(cat.id);
                          setFilterCat(cat.id);
                          setItemDialogOpen(true);
                        }}
                      >
                        <Plus className="size-3.5" />
                        تمرین جدید
                      </Button>
                      <ConfirmDelete
                        title="حذف دسته‌بندی تمرین"
                        description={`«${cat.title}» و همه‌ی تمرین‌های آن (${faDigits(cat._count.items)} عدد) برای همیشه حذف می‌شوند. پیوند دوره‌ها هم قطع می‌شود.`}
                        onConfirm={() => handleDeleteCat(cat)}
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          className="ms-auto size-8 text-destructive hover:bg-destructive/10"
                          aria-label={`حذف دسته ${cat.title}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </ConfirmDelete>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* ————————— بخش ۲: تمرین‌ها ————————— */}
          <section aria-label="فهرست تمرین‌ها" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
                <Dumbbell className="size-4 text-teal-600 dark:text-teal-300" />
                فهرست تمرین‌ها
              </h2>
              {hasCategories ? (
                <Select value={filterCat} onValueChange={setFilterCat}>
                  <SelectTrigger className="w-48 rounded-xl text-xs" aria-label="فیلتر دسته">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="all">همه‌ی دسته‌ها</SelectItem>
                    {(categories ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>

            {filteredItems && filteredItems.length === 0 ? (
              <EmptyState
                icon={Dumbbell}
                title={filterCat === "all" ? "هنوز تمرینی ساخته نشده" : "در این دسته تمرینی نیست"}
                description={
                  hasCategories
                    ? "با دکمه‌ی «تمرین جدید» برای دسته‌های انتخاب‌شده تمرین بسازید."
                    : "ابتدا یک دسته‌بندی بسازید."
                }
              >
                {hasCategories ? (
                  <Button
                    onClick={() => {
                      setEditingItem(null);
                      setItemDefaultCat(filterCat === "all" ? "" : filterCat);
                      setItemDialogOpen(true);
                    }}
                    className={`rounded-xl ${btnGradient}`}
                  >
                    <Plus className="size-4" />
                    تمرین جدید
                  </Button>
                ) : null}
              </EmptyState>
            ) : (
              <div className="glass overflow-hidden rounded-2xl">
                <ul className="divide-y divide-border/60">
                  {(filteredItems ?? []).map((item) => {
                    const catTitle =
                      item.category?.title ??
                      categories?.find((c) => c.id === item.categoryId)?.title ??
                      "بدون دسته";
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-foreground/[0.02] dark:hover:bg-white/[0.02]"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                          <Dumbbell className="size-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-black text-foreground"><MathText as="span" value={item.title} /></p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                            <span className="rounded-full border border-border bg-foreground/[0.03] px-2 py-0.5 font-bold dark:bg-white/[0.04]">
                              {catTitle}
                            </span>
                            {item.files.length > 0 ? (
                              <span className="flex items-center gap-1">
                                <Paperclip className="size-3" />
                                {faDigits(item.files.length)} پیوست
                              </span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-300">بدون پیوست</span>
                            )}
                          </div>
                        </div>
                        <Select
                          value={item.status}
                          onValueChange={(v) => {
                            if (isExerciseStatus(v)) void handleItemStatus(item, v);
                          }}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-28 rounded-full border px-2.5 text-[0.65rem] font-bold",
                              STATUS_BADGES[
                                isExerciseStatus(item.status) ? item.status : "draft"
                              ]
                            )}
                            aria-label={`وضعیت تمرین ${item.title}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["published", "draft", "deprecated"] as const).map((s) => (
                              <SelectItem key={s} value={s}>
                                {EXERCISE_STATUS_LABELS[s]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            onClick={() => {
                              setEditingItem(item);
                              setItemDialogOpen(true);
                            }}
                            aria-label={`ویرایش تمرین ${item.title}`}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <ConfirmDelete
                            title="حذف تمرین"
                            description={`«${item.title}» برای همیشه حذف می‌شود.`}
                            onConfirm={() => handleDeleteItem(item)}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-destructive hover:bg-destructive/10"
                              aria-label={`حذف تمرین ${item.title}`}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </ConfirmDelete>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        </>
      )}

      {/* ————— دیالوگ‌ها ————— */}
      <CategoryDialog
        open={catDialogOpen}
        onOpenChange={setCatDialogOpen}
        editing={editingCat}
        courses={courses}
        onSave={handleSaveCat}
      />
      <ItemDialog
        open={itemDialogOpen}
        onOpenChange={setItemDialogOpen}
        editing={editingItem}
        categories={categories ?? []}
        defaultCategoryId={itemDefaultCat}
        onSave={handleSaveItem}
      />
    </div>
  );
}

