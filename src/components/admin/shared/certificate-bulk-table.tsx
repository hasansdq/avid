"use client";

import { useCallback, useRef, useState } from "react";
import { FileText, Loader2, Plus, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toastApiError } from "@/components/admin/api";
import { uploadWithProgress } from "@/lib/upload-client";
import { isValidNationalId, normalizeNationalId, toEnDigits } from "@/lib/national-id";
import { cn } from "@/lib/utils";

/** یک ردیف گواهینامه‌ی در انتظار صدور — تنها کد ملی اجباری است */
interface BulkRow {
  key: string;
  /** نام کاربر (اختیاری) — نمایش/استعلام */
  holderName: string;
  /** دوره‌ی مرتبط (اختیاری) */
  courseId: string;
  /** شماره‌ی دستی — خالی = ساخت خودکار */
  code: string;
  /** کد ملی — تنها فیلد اجباری */
  nationalId: string;
  /** فایل گواهینامه (اختیاری) — آدرس /uploads/certificates/... یا لینک */
  fileUrl: string;
  fileName: string;
  /** خطای اعتبارسنجی این ردیف (پاسخ سرور یا بررسی محلی) */
  error: string | null;
}

function emptyRow(): BulkRow {
  return {
    key: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
    holderName: "",
    courseId: "",
    code: "",
    nationalId: "",
    fileUrl: "",
    fileName: "",
    error: null,
  };
}

/**
 * جدول صدور دسته‌جمعی گواهینامه — فرم جدید صدور:
 *  · جدول قابل گسترش با ستون‌های: نام کاربر · عنوان دوره · شماره گواهینامه ·
 *    کد ملی (اجباری) · فایل گواهینامه (اختیاری)
 *  · دکمه‌ی «+» ردیف تازه اضافه می‌کند؛ «صدور» همه‌ی ردیف‌ها را یک‌جا می‌فرستد
 *  · اگر کاربری با کد ملی واردشده در سایت ثبت‌نام کرده باشد، گواهینامه خودکار
 *    به پنل او وصل می‌شود و در استعلام /certificate هم پیدا می‌شود
 */
export function CertificateBulkTable({
  courses,
  onIssued,
}: {
  /** فهرست دوره‌های سایت برای ستون «عنوان دوره» */
  courses: { id: string; title: string }[];
  onIssued: () => Promise<void> | void;
}) {
  const [rows, setRows] = useState<BulkRow[]>(() => [emptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  /** کلید ردیفِ در حال آپلود فایل — نشانگر چرخنده‌ی همان سلول */
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const fileInputRefs = useRef(new Map<string, HTMLInputElement>());

  const updateRow = useCallback((key: string, patch: Partial<BulkRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch, error: null } : r))
    );
  }, []);

  /** آپلود فایل گواهینامه‌ی یک ردیف — kind=certificate */
  async function uploadFile(row: BulkRow, file: File | undefined) {
    if (!file || uploadingKey) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("حجم فایل گواهینامه حداکثر ۱۰ مگابایت می‌تواند باشد.");
      return;
    }
    setUploadingKey(row.key);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", "certificate");
      body.append("section", "certificates");
      const data = await uploadWithProgress<{ url?: string }>("/api/admin/upload", body, {});
      if (!data?.url) throw new Error("خطا در بارگذاری فایل.");
      updateRow(row.key, { fileUrl: data.url, fileName: file.name });
      toast.success("فایل گواهینامه بارگذاری شد");
    } catch (error) {
      toastApiError(error);
    } finally {
      setUploadingKey(null);
    }
  }

  async function submitAll() {
    if (submitting || uploadingKey) return;
    // — بررسی محلی: هر ردیف باید کد ملی معتبر داشته باشد —
    const normalized = filledRows.map((r) => ({
      ...r,
      nationalId: normalizeNationalId(r.nationalId),
    }));
    let hasError = false;
    const marked = normalized.map((r) => {
      const error = isValidNationalId(r.nationalId)
        ? null
        : "کد ملی ۱۰ رقمی معتبر وارد کنید.";
      if (error) hasError = true;
      return { ...r, error };
    });
    setRows((prev) => prev.map((r) => marked.find((m) => m.key === r.key) ?? r));
    if (hasError) {
      toast.error("کد ملی ردیف‌های علامت‌خورده را اصلاح کنید.");
      return;
    }

    setSubmitting(true);
    try {
      type Result = {
        issued: { code: string; nationalId: string; holderName: string }[];
        failed: { index: number; error: string }[];
      };
      const response = await fetch("/api/admin/certificates/bulk", {
        headers: { "content-type": "application/json" },
        method: "POST",
        body: JSON.stringify({
          rows: normalized.map((r) => ({
            holderName: r.holderName.trim(),
            nationalId: r.nationalId,
            courseId: r.courseId || undefined,
            code: r.code.trim() || undefined,
            fileUrl: r.fileUrl.trim() || undefined,
          })),
        }),
      });

      const res = (await response.json()) as Result & { error?: string };
      if ((!response.ok && response.status !== 422) || !Array.isArray(res.failed) || !Array.isArray(res.issued)) {
        throw new Error(res.error || "خطا در صدور گواهینامه.");
      }

      // خطاهای سرور روی همان ردیف‌ها نمایش داده می‌شود
      if (res.failed.length > 0) {
        setRows((prev) =>
          prev.map((r) => {
            const fail = res.failed.find((f) => normalized[f.index]?.key === r.key);
            return fail ? { ...r, error: fail.error } : r;
          })
        );
        toast.warning(
          `${res.failed.length} ردیف صدور نشد — جزئیات روی همان ردیف‌ها نمایش داده شد.`
        );
      }
      if (res.issued.length > 0) {
        toast.success(
          `${res.issued.length} گواهینامه صادر شد — شماره‌ها: ${res.issued
            .map((c) => c.code)
            .join("، ")}`
        );
        // ردیف‌های موفق حذف و یک ردیف خالی تازه گذاشته می‌شود
        const failedKeys = new Set(
          res.failed.map((f) => normalized[f.index]?.key).filter(Boolean)
        );
        setRows((prev) => {
          const remain = prev.filter((r) => failedKeys.has(r.key));
          return remain.length > 0 ? remain : [emptyRow()];
        });
        await onIssued();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در صدور گواهینامه.");
    } finally {
      setSubmitting(false);
    }
  }

  const filledRows = rows.filter((r) =>
    Object.values({ n: r.nationalId, h: r.holderName, c: r.code, f: r.fileUrl, course: r.courseId }).some(
      (v) => String(v).trim() !== ""
    )
  );

  return (
    <section className="glass overflow-hidden rounded-2xl">
      {/* ————— سربرگ جدول ————— */}
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/20">
          <ShieldCheck className="size-5 text-amber-950" strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-black text-foreground">صدور دسته‌جمعی گواهینامه</h2>
          <p className="text-[0.7rem] leading-5 text-muted-foreground">
            ردیف‌ها را با دکمه‌ی «+» اضافه کنید — تنها <strong>کد ملی</strong> اجباری
            است؛ بقیه‌ی فیلدها اختیاری‌اند.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={submitting || !!uploadingKey || rows.length >= 200}
          onClick={() => setRows((prev) => [...prev, emptyRow()])}
          className="rounded-xl text-xs font-bold"
        >
          <Plus className="size-4" />
          ردیف جدید
        </Button>
        <Button
          type="button"
          onClick={submitAll}
          disabled={submitting || !!uploadingKey || filledRows.length === 0}
          className="rounded-xl bg-gradient-to-l from-amber-400 to-orange-500 px-4 font-black text-amber-950 shadow-lg shadow-amber-500/25 transition-all hover:brightness-110 disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ShieldCheck className="size-4" />
          )}
          {submitting ? "در حال صدور..." : `صدور ${filledRows.length} گواهینامه`}
        </Button>
      </header>

      {/* ————— جدول قابل گسترش ————— */}
      <fieldset disabled={submitting || !!uploadingKey} className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              {[
                "نام کاربر",
                "عنوان دوره",
                "شماره گواهینامه",
                "کد ملی *",
                "فایل گواهینامه",
                "",
              ].map((label, i) => (
                <th
                  key={i}
                  className="border-b border-border bg-foreground/[0.02] px-3 py-2.5 text-center text-[0.7rem] font-black text-muted-foreground dark:bg-white/[0.02]"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.key} className="group">
                {/* نام کاربر */}
                <td className={cn("border-b border-border/60 p-2", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <Input
                    value={row.holderName}
                    onChange={(e) => updateRow(row.key, { holderName: e.target.value })}
                    placeholder="نام و نام خانوادگی (اختیاری)"
                    maxLength={80}
                    className="h-9 rounded-lg text-xs"
                    aria-label={`نام کاربر ردیف ${index + 1}`}
                  />
                </td>
                {/* عنوان دوره */}
                <td className={cn("border-b border-border/60 p-2", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <select
                    value={row.courseId}
                    onChange={(e) => updateRow(row.key, { courseId: e.target.value })}
                    className="h-9 w-full min-w-40 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    aria-label={`عنوان دوره ردیف ${index + 1}`}
                  >
                    <option value="">بدون دوره</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </td>
                {/* شماره گواهینامه */}
                <td className={cn("border-b border-border/60 p-2", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <Input
                    dir="ltr"
                    value={row.code}
                    onChange={(e) =>
                      updateRow(row.key, { code: toEnDigits(e.target.value) })
                    }
                    placeholder="خودکار (AVD-…)"
                    maxLength={40}
                    className="h-9 rounded-lg text-center font-mono text-xs"
                    aria-label={`شماره گواهینامه ردیف ${index + 1}`}
                  />
                </td>
                {/* کد ملی — اجباری */}
                <td className={cn("border-b border-border/60 p-2", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={row.nationalId}
                    onChange={(e) =>
                      updateRow(row.key, {
                        nationalId: toEnDigits(e.target.value).replace(/[^\d]/g, ""),
                      })
                    }
                    placeholder="کد ملی ۱۰ رقمی"
                    maxLength={10}
                    aria-invalid={Boolean(row.error)}
                    className={cn(
                      "h-9 rounded-lg text-center font-mono text-xs",
                      row.error &&
                        "border-destructive ring-destructive/20 focus-visible:ring-destructive/30"
                    )}
                    aria-label={`کد ملی ردیف ${index + 1}`}
                  />
                  {row.error ? (
                    <p className="mt-1 text-[0.6rem] font-bold text-destructive">
                      {row.error}
                    </p>
                  ) : null}
                </td>
                {/* فایل گواهینامه */}
                <td className={cn("border-b border-border/60 p-2", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <div className="flex items-center justify-center gap-1.5">
                    {uploadingKey === row.key ? (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    ) : row.fileUrl ? (
                      <>
                        <span
                          className="inline-flex max-w-36 items-center gap-1 truncate rounded-full border border-border bg-foreground/[0.03] px-2 py-1 text-[0.65rem] font-bold text-foreground dark:bg-white/[0.04]"
                          title={row.fileUrl}
                        >
                          <FileText className="size-3 shrink-0 text-primary" />
                          <span className="truncate">{row.fileName || "فایل"}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.key, { fileUrl: "", fileName: "" })
                          }
                          className="text-muted-foreground hover:text-destructive"
                          aria-label="حذف فایل این ردیف"
                        >
                          <X className="size-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRefs.current.get(row.key)?.click()}
                        className="flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-border px-3 text-[0.7rem] font-bold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                      >
                        <Upload className="size-3.5" />
                        آپلود فایل
                      </button>
                    )}
                    <input
                      ref={(el) => {
                        if (el) fileInputRefs.current.set(row.key, el);
                        else fileInputRefs.current.delete(row.key);
                      }}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                      className="hidden"
                      tabIndex={-1}
                      aria-hidden
                      onChange={(e) => {
                        void uploadFile(row, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                </td>
                {/* حذف ردیف */}
                <td className={cn("border-b border-border/60 p-2 text-center", index % 2 ? "bg-foreground/[0.015] dark:bg-white/[0.015]" : "")}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() =>
                      setRows((prev) =>
                        prev.length === 1 ? [emptyRow()] : prev.filter((r) => r.key !== row.key)
                      )
                    }
                    aria-label={`حذف ردیف ${index + 1}`}
                    title="حذف این ردیف"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>

      {/* ————— ردیف افزودن (پایین جدول) ————— */}
      <div className="border-t border-border p-3">
        <button
          type="button"
          disabled={submitting || !!uploadingKey || rows.length >= 200}
          onClick={() => setRows((prev) => [...prev, emptyRow()])}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.03] hover:text-foreground"
        >
          <Plus className="size-4" />
          افزودن ردیف گواهینامه
        </button>
      </div>
    </section>
  );
}
