"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Check,
  ExternalLink,
  FileText,
  ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { ConfirmDelete } from "@/components/admin/shared/confirm-delete";
import { CertificateBulkTable } from "@/components/admin/shared/certificate-bulk-table";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import { faDate, faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/* ————————————————— انواع داده ————————————————— */

/** یک گواهینامه‌ی صادرشده (پاسخ GET /api/admin/certificates) */
interface CertRow {
  id: string;
  code: string;
  /** دوره‌ی مرتبط — null یعنی گواهینامه‌ی مستقل (بدون دوره) */
  courseId: string | null;
  courseTitle: string;
  grade: number | null;
  note: string;
  /** فایل آپلودشده یا لینک خارجی (PDF یا تصویر) — خالی یعنی بدون فایل */
  fileUrl: string;
  issuedAt: string;
  /** کاربر گواهینامه — null یعنی گواهینامه‌ی بدون کاربر (بایگانی مدیر) */
  user: { firstName: string; lastName: string; phone: string } | null;
  /** نام آزاد دارنده — وقتی کاربر انتخاب نشده (صدور دسته‌جمعی) */
  holderName?: string;
  /** کد ملی ثبت‌شده هنگام صدور — کلید استعلام عمومی */
  nationalId?: string;
}

/* ————————————————— ابزارهای کمکی ————————————————— */

/** قالب شماره گواهینامه‌ی دستی — باید با اعتبارسنجی سرور (api-helpers) یکی باشد */
const MANUAL_CODE_RE = /^[A-Za-z0-9-]{3,40}$/;

/** نوع فایل گواهینامه از روی آدرس — pdf | image | none */
function fileKindOf(url: string | null | undefined): "pdf" | "image" | "none" {
  const clean = (url ?? "").trim().split("?")[0];
  if (!clean) return "none";
  return /\.pdf$/i.test(clean) ? "pdf" : "image";
}

/** نام کامل کاربر */
function fullName(u: { firstName: string; lastName: string } | null): string {
  if (!u) return "—";
  return `${u.firstName} ${u.lastName}`.trim() || "—";
}

/* ————————————————— ماژول صدور گواهینامه ————————————————— */

/**
 * CertificatesModule — مدیریت گواهینامه‌های پایان دوره:
 *  · صدور گواهینامه‌ی جدید: انتخاب کاربر و دوره‌ای که در آن شرکت کرده،
 *    آپلود فایل گواهینامه (PDF یا تصویر) و ثبت معدل/توضیح اختیاری.
 *  · ویرایش فایل، معدل و توضیح؛ حذف گواهینامه (فایل هم پاک می‌شود).
 *  · کاربر گواهینامه‌ها را در پنل خود می‌بیند و دانلود می‌کند.
 */
export function CertificatesModule() {
  const [certs, setCerts] = useState<CertRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CertRow | null>(null);
  /** فهرست دوره‌ها برای ستون «عنوان دوره»ی جدول صدور دسته‌جمعی */
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [res, coursesRes] = await Promise.all([
        apiFetch<{ certificates: CertRow[] }>("/api/admin/certificates"),
        apiFetch<{ id: string; title: string }[]>("/api/admin/courses").catch(() => []),
      ]);
      setCerts(Array.isArray(res.certificates) ? res.certificates : []);
      setCourses(Array.isArray(coursesRes) ? coursesRes : []);
    } catch (error) {
      toastApiError(error);
      setCerts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="صدور گواهینامه"
        description="صدور دسته‌جمعی گواهینامه — جدول زیر را با دکمه‌ی «+» گسترش دهید؛ تنها کد ملی اجباری است و گواهینامه‌ی صادرشده با همان کد ملی در استعلام عمومی /certificate پیدا می‌شود."
      />

      {/* ————— جدول صدور دسته‌جمعی — فرم جدید صدور ————— */}
      <CertificateBulkTable courses={courses} onIssued={load} />

      {/* ————— فهرست گواهینامه‌ها ————— */}
      {loading && !certs ? (
        <TableSkeleton rows={5} cols={6} />
      ) : !certs || certs.length === 0 ? (
        <EmptyState
          icon={Award}
          title="هنوز گواهینامه‌ای صادر نشده"
          description="از جدول «صدور دسته‌جمعی» بالا، کد ملی دارنده را وارد کنید و در صورت نیاز نام، دوره، شماره و فایل گواهینامه را هم ثبت کنید."
        />
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          <div className="max-h-[68vh] overflow-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  {[
                    { label: "کاربر", className: "text-start" },
                    { label: "دوره", className: "text-start" },
                    { label: "فایل", className: "text-center" },
                    { label: "معدل", className: "text-center" },
                    { label: "شماره گواهینامه", className: "text-center" },
                    { label: "تاریخ صدور", className: "text-center" },
                    { label: "عملیات", className: "text-center" },
                  ].map((h) => (
                    <th
                      key={h.label}
                      scope="col"
                      className={cn(
                        "sticky top-0 z-10 border-b border-border bg-background px-3 py-2.5 text-xs font-black text-muted-foreground",
                        h.className
                      )}
                    >
                      {h.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {certs.map((c) => {
                  const kind = fileKindOf(c.fileUrl);
                  return (
                    <tr key={c.id} className="group/row">
                      <td className="border-b border-border/60 px-3 py-2.5 align-middle transition-colors group-hover/row:bg-muted/40">
                        <p className="text-sm font-bold text-foreground">
                          {c.user ? (
                            fullName(c.user)
                          ) : c.holderName ? (
                            c.holderName
                          ) : (
                            <span className="text-muted-foreground">بدون نام</span>
                          )}
                        </p>
                        {c.user ? (
                          <p
                            dir="ltr"
                            className="text-[0.65rem] tabular-nums text-muted-foreground"
                          >
                            {faDigits(c.user.phone)}
                          </p>
                        ) : c.nationalId ? (
                          <p
                            dir="ltr"
                            className="text-[0.65rem] tabular-nums text-muted-foreground"
                          >
                            کد ملی: {faDigits(c.nationalId)}
                          </p>
                        ) : null}
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 align-middle transition-colors group-hover/row:bg-muted/40">
                        <p
                          className="max-w-56 truncate text-sm font-bold text-foreground"
                          title={c.courseTitle}
                        >
                          {c.courseTitle || "—"}
                        </p>
                        {c.note ? (
                          <p
                            className="max-w-56 truncate text-[0.65rem] text-muted-foreground"
                            title={c.note}
                          >
                            {c.note}
                          </p>
                        ) : null}
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 text-center align-middle transition-colors group-hover/row:bg-muted/40">
                        {kind === "none" ? (
                          <span className="text-[0.65rem] text-muted-foreground">
                            بدون فایل
                          </span>
                        ) : (
                          <a
                            href={c.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex"
                            title="مشاهده فایل گواهینامه"
                          >
                            <Badge
                              className={cn(
                                "gap-1 rounded-full border-0 px-2.5 py-1 text-[0.65rem] font-black",
                                kind === "pdf"
                                  ? "bg-rose-500/15 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300"
                                  : "bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300"
                              )}
                            >
                              {kind === "pdf" ? (
                                <FileText className="size-3" />
                              ) : (
                                <ImageIcon className="size-3" />
                              )}
                              {kind === "pdf" ? "PDF" : "تصویر"}
                            </Badge>
                          </a>
                        )}
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 text-center align-middle transition-colors group-hover/row:bg-muted/40">
                        {c.grade !== null && c.grade !== undefined ? (
                          <span
                            className={cn(
                              "text-sm font-black tabular-nums",
                              c.grade >= 85
                                ? "text-emerald-600 dark:text-emerald-300"
                                : c.grade >= 50
                                  ? "text-teal-600 dark:text-teal-300"
                                  : "text-amber-600 dark:text-amber-300"
                            )}
                          >
                            {faDigits(c.grade)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 text-center align-middle transition-colors group-hover/row:bg-muted/40">
                        <span
                          dir="ltr"
                          className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[0.65rem] font-black tracking-wide text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300"
                        >
                          {c.code}
                        </span>
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 text-center align-middle transition-colors group-hover/row:bg-muted/40">
                        <span className="text-xs font-bold text-muted-foreground">
                          {faDate(c.issuedAt)}
                        </span>
                      </td>
                      <td className="border-b border-border/60 px-3 py-2.5 text-center align-middle transition-colors group-hover/row:bg-muted/40">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setEditing(c)}
                            aria-label={`ویرایش گواهینامه ${c.code}`}
                            title="ویرایش شماره گواهینامه، دوره، فایل، معدل و توضیح"
                            className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <ConfirmDelete
                            title="حذف گواهینامه"
                            description={`گواهینامه‌ی ${c.courseTitle ? `دوره‌ی «${c.courseTitle}»` : "بدون دوره"} برای ${fullName(c.user)} حذف شود؟ فایل آپلودشده هم پاک می‌شود و کاربر دیگر آن را در پنل خود نمی‌بیند.`}
                            onConfirm={async () => {
                              await apiFetch(
                                `/api/admin/certificates/${c.id}`,
                                { method: "DELETE" }
                              );
                              toast.success("گواهینامه حذف شد.");
                              await load();
                            }}
                          >
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`حذف گواهینامه ${c.code}`}
                              title="حذف گواهینامه"
                              className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </ConfirmDelete>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ————— دیالوگ ویرایش ————— */}
      <EditDialog
        cert={editing}
        onClose={() => setEditing(null)}
        onSaved={load}
      />
    </div>
  );
}

/**
 * CertificateFileField — انتخاب فایل گواهینامه (PDF یا تصویر ≤۱۰MB).
 * دو راه: بارگذاری فایل از طریق /api/admin/upload (kind=certificate)
 * یا واردکردن لینک مستقیم فایل (https://… یا مسیر نسبی /…).
 * آدرس برگشتی نگه داشته می‌شود؛ تصویر پیش‌نمایش زنده دارد.
 */
function CertificateFileField({
  value,
  onChange,
  label = "فایل گواهینامه (PDF یا تصویر)",
  required = true,
}: {
  value: string;
  onChange: (url: string) => void;
  label?: string;
  required?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  /** درصد پیشرفت آپلود — null یعنی آپلودی در جریان نیست */
  const [pct, setPct] = useState<number | null>(null);
  const [fileName, setFileName] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const kind = fileKindOf(value);

  /** نام نمایشی فایل از روی آخرین بخش آدرس لینک */
  function displayNameOf(url: string): string {
    const seg = url.split("?")[0].split("/").filter(Boolean).pop() ?? "";
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  }

  /** ثبت لینک مستقیم فایل گواهینامه به‌جای بارگذاری */
  function applyLink() {
    const v = linkUrl.trim();
    if (!v) {
      setLinkError("لینک فایل گواهینامه را وارد کنید.");
      return;
    }
    if (v.length > 1000 || /\s/.test(v)) {
      setLinkError("لینک واردشده معتبر نیست؛ لینک نباید فاصله داشته باشد.");
      return;
    }
    if (!(/^https?:\/\//i.test(v) || (v.startsWith("/") && !v.startsWith("//")))) {
      setLinkError("لینک باید با https://، http:// یا مسیر نسبی (‏/…) شروع شود.");
      return;
    }
    setLinkError(null);
    onChange(v);
    setFileName(displayNameOf(v) || "فایل گواهینامه (لینک)");
    setPreviewFailed(false);
    setLinkUrl("");
    toast.success("لینک فایل گواهینامه ثبت شد");
  }

  async function handleUpload(file: File | undefined) {
    if (!file || uploading) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("حجم فایل گواهینامه حداکثر ۱۰ مگابایت می‌تواند باشد.");
      return;
    }
    setUploading(true);
    setPct(0);
    try {
      // آپلود با پیشرفت از هلپر مشترک (fetch رویداد پیشرفت آپلود ندارد)
      const body = new FormData();
      body.append("file", file);
      body.append("kind", "certificate");
      body.append("section", "certificates");
      const data = await uploadWithProgress<{ url?: string }>(
        "/api/admin/upload",
        body,
        { onProgress: (p) => setPct(p.percent) }
      );
      if (!data?.url) {
        throw new Error("خطا در بارگذاری فایل.");
      }
      onChange(data.url);
      setFileName(file.name);
      setPreviewFailed(false);
      toast.success("فایل گواهینامه بارگذاری شد");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در بارگذاری فایل."
      );
    } finally {
      setUploading(false);
      setPct(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="cert-file">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>

      {/* نمایش فایل انتخاب‌شده */}
      {value ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-foreground/[0.02] p-3">
          {kind === "image" && !previewFailed ? (
            <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-foreground/[0.03]">
              {/* لینک امضاشده (?sig=) — <img> مستقیم؛ بهینه‌ساز next/image کوئری را رد می‌کند */}
              <img
                src={value}
                alt="پیش‌نمایش گواهینامه"
                className="absolute inset-0 h-full w-full object-contain"
                onError={() => setPreviewFailed(true)}
              />
            </div>
          ) : (
            <span
              className={cn(
                "flex h-20 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-gradient-to-br text-white",
                kind === "pdf"
                  ? "from-rose-500 to-red-600 shadow-lg shadow-rose-500/25"
                  : "from-teal-500 to-emerald-600 shadow-lg shadow-teal-500/25"
              )}
            >
              {kind === "pdf" ? (
                <FileText className="size-6" />
              ) : (
                <ImageIcon className="size-6" />
              )}
              <span className="text-[0.55rem] font-black">
                {kind === "pdf" ? "PDF" : "تصویر"}
              </span>
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-xs font-black text-foreground">
              {fileName || "فایل گواهینامه بارگذاری‌شده"}
            </p>
            <p dir="ltr" className="truncate text-[0.65rem] text-muted-foreground">
              {value}
            </p>
            <div className="flex items-center gap-1.5 pt-0.5">
              <a
                href={value}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border px-2 text-[0.65rem] font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                <ExternalLink className="size-3" />
                مشاهده
              </a>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="h-7 rounded-lg px-2 text-[0.65rem] font-bold text-muted-foreground hover:text-foreground"
              >
                <Upload className="size-3" />
                جایگزینی
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploading}
                onClick={() => {
                  onChange("");
                  setFileName("");
                }}
                className="h-7 rounded-lg px-2 text-[0.65rem] font-bold text-muted-foreground hover:text-destructive"
              >
                <X className="size-3" />
                حذف
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-foreground/[0.02] px-4 py-8 transition-colors hover:border-amber-500/50 hover:bg-amber-500/[0.03] disabled:opacity-60"
        >
          {uploading ? (
            <>
              <Loader2 className="size-6 animate-spin text-amber-600 dark:text-amber-300" />
              <span className="text-xs font-bold text-muted-foreground">
                در حال بارگذاری…
              </span>
            </>
          ) : (
            <>
              <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/25">
                <Upload className="size-5 text-amber-950" />
              </span>
              <span className="text-xs font-black text-foreground">
                بارگذاری فایل گواهینامه
              </span>
              <span className="text-[0.65rem] text-muted-foreground">
                PDF یا تصویر (PNG، JPG، WebP) — حداکثر ۱۰ مگابایت
              </span>
              <span className="text-[0.65rem] font-bold text-muted-foreground">
                یا از کادر «لینک فایل» زیر، آدرس مستقیم فایل را وارد کنید
              </span>
            </>
          )}
        </button>
      )}

      {/* — ثبت لینک مستقیم فایل به‌جای بارگذاری — */}
      <div className="space-y-1.5">
        <Label
          htmlFor="cert-file-link"
          className="text-[0.7rem] font-bold text-muted-foreground"
        >
          لینک فایل گواهینامه
        </Label>
        <div className="flex gap-2">
          <Input
            id="cert-file-link"
            dir="ltr"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              if (linkError) setLinkError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
            }}
            placeholder="https://example.com/certificate.pdf"
            autoComplete="off"
            className="h-10 rounded-xl text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={applyLink}
            className="h-10 shrink-0 rounded-xl px-3 text-xs font-bold"
          >
            <Link2 className="size-3.5" />
            ثبت لینک
          </Button>
          <GalleryPickerButton
            onPick={(file) => {
              onChange(file.url);
              setFileName(file.originalName || file.name || "فایل گواهینامه (گالری)");
              setPreviewFailed(false);
              setLinkUrl("");
              setLinkError(null);
              toast.success("فایل گواهینامه از گالری درج شد");
            }}
            categories={["image", "document"]}
            label="از گالری"
            className="h-10 rounded-xl px-3 text-xs font-bold"
            disabled={uploading}
          />
        </div>
        {linkError ? (
          <p className="text-[0.65rem] font-bold text-destructive">{linkError}</p>
        ) : null}
      </div>

      <input
        ref={fileInputRef}
        id="cert-file"
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="انتخاب فایل گواهینامه"
        onChange={(e) => {
          const file = e.target.files?.[0];
          void handleUpload(file);
        }}
      />
      {pct !== null ? (
        <UploadProgressBar
          percent={pct}
          label={value ? "در حال بارگذاری فایل جدید…" : "در حال بارگذاری فایل گواهینامه…"}
        />
      ) : null}
    </div>
  );
}

/* ————————————————— دیالوگ ویرایش ————————————————— */

/**
 * EditDialog — ویرایش گواهینامه‌ی صادرشده:
 * کاربر و دوره ثابت است؛ فایل، معدل و توضیح قابل تغییرند.
 */
function EditDialog({
  cert,
  onClose,
  onSaved,
}: {
  cert: CertRow | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [fileUrl, setFileUrl] = useState("");
  const [grade, setGrade] = useState("");
  const [note, setNote] = useState("");
  /** شماره گواهینامه — قابل ویرایش دستی */
  const [code, setCode] = useState("");
  /** دوره‌ی گواهینامه — رشته‌ی خالی یعنی «بدون دوره» */
  const [courseId, setCourseId] = useState("");
  /** دوره‌ی اصلی هنگام باز شدن — برای تشخیص تغییر دوره */
  const [originalCourseId, setOriginalCourseId] = useState("");
  /** فهرست همه‌ی دوره‌ها برای انتخابگر ویرایش */
  const [courses, setCourses] = useState<{ id: string; title: string }[] | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);

  /** فایل اصلی هنگام باز شدن — برای تشخیص جایگزینی فایل */
  const [originalFile, setOriginalFile] = useState("");

  useEffect(() => {
    if (!cert) return;
    setFileUrl(cert.fileUrl);
    setOriginalFile(cert.fileUrl);
    setGrade(
      cert.grade !== null && cert.grade !== undefined
        ? String(cert.grade)
        : ""
    );
    setNote(cert.note ?? "");
    setCode(cert.code);
    setCourseId(cert.courseId ?? "");
    setOriginalCourseId(cert.courseId ?? "");
    setCourses(null);
    // فهرست دوره‌ها برای انتخابگر (دوره‌ی گواهینامه قابل تغییر است)
    void (async () => {
      try {
        const res = await apiFetch<{ id: string; title: string }[]>(
          "/api/admin/courses"
        );
        setCourses(Array.isArray(res) ? res : []);
      } catch {
        setCourses([]);
      }
    })();
  }, [cert]);

  async function submit() {
    if (!cert || submitting) return;
    const manualCode = code.trim();
    if (!MANUAL_CODE_RE.test(manualCode)) {
      toast.error(
        "شماره گواهینامه باید ۳ تا ۴۰ نویسه از حروف انگلیسی، رقم و خط تیره باشد (مثلاً AVD-3F9A2B1C)."
      );
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/certificates/${cert.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          grade: grade.trim() === "" ? null : grade.trim(),
          note: note.trim(),
          // شماره گواهینامه فقط هنگام تغییر ارسال می‌شود
          ...(manualCode !== cert.code ? { code: manualCode } : {}),
          // دوره فقط هنگام تغییر ارسال می‌شود — خالی یعنی «بدون دوره»
          ...(courseId !== originalCourseId ? { courseId } : {}),
          ...(fileUrl !== originalFile ? { fileUrl } : {}),
        }),
      });
      toast.success(
        manualCode !== cert.code
          ? `گواهینامه به‌روزرسانی شد؛ شماره گواهینامه جدید: ${manualCode}`
          : "گواهینامه به‌روزرسانی شد."
      );
      await onSaved();
      onClose();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={cert !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-h-[85vh] overflow-y-auto rounded-2xl gap-5 sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <span className="flex size-9 items-center justify-center rounded-xl bg-foreground/[0.06]">
              <Pencil className="size-4.5 text-muted-foreground" />
            </span>
            ویرایش گواهینامه
          </DialogTitle>
        </DialogHeader>

        {cert ? (
          <>
            {/* — مشخصات ثابت — */}
            <div className="space-y-2 rounded-2xl border border-border bg-foreground/[0.02] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-muted-foreground">کاربر:</span>
                <span className="font-black text-foreground">
                  {cert.user ? (
                    <>
                      {fullName(cert.user)}
                      <span
                        dir="ltr"
                        className="ms-2 text-[0.65rem] font-bold tabular-nums text-muted-foreground"
                      >
                        {faDigits(cert.user.phone)}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{cert.holderName || "بدون کاربر (بایگانی)"}</span>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-muted-foreground">
                  تاریخ صدور:
                </span>
                <span className="font-black text-foreground">
                  {faDate(cert.issuedAt)}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {/* — دوره (اختیاری، قابل تغییر) — */}
              <div className="space-y-2">
                <Label htmlFor="edit-cert-course">دوره (اختیاری)</Label>
                {courses === null ? (
                  <div className="flex h-11 items-center justify-center rounded-xl border border-border bg-foreground/[0.02]">
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <Select
                    value={courseId || "none"}
                    onValueChange={(v) => setCourseId(v === "none" ? "" : v)}
                  >
                    <SelectTrigger
                      id="edit-cert-course"
                      className="h-11 w-full rounded-xl"
                    >
                      <SelectValue placeholder="بدون دوره" />
                    </SelectTrigger>
                    <SelectContent dir="rtl" className="max-h-64">
                      <SelectItem value="none" className="py-2">
                        بدون دوره (گواهینامه‌ی مستقل)
                      </SelectItem>
                      {courses.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="py-2">
                          <span className="max-w-72 truncate">{c.title}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <p className="text-[0.65rem] leading-5 text-muted-foreground">
                  دوره‌ی مرتبط با گواهینامه — با انتخاب «بدون دوره»، گواهینامه
                  مستقل می‌شود؛ تخصیص دوره‌ی جدید فقط برای دوره‌هایی که کاربر در
                  آن‌ها ثبت‌نام کرده مجاز است.
                </p>
              </div>

              {/* — شماره گواهینامه (قابل ویرایش دستی) — */}
              <div className="space-y-2">
                <Label htmlFor="edit-cert-code">شماره گواهینامه</Label>
                <Input
                  id="edit-cert-code"
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="h-11 rounded-xl text-center font-bold tracking-wider"
                  maxLength={40}
                  autoComplete="off"
                />
              </div>

              {/* — فایل — */}
              <CertificateFileField
                value={fileUrl}
                onChange={setFileUrl}
                required={!!originalFile}
                label="فایل گواهینامه (PDF یا تصویر)"
              />

              {/* — معدل و توضیح — */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-cert-grade">معدل (از ۱۰۰)</Label>
                  <Input
                    id="edit-cert-grade"
                    type="number"
                    inputMode="decimal"
                    dir="ltr"
                    min={0}
                    max={100}
                    step={0.25}
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    placeholder="—"
                    className="h-11 rounded-xl text-center tabular-nums"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cert-note">توضیح</Label>
                  <Input
                    id="edit-cert-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="مثلاً: با احترام ویژه"
                    className="h-11 rounded-xl"
                    maxLength={300}
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={onClose}
                className="rounded-xl font-bold"
              >
                انصراف
              </Button>
              <Button
                type="button"
                disabled={submitting || (!!originalFile && !fileUrl)}
                onClick={() => void submit()}
                className="rounded-xl px-6 font-bold"
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                ذخیره تغییرات
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
