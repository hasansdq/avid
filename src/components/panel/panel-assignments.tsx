"use client";

import * as React from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  Eye,
  Loader2,
  Minus,
  Paperclip,
  Plus,
  RotateCw,
  Send,
  School,
  XCircle,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MathText } from "@/components/math/math-text";
import { MathTextInput } from "@/components/math/math-input";
import { RichContent } from "@/components/rich/rich-content";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";

/**
 * بخش «تکالیف» پنل کاربر — تکالیف کلاس‌هایی که کاربر عضو آن است، با ارسال
 * فایل (تصویر/PDF/ویدئو) و مشاهده‌ی وضعیت (مشاهده نشده / تایید شد / رد شد).
 *
 * داده‌ها از GET /api/panel/assignments می‌آیند و ارسال با POST multipart
 * به /api/panel/assignments/[id]/submit انجام می‌شود؛ ارسال دوباره فایل
 * قبلی را جایگزین می‌کند و وضعیت به «مشاهده نشده» برمی‌گردد.
 */

/* ————— داده‌ها (پاسخ API پنل) ————— */

interface AssignmentFile {
  url: string;
  name: string;
}

interface MySubmission {
  id: string;
  note: string;
  fileUrl: string;
  fileName: string;
  files: AssignmentFile[];
  status: "unseen" | "approved" | "rejected";
  reviewedAt: string | null;
  createdAt: string;
}

interface AssignmentItem {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  fileUrl: string;
  fileName: string;
  files: AssignmentFile[];
  createdAt: string;
  /** عنوان گروه زمانی هدف — فقط برای تکلیف‌های گروهیِ دوره */
  groupTitle?: string | null;
  mySubmission: MySubmission | null;
}

/** فایل مرحله‌ایِ فرم ارسال — file دارد یعنی آپلود جدید، وگرنه فایل قبلیِ نگه‌داشته */
interface StagedFile {
  url: string;
  name: string;
  file?: File;
}

interface AssignmentClass {
  id: string;
  title: string;
  description: string;
  joinedAt: string;
  assignments: AssignmentItem[];
}

/** برچسب و رنگ نشان وضعیت ارسال — هماهنگ با پنل مدیر */
const STATUS_META: Record<
  MySubmission["status"],
  { label: string; badge: string }
> = {
  unseen: {
    label: "مشاهده نشده",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
  },
  approved: {
    label: "تایید شد",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  rejected: {
    label: "رد شد",
    badge:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300",
  },
};

const CARD =
  "rounded-[20px] border border-border bg-card p-4 sm:p-6";

export function PanelAssignmentsSection() {
  const [classes, setClasses] = React.useState<AssignmentClass[] | null>(null);
  const [courses, setCourses] = React.useState<AssignmentClass[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // فرم ارسال هر تکلیف — باز بودن فرم و فایل‌های مرحله‌ای (چندتایی) و یادداشت
  const [openFormId, setOpenFormId] = React.useState<string | null>(null);
  const [staged, setStaged] = React.useState<Record<string, StagedFile[]>>({});
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState<string | null>(null);
  /** درصد پیشرفت ارسال (۰ تا ۱۰۰) — فقط حین ارسال، وگرنه null */
  const [submitPct, setSubmitPct] = React.useState<number | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/panel/assignments", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        classes?: AssignmentClass[];
        courses?: AssignmentClass[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "خطا در دریافت تکالیف.");
      setClasses(json.classes ?? []);
      setCourses(json.courses ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در دریافت تکالیف.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** افزودن فایل‌های انتخابی (چندتایی — انتخاب از گالری موبایل) به فرم */
  function addStagedFiles(assignmentId: string, fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    // FileList «زنده» است و با خالی‌کردن input خالی می‌شود — همین‌جا ثابتش می‌کنیم
    const picked = Array.from(fileList);
    setStaged((prev) => {
      const next = [...(prev[assignmentId] ?? [])];
      for (const f of picked) {
        if (next.length >= 10) {
          toast.error("حداکثر ۱۰ فایل برای هر ارسال مجاز است.");
          break;
        }
        next.push({ url: "", name: f.name, file: f });
      }
      return { ...prev, [assignmentId]: next };
    });
  }

  /** ارسال تکلیف — multipart با فایل‌های چندتایی و یادداشت اختیاری */
  async function handleSubmit(assignment: AssignmentItem) {
    if (submitting) return;
    const list = staged[assignment.id] ?? [];
    if (list.length === 0) {
      toast.error("حداقل یک فایل برای تکلیف انتخاب کنید (تصویر، PDF یا ویدئو).");
      return;
    }

    setSubmitting(assignment.id);
    setSubmitPct(0);
    try {
      const data = new FormData();
      // فایل‌های قبلیِ نگه‌داشته (بدون آپلود) به‌صورت JSON — آپلودهای جدید جدا
      data.set(
        "keepFiles",
        JSON.stringify(
          list
            .filter((f) => !f.file)
            .map((f) => ({ url: f.url, name: f.name }))
        )
      );
      for (const f of list) {
        if (f.file) data.append("file", f.file);
      }
      const note = (notes[assignment.id] ?? "").trim();
      if (note) data.set("note", note);

      // یک درخواست واحد multipart — درصد پیشرفت روی کل بدنه (همه‌ی فایل‌ها)
      // به‌صورت خودکار گزارش می‌شود؛ خطای سرور در Exception می‌آید
      await uploadWithProgress(
        `/api/panel/assignments/${assignment.id}/submit`,
        data,
        { onProgress: (p) => setSubmitPct(p.percent) }
      );

      toast.success("تکلیف شما ارسال شد", {
        description: "وضعیت بررسی توسط مدیر در همین بخش نمایش داده می‌شود.",
      });
      setOpenFormId(null);
      setStaged((prev) => ({ ...prev, [assignment.id]: [] }));
      setNotes((prev) => ({ ...prev, [assignment.id]: "" }));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ارسال تکلیف.");
    } finally {
      setSubmitting(null);
      setSubmitPct(null);
    }
  }

  if (loading) {
    return (
      <div className={cn(CARD, "flex items-center justify-center gap-2 py-12")}>
        <Loader2 className="size-5 animate-spin text-teal-600 dark:text-teal-300" />
        <span className="text-sm font-bold text-muted-foreground">
          در حال دریافت تکالیف...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn(CARD, "py-10 text-center")}>
        <ClipboardList className="mx-auto size-8 text-muted-foreground/60" />
        <p className="mt-2 text-sm font-bold text-foreground">{error}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          className="mt-3 rounded-xl"
        >
          <RotateCw className="size-4" />
          تلاش دوباره
        </Button>
      </div>
    );
  }

  const total =
    (classes ?? []).reduce((s, c) => s + c.assignments.length, 0) +
    (courses ?? []).reduce((s, c) => s + c.assignments.length, 0);

  if (total === 0) {
    return (
      <div className={cn(CARD, "py-12 text-center")}>
        <ClipboardList className="mx-auto size-9 text-muted-foreground/50" />
        <p className="mt-3 text-sm font-black text-foreground">
          تکلیفی برای شما ثبت نشده است
        </p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-6 text-muted-foreground">
          تکالیف کلاس‌ها و دوره‌هایی که در آن‌ها ثبت‌نام کرده‌اید اینجا نمایش
          داده می‌شود.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {(classes ?? []).map((cls) =>
        cls.assignments.length === 0 ? null : (
          <section key={`class-${cls.id}`} className={cn(CARD, "space-y-4")}>
            {/* سربرگ کلاس */}
            <div className="flex items-center justify-between gap-3 border-b border-foreground/[0.07] pb-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-teal-600 shadow-md shadow-cyan-500/20"
                  aria-hidden
                >
                  <School className="size-5 text-cyan-950" strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-foreground">
                    {cls.title}
                  </p>
                  <p className="text-[0.65rem] font-semibold text-muted-foreground">
                    {faDigits(cls.assignments.length)} تکلیف
                  </p>
                </div>
              </div>
            </div>

            {/* تکالیف کلاس */}
            <div className="flex flex-col gap-3">
              {cls.assignments.map((a) => {
                const sub = a.mySubmission;
                const isOpenForm = openFormId === a.id;
                return (
                  <article
                    key={a.id}
                    className="rounded-2xl border border-foreground/[0.08] bg-foreground/[0.02] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]"
                  >
                    {/* عنوان — با کلیک، فرم ارسال باز/بسته می‌شود — + وضعیت */}
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (openFormId !== a.id) {
                            setNotes((prev) => ({ ...prev, [a.id]: sub?.note ?? "" }));
                            // فایل‌های ارسال قبلی به‌عنوان فهرست قابل ویرایش (حذف/نگه‌داشتن)
                            setStaged((prev) => ({
                              ...prev,
                              [a.id]: (sub?.files ?? []).map((f) => ({
                                url: f.url,
                                name: f.name,
                              })),
                            }));
                          }
                          setOpenFormId((prev) => (prev === a.id ? null : a.id));
                        }}
                        aria-expanded={isOpenForm}
                        className="group/title min-w-0 flex-1 text-start"
                        title="کلیک: نمایش فرم ارسال تکلیف"
                      >
                        <span className="flex items-center gap-1.5 text-sm font-black text-foreground transition-colors group-hover/title:text-cyan-700 dark:group-hover/title:text-cyan-300">
                          <span className="min-w-0"><MathText as="span" value={a.title} /></span>
                          <ChevronDown
                            className={cn(
                              "size-4 shrink-0 text-muted-foreground transition-transform",
                              isOpenForm && "rotate-180"
                            )}
                          />
                        </span>
                        {a.description ? (
                          <RichContent value={a.description} className="mt-1 block text-xs font-bold leading-6 text-foreground/90" />
                        ) : null}
                      </button>
                      {sub ? (
                        <span
                          className={cn(
                            "inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.65rem] font-black",
                            STATUS_META[sub.status].badge
                          )}
                        >
                          {sub.status === "approved" ? (
                            <CheckCircle2 className="size-3" />
                          ) : sub.status === "rejected" ? (
                            <XCircle className="size-3" />
                          ) : (
                            <Eye className="size-3" />
                          )}
                          {STATUS_META[sub.status].label}
                        </span>
                      ) : (
                        <span className="inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-foreground/15 bg-foreground/[0.05] px-2.5 py-0.5 text-[0.65rem] font-black text-muted-foreground dark:border-white/15 dark:bg-white/[0.05]">
                          ارسال نشده
                        </span>
                      )}
                    </div>

                    {/* پیوست‌های تکلیف — دانلود تک‌تک فایل‌ها */}
                    {(a.files ?? []).length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {a.files.map((f) => (
                          <a
                            key={f.url}
                            href={f.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full select-none items-center gap-1.5 truncate rounded-xl border border-cyan-600/30 bg-cyan-500/[0.06] px-3 py-1.5 text-[0.7rem] font-black text-cyan-800 transition-colors hover:bg-cyan-500/15 dark:border-cyan-400/30 dark:bg-cyan-400/[0.08] dark:text-cyan-200 dark:hover:bg-cyan-400/15"
                            title={f.name}
                          >
                            <Download className="size-3.5 shrink-0" />
                            <span className="truncate">{f.name}</span>
                          </a>
                        ))}
                      </div>
                    ) : null}

                    {/* فرم ارسال — با کلیک روی عنوان باز/بسته می‌شود */}
                    {isOpenForm ? (
                      <div className="mt-3 space-y-3 rounded-xl border border-cyan-600/25 bg-cyan-500/[0.04] p-3.5 dark:border-cyan-400/25 dark:bg-cyan-400/[0.05]">
                        {/* فهرست فایل‌های ارسال — فایل‌های قبلی با − قابل حذف‌اند */}
                        {(staged[a.id] ?? []).length > 0 ? (
                          <ul className="space-y-1.5">
                            {(staged[a.id] ?? []).map((f, i) => (
                              <li
                                key={`${f.name}-${i}`}
                                className="flex items-center gap-2 rounded-xl border border-foreground/10 bg-background px-3 py-2 dark:border-white/10"
                              >
                                {f.file ? (
                                  <Paperclip className="size-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
                                ) : (
                                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                                )}
                                <span
                                  className="min-w-0 flex-1 truncate text-xs font-bold text-foreground"
                                  title={f.name}
                                >
                                  {f.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStaged((prev) => ({
                                      ...prev,
                                      [a.id]: (prev[a.id] ?? []).filter(
                                        (_, j) => j !== i
                                      ),
                                    }))
                                  }
                                  aria-label={`حذف ${f.name}`}
                                  title="حذف فایل"
                                  className="flex size-6 shrink-0 items-center justify-center rounded-full border border-foreground/10 text-destructive transition-colors hover:bg-destructive/10 dark:border-white/10"
                                >
                                  <Minus className="size-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {/* + افزودن فایل — چندتایی، باکس بزرگ با آیکون */}
                        <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-cyan-600/30 bg-background px-4 py-6 text-center transition-colors hover:border-cyan-500/60 dark:border-cyan-400/30">
                          <Plus
                            className="size-8 text-cyan-600 dark:text-cyan-300"
                            aria-hidden
                          />
                          <span className="text-xs font-black text-foreground">
                            افزودن فایل (تصویر، PDF یا ویدئو)
                          </span>
                          <span className="text-[0.62rem] font-semibold text-muted-foreground">
                            می‌توانید چند فایل را با هم انتخاب کنید — تصویر/PDF تا ۲۰MB، ویدئو تا ۲۵۶MB، حداکثر ۱۰ فایل
                          </span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.pdf,.mp4,.webm,.ogv,.ogg,.mov,.m4v,.mkv"
                            onChange={(e) => {
                              addStagedFiles(a.id, e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {/* توضیحات دانش‌آموز */}
                        <MathTextInput
                          value={notes[a.id] ?? ""}
                          onChange={(v) =>
                            setNotes((prev) => ({
                              ...prev,
                              [a.id]: v,
                            }))
                          }
                          placeholder="توضیحات..."
                          className="h-10 rounded-xl text-xs"
                          maxLength={1000}
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            onClick={() => void handleSubmit(a)}
                            disabled={submitting === a.id}
                            className="h-9 rounded-xl bg-panel-btn px-5 text-xs font-black text-panel-btn-fg hover:opacity-90"
                          >
                            {submitting === a.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Send className="size-4" />
                            )}
                            {sub ? "ارسال مجدد تکلیف" : "ارسال تکلیف"}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setOpenFormId(null)}
                            disabled={submitting === a.id}
                            className="h-9 rounded-xl px-4 text-xs font-bold"
                          >
                            <X className="size-4" />
                            انصراف
                          </Button>
                        </div>
                        {/* نوار پیشرفت ارسال — درصد کل بدنه‌ی multipart (همه‌ی فایل‌ها با هم) */}
                        {submitting === a.id && submitPct !== null ? (
                          <UploadProgressBar
                            percent={submitPct}
                            label="در حال ارسال تکلیف…"
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        )
      )}

      {/* ————— تکالیف دوره‌ها — هر دوره‌ای که تکلیف دارد، یک بخش ————— */}
      {(courses ?? []).map((crs) =>
        crs.assignments.length === 0 ? null : (
          <section key={`course-${crs.id}`} className={cn(CARD, "space-y-4")}>
            {/* سربرگ دوره */}
            <div className="flex items-center justify-between gap-3 border-b border-foreground/[0.07] pb-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-md shadow-teal-500/20"
                  aria-hidden
                >
                  <BookOpen className="size-5 text-teal-950" strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-foreground">
                    {crs.title}
                  </p>
                  <p className="text-[0.65rem] font-semibold text-muted-foreground">
                    دوره — {faDigits(crs.assignments.length)} تکلیف
                  </p>
                </div>
              </div>
            </div>

            {/* تکالیف دوره */}
            <div className="flex flex-col gap-3">
              {crs.assignments.map((a) => {
                const sub = a.mySubmission;
                const isOpenForm = openFormId === a.id;
                return (
                  <article
                    key={a.id}
                    className="rounded-2xl border border-foreground/[0.08] bg-foreground/[0.02] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]"
                  >
                    {/* عنوان — با کلیک، فرم ارسال باز/بسته می‌شود — + وضعیت */}
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (openFormId !== a.id) {
                            setNotes((prev) => ({ ...prev, [a.id]: sub?.note ?? "" }));
                            setStaged((prev) => ({
                              ...prev,
                              [a.id]: (sub?.files ?? []).map((f) => ({
                                url: f.url,
                                name: f.name,
                              })),
                            }));
                          }
                          setOpenFormId((prev) => (prev === a.id ? null : a.id));
                        }}
                        aria-expanded={isOpenForm}
                        className="group/title min-w-0 flex-1 text-start"
                        title="کلیک: نمایش فرم ارسال تکلیف"
                      >
                        <span className="flex items-center gap-1.5 text-sm font-black text-foreground transition-colors group-hover/title:text-cyan-700 dark:group-hover/title:text-cyan-300">
                          <span className="min-w-0"><MathText as="span" value={a.title} /></span>
                          <ChevronDown
                            className={cn(
                              "size-4 shrink-0 text-muted-foreground transition-transform",
                              isOpenForm && "rotate-180"
                            )}
                          />
                        </span>
                        {a.groupTitle ? (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[0.6rem] font-black text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                            مخصوص گروه: {a.groupTitle}
                          </span>
                        ) : null}
                        {a.description ? (
                          <RichContent value={a.description} className="mt-1 block text-xs font-bold leading-6 text-foreground/90" />
                        ) : null}
                      </button>
                      {sub ? (
                        <span
                          className={cn(
                            "inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.65rem] font-black",
                            STATUS_META[sub.status].badge
                          )}
                        >
                          {sub.status === "approved" ? (
                            <CheckCircle2 className="size-3" />
                          ) : sub.status === "rejected" ? (
                            <XCircle className="size-3" />
                          ) : (
                            <Eye className="size-3" />
                          )}
                          {STATUS_META[sub.status].label}
                        </span>
                      ) : (
                        <span className="inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-foreground/15 bg-foreground/[0.05] px-2.5 py-0.5 text-[0.65rem] font-black text-muted-foreground dark:border-white/15 dark:bg-white/[0.05]">
                          ارسال نشده
                        </span>
                      )}
                    </div>

                    {/* پیوست‌های تکلیف — دانلود تک‌تک فایل‌ها */}
                    {(a.files ?? []).length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {a.files.map((f) => (
                          <a
                            key={f.url}
                            href={f.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full select-none items-center gap-1.5 truncate rounded-xl border border-cyan-600/30 bg-cyan-500/[0.06] px-3 py-1.5 text-[0.7rem] font-black text-cyan-800 transition-colors hover:bg-cyan-500/15 dark:border-cyan-400/30 dark:bg-cyan-400/[0.08] dark:text-cyan-200 dark:hover:bg-cyan-400/15"
                            title={f.name}
                          >
                            <Download className="size-3.5 shrink-0" />
                            <span className="truncate">{f.name}</span>
                          </a>
                        ))}
                      </div>
                    ) : null}

                    {/* فرم ارسال — با کلیک روی عنوان باز/بسته می‌شود */}
                    {isOpenForm ? (
                      <div className="mt-3 space-y-3 rounded-xl border border-cyan-600/25 bg-cyan-500/[0.04] p-3.5 dark:border-cyan-400/25 dark:bg-cyan-400/[0.05]">
                        {(staged[a.id] ?? []).length > 0 ? (
                          <ul className="space-y-1.5">
                            {(staged[a.id] ?? []).map((f, i) => (
                              <li
                                key={`${f.name}-${i}`}
                                className="flex items-center gap-2 rounded-xl border border-foreground/10 bg-background px-3 py-2 dark:border-white/10"
                              >
                                {f.file ? (
                                  <Paperclip className="size-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
                                ) : (
                                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                                )}
                                <span
                                  className="min-w-0 flex-1 truncate text-xs font-bold text-foreground"
                                  title={f.name}
                                >
                                  {f.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStaged((prev) => ({
                                      ...prev,
                                      [a.id]: (prev[a.id] ?? []).filter(
                                        (_, j) => j !== i
                                      ),
                                    }))
                                  }
                                  aria-label={`حذف ${f.name}`}
                                  title="حذف فایل"
                                  className="flex size-6 shrink-0 items-center justify-center rounded-full border border-foreground/10 text-destructive transition-colors hover:bg-destructive/10 dark:border-white/10"
                                >
                                  <Minus className="size-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-cyan-600/30 bg-background px-4 py-6 text-center transition-colors hover:border-cyan-500/60 dark:border-cyan-400/30">
                          <Plus
                            className="size-8 text-cyan-600 dark:text-cyan-300"
                            aria-hidden
                          />
                          <span className="text-xs font-black text-foreground">
                            افزودن فایل (تصویر، PDF یا ویدئو)
                          </span>
                          <span className="text-[0.62rem] font-semibold text-muted-foreground">
                            می‌توانید چند فایل را با هم انتخاب کنید — تصویر/PDF تا ۲۰MB، ویدئو تا ۲۵۶MB، حداکثر ۱۰ فایل
                          </span>
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.pdf,.mp4,.webm,.ogv,.ogg,.mov,.m4v,.mkv"
                            onChange={(e) => {
                              addStagedFiles(a.id, e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <MathTextInput
                          value={notes[a.id] ?? ""}
                          onChange={(v) =>
                            setNotes((prev) => ({
                              ...prev,
                              [a.id]: v,
                            }))
                          }
                          placeholder="توضیحات..."
                          className="h-10 rounded-xl text-xs"
                          maxLength={1000}
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            onClick={() => void handleSubmit(a)}
                            disabled={submitting === a.id}
                            className="h-9 rounded-xl bg-panel-btn px-5 text-xs font-black text-panel-btn-fg hover:opacity-90"
                          >
                            {submitting === a.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Send className="size-4" />
                            )}
                            {sub ? "ارسال مجدد تکلیف" : "ارسال تکلیف"}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setOpenFormId(null)}
                            disabled={submitting === a.id}
                            className="h-9 rounded-xl px-4 text-xs font-bold"
                          >
                            <X className="size-4" />
                            انصراف
                          </Button>
                        </div>
                        {submitting === a.id && submitPct !== null ? (
                          <UploadProgressBar
                            percent={submitPct}
                            label="در حال ارسال تکلیف…"
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        )
      )}
    </div>
  );
}
