"use client";

import * as React from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  Eye,
  GraduationCap,
  Link2,
  Loader2,
  Minus,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { JalaliDateField } from "@/components/admin/shared/jalali-date-field";
import { RichTextField } from "@/components/rich/rich-text-field";
import { MathTextInput } from "@/components/math/math-input";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import { apiFetch } from "@/components/admin/api";
import { cn } from "@/lib/utils";
import { faDate, faDigits } from "@/lib/fa";

/**
 * دیالوگ «تکالیف دوره» — از منوی عملیات (⋯) هر دوره در ماژول دوره‌ها باز می‌شود.
 *
 * امکانات:
 *  • ایجاد تکلیف: عنوان، توضیحات (متن غنی)، مهلت تحویل (تقویم جلالی)، پیوست‌های
 *    چندتایی و **انتخاب گروه‌های زمانی هدف** — بدون انتخاب گروه = تکلیف برای
 *    همه‌ی فراگیران دوره؛ با انتخاب چند گروه، برای هر گروه یک تکلیف مستقل
 *    با محتوای یکسان ساخته می‌شود.
 *  • فهرست تکالیف دوره با گروه هدف و شمارنده‌ی ارسال‌ها + حذف.
 *  • «تکالیف ارسالی»: ارسال‌های فراگیران با تغییر وضعیت (مشاهده نشده /
 *    تایید شد / رد شد) و دانلود فایل‌ها.
 */

interface AssignmentFile {
  url: string;
  name: string;
}

interface AssignmentRow {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  files: AssignmentFile[];
  createdAt: string;
  group: { id: string; title: string } | null;
  _count: { submissions: number };
}

interface SubmissionRow {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  groupTitle: string | null;
  user: { id: string; firstName: string; lastName: string; phone: string };
  note: string;
  files: AssignmentFile[];
  status: "unseen" | "approved" | "rejected";
  reviewedAt: string | null;
  createdAt: string;
}

/** فایل مرحله‌ایِ فرم — file دارد یعنی آپلود جدید */
interface StagedFile {
  url: string;
  name: string;
  file?: File;
}

const STATUS_META: Record<
  SubmissionRow["status"],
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

export function CourseAssignmentsDialog({
  course,
  onOpenChange,
}: {
  course: {
    id: string;
    title: string;
    groups: { id: string; title: string }[];
  } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [submissions, setSubmissions] = React.useState<SubmissionRow[]>([]);
  const [loading, setLoading] = React.useState(false);

  // فرم ایجاد تکلیف
  const [formOpen, setFormOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [files, setFiles] = React.useState<StagedFile[]>([]);
  const [link, setLink] = React.useState("");
  const [groupIds, setGroupIds] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [pct, setPct] = React.useState<number | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // حذف با تأیید
  const [deleting, setDeleting] = React.useState<AssignmentRow | null>(null);

  const load = React.useCallback(async () => {
    if (!course) return;
    setLoading(true);
    try {
      const [aRes, sRes] = await Promise.all([
        fetch(`/api/admin/courses/${course.id}/assignments`, {
          cache: "no-store",
        }),
        fetch(`/api/admin/courses/${course.id}/assignment-submissions`, {
          cache: "no-store",
        }),
      ]);
      const aJson = (await aRes.json().catch(() => ({}))) as {
        assignments?: AssignmentRow[];
      };
      const sJson = (await sRes.json().catch(() => ({}))) as {
        submissions?: SubmissionRow[];
      };
      if (aRes.ok) setAssignments(aJson.assignments ?? []);
      if (sRes.ok) setSubmissions(sJson.submissions ?? []);
    } catch {
      toast.error("خطا در دریافت تکالیف دوره.");
    } finally {
      setLoading(false);
    }
  }, [course]);

  React.useEffect(() => {
    if (course) {
      void load();
    } else {
      // بستن دیالوگ — ریست کامل فرم
      setAssignments([]);
      setSubmissions([]);
      setFormOpen(false);
      setTitle("");
      setDescription("");
      setDueDate("");
      setFiles([]);
      setLink("");
      setGroupIds([]);
    }
  }, [course, load]);

  function addUploads(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList);
    setFiles((prev) => {
      const next = [...prev];
      for (const f of picked) {
        if (next.length >= 10) {
          toast.error("حداکثر ۱۰ فایل برای هر تکلیف مجاز است.");
          break;
        }
        next.push({ url: "", name: f.name, file: f });
      }
      return next;
    });
  }

  function addLink() {
    const url = link.trim();
    if (!url) return;
    if (!/^(https?:\/\/|\/)/i.test(url)) {
      toast.error("آدرس لینک باید با http(s) یا / شروع شود.");
      return;
    }
    setFiles((prev) => {
      if (prev.length >= 10) {
        toast.error("حداکثر ۱۰ فایل برای هر تکلیف مجاز است.");
        return prev;
      }
      const last = url.split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? "";
      let name = "لینک";
      try {
        name = decodeURIComponent(last).slice(0, 100) || "لینک";
      } catch {
        name = "لینک";
      }
      return [...prev, { url, name }];
    });
    setLink("");
  }

  function toggleGroup(id: string) {
    setGroupIds((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  }

  /** ایجاد تکلیف — multipart؛ برای هر گروه انتخاب‌شده یک تکلیف مستقل */
  async function handleSave() {
    if (!course || saving) return;
    const t = title.trim();
    if (t.length < 2 || t.length > 120) {
      toast.error("عنوان تکلیف باید بین ۲ تا ۱۲۰ نویسه باشد.");
      return;
    }
    const data = new FormData();
    data.set("title", t);
    data.set("description", description.trim());
    if (dueDate) data.set("dueDate", dueDate);
    data.set(
      "files",
      JSON.stringify(
        files.filter((f) => !f.file).map((f) => ({ url: f.url, name: f.name }))
      )
    );
    for (const f of files) {
      if (f.file) data.append("file", f.file);
    }
    if (groupIds.length > 0) data.set("groupIds", JSON.stringify(groupIds));

    setSaving(true);
    setPct(0);
    try {
      await uploadWithProgress(
        `/api/admin/courses/${course.id}/assignments`,
        data,
        { onProgress: (p) => setPct(p.percent) }
      );
      toast.success(
        groupIds.length > 1
          ? `تکلیف برای ${faDigits(groupIds.length)} گروه ایجاد شد`
          : "تکلیف دوره ایجاد شد"
      );
      setFormOpen(false);
      setTitle("");
      setDescription("");
      setDueDate("");
      setFiles([]);
      setGroupIds([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در ذخیره تکلیف."
      );
    } finally {
      setSaving(false);
      setPct(null);
    }
  }

  async function handleDelete() {
    if (!course || !deleting) return;
    try {
      await apiFetch(
        `/api/admin/courses/${course.id}/assignments/${deleting.id}`,
        { method: "DELETE" }
      );
      toast.success("تکلیف حذف شد");
      setDeleting(null);
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در حذف تکلیف."
      );
    }
  }

  async function changeStatus(sub: SubmissionRow, status: SubmissionRow["status"]) {
    if (!course || sub.status === status) return;
    try {
      const res = await fetch(
        `/api/admin/courses/${course.id}/assignment-submissions/${sub.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "خطا در تغییر وضعیت ارسال.");
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === sub.id ? { ...s, status, reviewedAt: new Date().toISOString() } : s
        )
      );
      toast.success("وضعیت ارسال ثبت شد");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در تغییر وضعیت ارسال."
      );
    }
  }

  return (
    <>
      <Dialog open={!!course} onOpenChange={onOpenChange}>
        <DialogContent
          dir="rtl"
          className="flex max-h-[88vh] flex-col gap-4 overflow-hidden rounded-2xl sm:max-w-2xl"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2 text-base">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-teal-600 shadow-lg shadow-cyan-500/20">
                <ClipboardList className="size-4.5 text-cyan-950" />
              </span>
              تکالیف دوره
              {course ? (
                <span className="min-w-0 truncate text-xs font-bold text-muted-foreground">
                  — {course.title}
                </span>
              ) : null}
            </DialogTitle>
            <DialogDescription className="text-xs leading-6">
              تکلیف برای کل دوره یا گروه‌های زمانی انتخابی بفرستید؛ ارسال‌های
              فراگیران را در همین پنجره بررسی کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6 pt-0">
            {/* ————— فرم ایجاد تکلیف ————— */}
            <div className="rounded-xl border border-border bg-foreground/[0.02] p-3.5 dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                  <ClipboardList className="size-4 text-cyan-600 dark:text-cyan-300" />
                  ایجاد تکلیف دوره
                </p>
                {!formOpen ? (
                  <Button
                    size="sm"
                    onClick={() => setFormOpen(true)}
                    className="h-8 rounded-lg bg-gradient-to-l from-cyan-500 to-teal-600 px-3 text-[0.65rem] font-black text-white hover:opacity-90"
                  >
                    <Plus className="size-3.5" />
                    تکلیف جدید
                  </Button>
                ) : null}
              </div>

              {formOpen ? (
                <div className="mt-3 grid gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ca-title">عنوان تکلیف *</Label>
                    <MathTextInput
                      id="ca-title"
                      preview={false}
                      value={title}
                      onChange={setTitle}
                      placeholder="مثلاً: حل تمرین‌های فصل ۳"
                      maxLength={120}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ca-desc">توضیحات</Label>
                    <RichTextField
                      id="ca-desc"
                      value={description}
                      onChange={setDescription}
                      placeholder="شرح تکلیف، سوالات یا راهنمای تحویل..."
                      minHeight={160}
                      maxChars={2000}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ca-due">مهلت تحویل (اختیاری)</Label>
                      <JalaliDateField
                        id="ca-due"
                        value={dueDate}
                        onChange={setDueDate}
                        clearable
                        ariaLabel="انتخاب مهلت تحویل تکلیف"
                      />
                    </div>
                    {/* — گروه‌های زمانی هدف — انتخابی؛ بدون انتخاب = همه‌ی فراگیران — */}
                    <div className="space-y-1.5">
                      <Label>گروه‌های هدف (اختیاری)</Label>
                      {course && course.groups.length > 0 ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-9 w-full justify-between rounded-lg border-border bg-background px-3 text-xs font-bold"
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <Users className="size-3.5 shrink-0 text-violet-600 dark:text-violet-300" />
                                <span className="truncate">
                                  {groupIds.length === 0
                                    ? "همه‌ی فراگیران دوره"
                                    : `${faDigits(groupIds.length)} گروه انتخاب‌شده`}
                                </span>
                              </span>
                              <ChevronDown className="size-3.5 shrink-0 opacity-60" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-56">
                            {course.groups.map((g) => (
                              <DropdownMenuCheckboxItem
                                key={g.id}
                                checked={groupIds.includes(g.id)}
                                onCheckedChange={() => toggleGroup(g.id)}
                                onSelect={(e) => e.preventDefault()}
                                className="gap-2 py-2 text-xs"
                              >
                                {g.title}
                              </DropdownMenuCheckboxItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[0.65rem] font-semibold leading-5 text-muted-foreground">
                          این دوره گروه زمانی ندارد — تکلیف برای همه‌ی فراگیران
                          دوره ارسال می‌شود.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* پیوست‌ها */}
                  <div className="space-y-1.5">
                    <Label htmlFor="ca-file">
                      پیوست‌ها (تصویر/PDF/ویدئو — چندتایی، اختیاری)
                    </Label>
                    <input
                      ref={fileInputRef}
                      id="ca-file"
                      type="file"
                      multiple
                      className="hidden"
                      accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.pdf,.mp4,.webm,.ogv,.ogg,.mov,.m4v,.mkv"
                      onChange={(e) => {
                        addUploads(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 rounded-lg border-border bg-background px-3 text-xs font-bold"
                      >
                        <Plus className="size-3.5" />
                        افزودن فایل
                      </Button>
                      <Input
                        value={link}
                        onChange={(e) => setLink(e.target.value)}
                        placeholder="https://… افزودن لینک"
                        className="h-9 rounded-lg border-border bg-background text-xs"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addLink();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={addLink}
                        disabled={!link.trim()}
                        className="h-9 rounded-lg px-3 text-xs font-bold"
                      >
                        <Link2 className="size-3.5" />
                        لینک
                      </Button>
                    </div>
                    {files.length > 0 ? (
                      <ul className="space-y-1.5">
                        {files.map((f, i) => (
                          <li
                            key={`${f.name}-${i}`}
                            className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5"
                          >
                            {f.file ? (
                              <Paperclip className="size-3.5 shrink-0 text-cyan-600 dark:text-cyan-300" />
                            ) : (
                              <Link2 className="size-3.5 shrink-0 text-violet-600 dark:text-violet-300" />
                            )}
                            <span
                              className="min-w-0 flex-1 truncate text-xs font-bold text-foreground"
                              title={f.name}
                            >
                              {f.name}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setFiles((prev) => prev.filter((_, j) => j !== i))
                              }
                              aria-label={`حذف ${f.name} از پیوست‌ها`}
                              title="حذف از پیوست‌ها"
                              className="size-6 shrink-0 rounded-full border border-foreground/10 text-destructive hover:bg-destructive/10 dark:border-white/10"
                            >
                              <Minus className="size-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={saving}
                      className="h-9 rounded-xl bg-gradient-to-l from-cyan-500 to-teal-600 px-5 text-xs font-black text-white hover:opacity-90"
                    >
                      {saving ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                      ارسال تکلیف
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setFormOpen(false)}
                      disabled={saving}
                      className="h-9 rounded-xl px-4 text-xs font-bold"
                    >
                      <X className="size-4" />
                      انصراف
                    </Button>
                  </div>
                  {saving && pct !== null ? (
                    <UploadProgressBar percent={pct} label="در حال ارسال تکلیف و پیوست‌ها…" />
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* ————— فهرست تکالیف دوره ————— */}
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <BookOpen className="size-4 text-teal-600 dark:text-teal-300" />
                تکالیف این دوره
                <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground">
                  {faDigits(assignments.length)}
                </span>
              </p>
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-8">
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  <span className="text-xs font-bold text-muted-foreground">
                    در حال دریافت…
                  </span>
                </div>
              ) : assignments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs font-semibold leading-6 text-muted-foreground">
                  هنوز تکلیفی برای این دوره ساخته نشده — با دکمه‌ی «تکلیف جدید»
                  اولین تکلیف را بفرستید.
                </p>
              ) : (
                <ul className="space-y-2">
                  {assignments.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300">
                        <ClipboardList className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-foreground">
                          {a.title}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.62rem] font-semibold text-muted-foreground">
                          {a.group ? (
                            <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-1.5 py-0 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                              گروه: {a.group.title}
                            </span>
                          ) : (
                            <span className="rounded-full border border-border bg-foreground/[0.03] px-1.5 py-0">
                              همه‌ی فراگیران
                            </span>
                          )}
                          {a.dueDate ? (
                            <span>مهلت: {faDate(a.dueDate)}</span>
                          ) : null}
                          <span>{faDigits(a._count.submissions)} ارسال</span>
                          <span>{faDigits(a.files.length)} فایل</span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleting(a)}
                        aria-label={`حذف تکلیف ${a.title}`}
                        title="حذف تکلیف"
                        className="size-8 shrink-0 rounded-lg text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* ————— تکالیف ارسالی فراگیران ————— */}
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <GraduationCap className="size-4 text-teal-600 dark:text-teal-300" />
                تکالیف ارسالی
                <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground">
                  {faDigits(submissions.length)}
                </span>
              </p>
              {!loading && submissions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs font-semibold leading-6 text-muted-foreground">
                  هنوز ارسالی از فراگیران این دوره ثبت نشده است.
                </p>
              ) : (
                <ul className="space-y-2">
                  {submissions.map((s) => (
                    <li
                      key={s.id}
                      className="rounded-xl border border-border bg-background p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-black text-foreground">
                            {s.user.firstName} {s.user.lastName}
                            <span className="ms-2 text-[0.62rem] font-semibold text-muted-foreground">
                              {s.assignmentTitle}
                              {s.groupTitle ? ` — گروه ${s.groupTitle}` : ""}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[0.62rem] font-semibold text-muted-foreground">
                            {faDate(s.createdAt)}
                            {s.note ? ` — ${s.note}` : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6rem] font-black",
                            STATUS_META[s.status].badge
                          )}
                        >
                          {s.status === "approved" ? (
                            <Check className="size-3" strokeWidth={3} />
                          ) : s.status === "rejected" ? (
                            <X className="size-3" strokeWidth={3} />
                          ) : (
                            <Eye className="size-3" />
                          )}
                          {STATUS_META[s.status].label}
                        </span>
                      </div>

                      {s.files.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {s.files.map((f) => (
                            <a
                              key={f.url}
                              href={f.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-cyan-600/30 bg-cyan-500/[0.06] px-2 py-1 text-[0.62rem] font-black text-cyan-800 hover:bg-cyan-500/15 dark:border-cyan-400/30 dark:bg-cyan-400/[0.08] dark:text-cyan-200"
                              title={f.name}
                            >
                              <Download className="size-3 shrink-0" />
                              <span className="truncate">{f.name}</span>
                            </a>
                          ))}
                        </div>
                      ) : null}

                      <div className="mt-2 flex items-center gap-1.5">
                        {(["unseen", "approved", "rejected"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void changeStatus(s, st)}
                            disabled={s.status === st}
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-[0.62rem] font-black transition-colors disabled:opacity-100",
                              s.status === st
                                ? STATUS_META[st].badge
                                : "border-border bg-foreground/[0.03] text-muted-foreground hover:bg-foreground/[0.06] dark:bg-white/[0.04]"
                            )}
                          >
                            {STATUS_META[st].label}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ————— تأیید حذف تکلیف ————— */}
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">
              حذف تکلیف «{deleting?.title}»؟
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-6">
              ارسال‌های فراگیران برای این تکلیف هم حذف می‌شوند و این عمل
              بازگشت‌پذیر نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel dir="rtl" disabled={false}>
              انصراف
            </AlertDialogCancel>
            <AlertDialogAction
              dir="rtl"
              onClick={() => void handleDelete()}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              حذف تکلیف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
