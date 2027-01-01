"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Copy,
  Check,
  EllipsisVertical,
  Eye,
  Loader2,
  Link2,
  Minus,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  School,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ConfirmDelete } from "@/components/admin/shared/confirm-delete";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { JalaliDateField } from "@/components/admin/shared/jalali-date-field";
import { btnGradient } from "@/components/admin/shared/styles";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { uploadWithProgress } from "@/lib/upload-client";
import { MathTextInput } from "@/components/math/math-input";
import { MathText } from "@/components/math/math-text";
import { RichTextField } from "@/components/rich/rich-text-field";
import { richTextPreview } from "@/lib/rich/rich-html";
import type { ClassMemberRow, ClassRoomWithCount } from "@/components/admin/types";
import { faDate, faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/** کاربرِ خلاصه برای نتایج جست‌وجوی «افزودن عضو» (GET /api/admin/users) */
interface UserLite {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  nationalId?: string | null;
  status: string;
}

/** خلاصه‌ی پاسخ افزودن گروهی (POST /api/admin/classes/[id]/members) */
interface AddBulkResult {
  added: number;
  existing: number;
  notFound: string[];
}

/** تبدیل ارقام فارسی/عربی به انگلیسی */
function faToEnDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

/**
 * ذخیره‌ی تکلیف (ویرایش) با «پیشرفت» — همان قرارداد هلپر مشترک
 * uploadWithProgress، فقط با متد PUT: ویرایش تکلیف به مسیر
 * /assignments/[assignmentId] با PUT می‌رود و هلپر مشترک فقط POST است.
 * خطاها مثل هلپر: Error با پیام error سرور (یا پیام عمومی).
 */
function putAssignmentWithProgress(
  url: string,
  body: FormData,
  onProgress: (percent: number) => void
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
      }
    };
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(
          new Error(
            (data as { error?: string } | null)?.error ?? "خطا در ذخیره تکلیف."
          )
        );
      }
    };
    xhr.onerror = () => reject(new Error("خطای شبکه هنگام ذخیره تکلیف."));
    xhr.send(body);
  });
}

/**
 * تجزیه‌ی ورودیِ افزودن گروهی — هر خط/کاما/فاصله یک شماره؛
 * ارقام فارسی پذیرفته می‌شود؛ خروجی: معتبرها + نامعتبرها.
 */
function parseBulkPhones(raw: string): { valid: string[]; invalid: string[] } {
  const tokens = faToEnDigits(raw)
    .split(/[\s,،؛;\n\r\t]+/)
    .map((t) => t.replace(/[\s-]/g, ""))
    .filter(Boolean);
  const valid = [...new Set(tokens.filter((t) => /^09\d{9}$/.test(t)))];
  const invalid = tokens.filter((t) => !/^09\d{9}$/.test(t));
  return { valid, invalid };
}

/** ساختار فرم ایجاد/ویرایش کلاس */
interface ClassForm {
  title: string;
  description: string;
}

/** حالت‌های مرتب‌سازی لیست کلاس‌ها */
type ClassSortMode = "newest" | "oldest" | "alpha";

/* ————————————— تکالیف کلاس ————————————— */

/** تکلیف + شمارنده‌ی ارسال‌ها (پاسخ GET /api/admin/classes/[id]/assignments) */
interface AssignmentRow {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  fileUrl: string;
  fileName: string;
  files: { url: string; name: string }[];
  createdAt: string;
  _count: { submissions: number };
}

/** ارسال تکلیف (پاسخ GET /api/admin/classes/[id]/assignment-submissions) */
interface SubmissionRow {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  user: { id: string; firstName: string; lastName: string; phone: string };
  note: string;
  fileUrl: string;
  fileName: string;
  files: { url: string; name: string }[];
  status: "unseen" | "approved" | "rejected";
  reviewedAt: string | null;
  createdAt: string;
}

/** فایل مرحله‌ایِ فرم تکلیف — file دارد یعنی آپلود جدید، وگرنه لینک/فایل قبلی */
interface StagedFile {
  url: string;
  name: string;
  file?: File;
}

type SubmissionStatusValue = SubmissionRow["status"];

/** برچسب و رنگ نشان وضعیت ارسال تکلیف */
const SUBMISSION_STATUS_META: Record<
  SubmissionStatusValue,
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

/** الفبای تولید خودکار شناسه‌ی لینک — همگام با src/lib/classes.ts (سمت سرور) */
const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** تولید شناسه‌ی تصادفی در سمت کلاینت (پیش‌نمایش «تولید خودکار») */
function clientGenerateSlug(): string {
  let slug = "";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 8; i++) {
    slug += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return slug;
}

/** آدرس کامل لینک دعوت — origin لحظه‌ای مرورگر مدیر */
function inviteUrl(slug: string): string {
  return `${window.location.origin}/join/${slug}`;
}

/** کپی آدرس در کلیپ‌بورد + توست */
async function copyInviteLink(slug: string): Promise<void> {
  const url = inviteUrl(slug);
  try {
    await navigator.clipboard.writeText(url);
    toast.success("لینک دعوت کلاس کپی شد", {
      description: url,
    });
  } catch {
    toast.error("کپی انجام نشد — آدرس را دستی انتخاب و کپی کنید.", {
      description: url,
    });
  }
}

/* ————————————— دکمه کپی لینک دعوت (با آیکون تیک موفقیت) ————————————— */

function CopyLinkButton({
  slug,
  className,
  label,
  onCopied,
}: {
  slug: string;
  className?: string;
  label?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await copyInviteLink(slug);
    setCopied(true);
    onCopied?.();
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Button
      type="button"
      variant="outline"
      size={label ? "sm" : "icon"}
      onClick={() => void handleCopy()}
      aria-label="کپی لینک دعوت کلاس"
      title="کپی لینک دعوت"
      className={cn("rounded-xl", className)}
    >
      {copied ? (
        <Check className="size-4 text-emerald-600 dark:text-emerald-300" />
      ) : (
        <Copy className="size-4" />
      )}
      {label ? (
        <span className="text-xs font-bold">{label}</span>
      ) : null}
    </Button>
  );
}

/**
 * منوی کشویی عملیات هر کلاس — یک دکمه (آیکون «⋯» در جدول، دکمه‌ی «عملیات»
 * در کارت موبایل) که با کلیک همه‌ی عملیات کلاس را نشان می‌دهد:
 * اعضای کلاس · تکالیف کلاس · لینک دعوت · ویرایش · حذف.
 */
function ClassActionsMenu({
  c,
  mobile = false,
  onMembers,
  onAssignments,
  onLink,
  onEdit,
  onDelete,
}: {
  c: ClassRoomWithCount;
  /** در کارت موبایل دکمه با متن «عملیات» نمایش داده می‌شود */
  mobile?: boolean;
  onMembers: () => void;
  onAssignments: () => void;
  onLink: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {mobile ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`عملیات کلاس ${c.title}`}
            aria-haspopup="menu"
            className="h-11 rounded-xl px-4 text-xs font-bold"
          >
            <EllipsisVertical className="size-4" />
            عملیات
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`عملیات کلاس ${c.title}`}
            aria-haspopup="menu"
            title="عملیات کلاس"
            className="text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <EllipsisVertical className="size-4" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={onMembers} className="gap-2 py-2.5 text-xs">
          <Users className="size-4 shrink-0 text-teal-600 dark:text-teal-300" aria-hidden />
          <span className="font-bold">اعضای کلاس</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAssignments} className="gap-2 py-2.5 text-xs">
          <ClipboardList className="size-4 shrink-0 text-cyan-600 dark:text-cyan-300" aria-hidden />
          <span className="font-bold">تکالیف کلاس</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onLink} className="gap-2 py-2.5 text-xs">
          <Link2 className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
          <span className="font-bold">لینک دعوت</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onEdit} className="gap-2 py-2.5 text-xs">
          <Pencil className="size-4 shrink-0" aria-hidden />
          <span className="font-bold">ویرایش</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onDelete}
          variant="destructive"
          className="gap-2 py-2.5 text-xs"
        >
          <Trash2 className="size-4 shrink-0" aria-hidden />
          <span className="font-bold">حذف</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * ماژول کلاس‌ها — تعریف کلاس برای کاربران سایت.
 *
 * هر کلاس لینک دعوت یکتای خود را دارد (قابل مشاهده، کپی و تغییر)؛ کاربران
 * فقط با کلیک روی لینک و تکمیل فرم ثبت‌نام صفحه‌ی دعوت عضو می‌شوند و هر
 * کاربر می‌تواند عضو چندین کلاس باشد. لیست کلاس‌های کاربر در پنل او نمایش
 * داده نمی‌شود — این ماژول نمای مدیریتی عضویت‌ها است.
 */
export function ClassesModule() {
  const [classes, setClasses] = useState<ClassRoomWithCount[] | null>(null);
  const [loading, setLoading] = useState(true);

  // — جست‌وجو/مرتب‌سازی لیست (سمت کلاینت — لیست کامل دریافت می‌شود) —
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<ClassSortMode>("newest");

  /** کلاسِ در انتظار تأیید حذف — منوی عملیات فقط همین را باز می‌کند */
  const [deleteTarget, setDeleteTarget] = useState<ClassRoomWithCount | null>(null);
  /** حذف در جریان است — دکمه‌های دیالوگ تأیید قفل می‌شوند */
  const [deleting, setDeleting] = useState(false);

  // — دیالوگ ایجاد/ویرایش —
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRoomWithCount | null>(null);
  const [form, setForm] = useState<ClassForm | null>(null);
  const [saving, setSaving] = useState(false);

  // — دیالوگ لینک دعوت —
  const [linkDialogClass, setLinkDialogClass] = useState<ClassRoomWithCount | null>(null);
  const [slugInput, setSlugInput] = useState("");
  const [slugSaving, setSlugSaving] = useState(false);

  // — دیالوگ اعضا —
  const [membersClass, setMembersClass] = useState<ClassRoomWithCount | null>(null);
  const [members, setMembers] = useState<ClassMemberRow[] | null>(null);
  const [membersLoading, setMembersLoading] = useState(false);

  // — افزودن عضو (تکی/گروهی) — فقط نقش مدیر (API مدیر؛ استاد دسترسی ندارد) —
  const [addMode, setAddMode] = useState<"single" | "bulk">("single");
  const [userQuery, setUserQuery] = useState("");
  const [userResults, setUserResults] = useState<UserLite[] | null>(null);
  const [userSearching, setUserSearching] = useState(false);
  const [addingUserId, setAddingUserId] = useState<string | null>(null);
  const [bulkInput, setBulkInput] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  /** جلوگیری از پاسخِ دیرهنگامِ جست‌وجوی قبلی ( AbortController per query) */
  const searchSeq = useRef(0);

  /* — تکالیف کلاس — دیالوگ «تکالیف» هر کلاس — */
  const [assignmentsClass, setAssignmentsClass] = useState<ClassRoomWithCount | null>(null);
  const [assignments, setAssignments] = useState<AssignmentRow[] | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRow[] | null>(null);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  // فرم ایجاد/ویرایش تکلیف — id = null → ایجاد
  const [assignmentForm, setAssignmentForm] = useState<{
    id: string | null;
    title: string;
    description: string;
    dueDate: string;
  } | null>(null);
  const [assignmentFiles, setAssignmentFiles] = useState<StagedFile[]>([]);
  const [assignmentLink, setAssignmentLink] = useState("");
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  /** درصد پیشرفت ارسال تکلیف (همه‌ی فایل‌ها در یک درخواست) — null یعنی ذخیره‌ای در جریان نیست */
  const [assignmentPct, setAssignmentPct] = useState<number | null>(null);
  const [statusUpdating, setStatusUpdating] = useState<string | null>(null);
  // تکلیفِ بازشده برای دیدن ارسال‌هایش (آیکون چشم کنار ویرایش)
  const [expandedAssignmentId, setExpandedAssignmentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setClasses(await apiFetch<ClassRoomWithCount[]>("/api/admin/classes"));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** فیلتر (عنوان/توضیحات) + مرتب‌سازی لیست کلاس‌ها — سمت کلاینت */
  const filtered = useMemo(() => {
    const q = search.trim();
    const list = (classes ?? []).filter((c) => {
      if (!q) return true;
      // جست‌وجو در متن ساده‌ی توضیح غنی (HTML) هم انجام می‌شود
      return c.title.includes(q) || richTextPreview(c.description).includes(q);
    });
    const time = (d: string | Date) => new Date(d).getTime();
    return [...list].sort((a, b) => {
      if (sortMode === "alpha") return a.title.localeCompare(b.title, "fa");
      if (sortMode === "oldest") return time(a.createdAt) - time(b.createdAt);
      return time(b.createdAt) - time(a.createdAt);
    });
  }, [classes, search, sortMode]);

  /* ————————————— ایجاد / ویرایش ————————————— */

  function openCreate() {
    setEditing(null);
    setForm({ title: "", description: "" });
    setDialogOpen(true);
  }

  function openEdit(c: ClassRoomWithCount) {
    setEditing(c);
    setForm({ title: c.title, description: c.description });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form || saving) return;
    const title = form.title.trim();
    if (title.length < 2 || title.length > 80) {
      toast.error("عنوان کلاس باید بین ۲ تا ۸۰ نویسه باشد.");
      return;
    }
    const description = form.description.trim().slice(0, 400);

    setSaving(true);
    try {
      if (editing) {
        await apiFetch<ClassRoomWithCount>(`/api/admin/classes/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({ title, description }),
        });
        toast.success("کلاس با موفقیت ویرایش شد");
      } else {
        const created = await apiFetch<ClassRoomWithCount>("/api/admin/classes", {
          method: "POST",
          body: JSON.stringify({ title, description }),
        });
        toast.success("کلاس جدید ایجاد شد", {
          description: `لینک دعوت: ${inviteUrl(created.inviteSlug)}`,
        });
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  /* ————————————— تغییر لینک دعوت ————————————— */

  function openLinkDialog(c: ClassRoomWithCount) {
    setLinkDialogClass(c);
    setSlugInput(c.inviteSlug);
  }

  async function handleSaveSlug() {
    if (!linkDialogClass || slugSaving) return;
    const slug = slugInput.trim().toLowerCase();
    if (!slug) {
      toast.error("شناسه‌ی لینک دعوت را وارد کنید.");
      return;
    }
    if (slug === linkDialogClass.inviteSlug) {
      // بدون تغییر — فقط بستن دیالوگ
      setLinkDialogClass(null);
      return;
    }

    setSlugSaving(true);
    try {
      const updated = await apiFetch<ClassRoomWithCount>(
        `/api/admin/classes/${linkDialogClass.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ inviteSlug: slug }),
        }
      );
      toast.success("لینک دعوت کلاس تغییر کرد", {
        description: inviteUrl(updated.inviteSlug),
      });
      setLinkDialogClass(null);
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSlugSaving(false);
    }
  }

  /* ————————————— اعضا ————————————— */

  async function openMembers(c: ClassRoomWithCount) {
    setMembersClass(c);
    setMembers(null);
    setMembersLoading(true);
    // ریست حالتِ افزودن عضو در هر باز شدن
    setAddMode("single");
    setUserQuery("");
    setUserResults(null);
    setBulkInput("");
    try {
      const data = await apiFetch<{ classTitle: string; members: ClassMemberRow[] }>(
        `/api/admin/classes/${c.id}/members`
      );
      setMembers(data.members);
    } catch (error) {
      toastApiError(error);
      setMembersClass(null);
    } finally {
      setMembersLoading(false);
    }
  }

  /** نوسازی بی‌درنگ لیست اعضا و شمارنده‌ها پس از افزودن (بدون اسپینر) */
  async function refreshMembers() {
    if (!membersClass) return;
    try {
      const data = await apiFetch<{ classTitle: string; members: ClassMemberRow[] }>(
        `/api/admin/classes/${membersClass.id}/members`
      );
      setMembers(data.members);
      const count = data.members.length;
      setMembersClass({ ...membersClass, _count: { members: count } });
      setClasses(
        (prev) =>
          prev?.map((c) =>
            c.id === membersClass.id ? { ...c, _count: { members: count } } : c
          ) ?? prev
      );
    } catch (error) {
      toastApiError(error);
    }
  }

  /** جست‌وجوی کاربران برای افزودن تکی — با ۳۵۰ms debounce */
  useEffect(() => {
    if (!membersClass || addMode !== "single") return;
    const q = userQuery.trim();
    if (q.length < 2) {
      setUserResults(null);
      setUserSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    setUserSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiFetch<{ users: UserLite[] }>(
          `/api/admin/users?q=${encodeURIComponent(q)}`
        );
        if (seq !== searchSeq.current) return; // جست‌وجوی قدیمی — رد
        setUserResults(data.users);
      } catch {
        if (seq === searchSeq.current) setUserResults(null);
      } finally {
        if (seq === searchSeq.current) setUserSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [userQuery, membersClass, addMode]);

  /** افزودن تکی — انتخاب از نتایج جست‌وجو */
  async function handleAddSingle(u: UserLite) {
    if (!membersClass || addingUserId) return;
    setAddingUserId(u.id);
    try {
      await apiFetch(`/api/admin/classes/${membersClass.id}/members`, {
        method: "POST",
        body: JSON.stringify({ userId: u.id }),
      });
      toast.success(`${u.firstName} ${u.lastName} به کلاس اضافه شد`);
      setUserResults((prev) => prev?.filter((r) => r.id !== u.id) ?? prev);
      await refreshMembers();
    } catch (error) {
      toastApiError(error);
    } finally {
      setAddingUserId(null);
    }
  }

  /** افزودن گروهی — لیست شماره موبایل از textarea */
  async function handleAddBulk() {
    if (!membersClass || bulkSaving) return;
    const { valid } = parseBulkPhones(bulkInput);
    if (valid.length === 0) {
      toast.error("حداقل یک شماره موبایل معتبر (۱۱ رقمی با ۰۹…) وارد کنید.");
      return;
    }
    setBulkSaving(true);
    try {
      const res = await apiFetch<AddBulkResult>(
        `/api/admin/classes/${membersClass.id}/members`,
        { method: "POST", body: JSON.stringify({ phones: valid }) }
      );
      const parts = [`${faDigits(res.added)} نفر به کلاس اضافه شد`];
      if (res.existing > 0) parts.push(`${faDigits(res.existing)} نفر از قبل عضو بود`);
      toast.success(parts.join("، "));
      if (res.notFound.length > 0) {
        toast.warning(`شماره بدون کاربر ثبت‌شده: ${res.notFound.join("، ")}`, {
          description: "ابتدا کاربر را از ماژول «کاربران و ثبت‌نام» بسازید.",
        });
      }
      if (res.added > 0) setBulkInput("");
      await refreshMembers();
    } catch (error) {
      toastApiError(error);
    } finally {
      setBulkSaving(false);
    }
  }

  async function handleRemoveMember(m: ClassMemberRow) {
    if (!membersClass) return;
    try {
      await apiFetch(
        `/api/admin/classes/${membersClass.id}/members/${m.id}`,
        { method: "DELETE" }
      );
      toast.success(
        `«${m.user.firstName} ${m.user.lastName}» از کلاس حذف شد`
      );
      // به‌روزرسانی درجا + شمارنده‌ی کارت
      setMembers((prev) => prev?.filter((x) => x.id !== m.id) ?? prev);
      setClasses(
        (prev) =>
          prev?.map((c) =>
            c.id === membersClass.id
              ? { ...c, _count: { members: Math.max(0, c._count.members - 1) } }
              : c
          ) ?? prev
      );
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  /* ————————————— تکالیف کلاس ————————————— */

  /** باز کردن دیالوگ تکالیف — تکالیف و ارسال‌های اخیر با هم دریافت می‌شوند */
  async function openAssignments(c: ClassRoomWithCount) {
    setAssignmentsClass(c);
    setAssignments(null);
    setSubmissions(null);
    setAssignmentForm(null);
    setAssignmentFiles([]);
    setAssignmentLink("");
    setExpandedAssignmentId(null);
    setAssignmentsLoading(true);
    try {
      const [a, s] = await Promise.all([
        apiFetch<{ classTitle: string; assignments: AssignmentRow[] }>(
          `/api/admin/classes/${c.id}/assignments`
        ),
        apiFetch<{ classTitle: string; submissions: SubmissionRow[] }>(
          `/api/admin/classes/${c.id}/assignment-submissions`
        ),
      ]);
      setAssignments(a.assignments);
      setSubmissions(s.submissions);
    } catch (error) {
      toastApiError(error);
      setAssignmentsClass(null);
    } finally {
      setAssignmentsLoading(false);
    }
  }

  /** نوسازی تکالیف و ارسال‌ها داخل دیالوگ باز */
  async function refreshAssignments() {
    if (!assignmentsClass) return;
    try {
      const [a, s] = await Promise.all([
        apiFetch<{ classTitle: string; assignments: AssignmentRow[] }>(
          `/api/admin/classes/${assignmentsClass.id}/assignments`
        ),
        apiFetch<{ classTitle: string; submissions: SubmissionRow[] }>(
          `/api/admin/classes/${assignmentsClass.id}/assignment-submissions`
        ),
      ]);
      setAssignments(a.assignments);
      setSubmissions(s.submissions);
    } catch (error) {
      toastApiError(error);
    }
  }

  /** شروع ایجاد تکلیف جدید */
  function startCreateAssignment() {
    setAssignmentForm({ id: null, title: "", description: "", dueDate: "" });
    setAssignmentFiles([]);
    setAssignmentLink("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  /** شروع ویرایش تکلیف موجود — پیوست‌های فعلی به‌صورت فهرست قابل ویرایش */
  function startEditAssignment(a: AssignmentRow) {
    setAssignmentForm({
      id: a.id,
      title: a.title,
      description: a.description,
      dueDate: a.dueDate ? a.dueDate.slice(0, 10) : "",
    });
    setAssignmentFiles(
      (a.files ?? []).map((f) => ({ url: f.url, name: f.name }))
    );
    setAssignmentLink("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    // فرم بالای دیالوگ است — برای ویرایش به بالا اسکرول می‌کنیم
    document
      .querySelector("[data-assignment-form]")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** افزودن فایل‌های انتخابی (چندتایی) به فهرست پیوست‌های فرم */
  function addAssignmentUploads(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    // FileList «زنده» است و با خالی‌کردن input خالی می‌شود — همین‌جا ثابتش می‌کنیم
    const picked = Array.from(fileList);
    setAssignmentFiles((prev) => {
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

  /** افزودن لینک فایل به فهرست پیوست‌های فرم */
  function addAssignmentLink() {
    const url = assignmentLink.trim();
    if (!url) {
      toast.error("لینک فایل را وارد کنید.");
      return;
    }
    if (!/^https?:\/\/\S+$/i.test(url) && !url.startsWith("/uploads/")) {
      toast.error("لینک نامعتبر است — با http یا https شروع شود.");
      return;
    }
    setAssignmentFiles((prev) => {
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
    setAssignmentLink("");
  }

  /** ذخیره تکلیف (ایجاد یا ویرایش) — multipart با پیوست‌های چندتایی */
  async function handleAssignmentSave() {
    if (!assignmentsClass || !assignmentForm || assignmentSaving) return;
    const title = assignmentForm.title.trim();
    if (title.length < 2 || title.length > 120) {
      toast.error("عنوان تکلیف باید بین ۲ تا ۱۲۰ نویسه باشد.");
      return;
    }

    const data = new FormData();
    data.set("title", title);
    data.set("description", assignmentForm.description.trim());
    if (assignmentForm.dueDate) data.set("dueDate", assignmentForm.dueDate);
    // — فایل‌های بدون آپلود (قبلی/لینک) به‌صورت JSON — آپلودها جدا —
    data.set(
      "files",
      JSON.stringify(
        assignmentFiles
          .filter((f) => !f.file)
          .map((f) => ({ url: f.url, name: f.name }))
      )
    );
    for (const f of assignmentFiles) {
      if (f.file) data.append("file", f.file);
    }

    setAssignmentSaving(true);
    setAssignmentPct(0);
    try {
      // همه‌ی فایل‌ها در «یک» درخواست multipart می‌روند — درصد، پیشرفت
      // کل درخواست است (ویرایش PUT؛ ایجاد POST از هلپر مشترک)
      const url = assignmentForm.id
        ? `/api/admin/classes/${assignmentsClass.id}/assignments/${assignmentForm.id}`
        : `/api/admin/classes/${assignmentsClass.id}/assignments`;
      if (assignmentForm.id) {
        await putAssignmentWithProgress(url, data, (percent) =>
          setAssignmentPct(percent)
        );
      } else {
        await uploadWithProgress(url, data, {
          onProgress: (p) => setAssignmentPct(p.percent),
        });
      }
      toast.success(assignmentForm.id ? "تکلیف ویرایش شد" : "تکلیف ایجاد شد");
      setAssignmentForm(null);
      setAssignmentFiles([]);
      setAssignmentLink("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await refreshAssignments();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در ذخیره تکلیف."
      );
    } finally {
      setAssignmentSaving(false);
      setAssignmentPct(null);
    }
  }

  /** حذف تکلیف — ارسال‌های دانش‌آموزان هم با آن حذف می‌شود */
  async function handleAssignmentDelete(a: AssignmentRow) {
    if (!assignmentsClass) return;
    try {
      await apiFetch(
        `/api/admin/classes/${assignmentsClass.id}/assignments/${a.id}`,
        { method: "DELETE" }
      );
      toast.success(`تکلیف «${a.title}» حذف شد`);
      await refreshAssignments();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  /** تغییر وضعیت ارسال تکلیف (مشاهده نشده / تایید شد / رد شد) */
  async function handleSubmissionStatus(s: SubmissionRow, status: SubmissionStatusValue) {
    if (!assignmentsClass || statusUpdating) return;
    setStatusUpdating(s.id);
    // به‌روزرسانی خوش‌بینانه — لیست بلافاصله رنگ می‌گیرد
    const prev = submissions;
    setSubmissions(
      (list) =>
        list?.map((x) =>
          x.id === s.id
            ? { ...x, status, reviewedAt: status === "unseen" ? null : new Date().toISOString() }
            : x
        ) ?? list
    );
    try {
      await apiFetch(
        `/api/admin/classes/${assignmentsClass.id}/assignment-submissions/${s.id}`,
        { method: "PUT", body: JSON.stringify({ status }) }
      );
      toast.success(`وضعیت ارسال «${s.user.firstName} ${s.user.lastName}» ذخیره شد`);
    } catch (error) {
      setSubmissions(prev); // بازگردانی در صورت خطا
      toastApiError(error);
    } finally {
      setStatusUpdating(null);
    }
  }

  /* ————————————— حذف کلاس ————————————— */

  async function handleDelete(c: ClassRoomWithCount) {
    try {
      await apiFetch(`/api/admin/classes/${c.id}`, { method: "DELETE" });
      toast.success(`کلاس «${c.title}» حذف شد`);
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  /* ————————————— رندر ————————————— */

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="کلاس‌ها"
        description="تعریف کلاس‌ها با لینک دعوت یکتا — کاربران با کلیک روی لینک و تکمیل فرم ثبت‌نام عضو می‌شوند؛ مدیر می‌تواند از دیالوگ «اعضا» کاربران را تکی (جست‌وجو) یا گروهی (لیست شماره) مستقیم اضافه کند. تعداد کلاس‌های هر کاربر محدودیتی ندارد."
      >
        <Button onClick={openCreate} className={`rounded-xl ${btnGradient}`}>
          <Plus className="size-4" />
          کلاس جدید
        </Button>
      </ModuleHeader>

      {/* فیلترها — جست‌وجو + مرتب‌سازی (به سبک جدول دوره‌ها) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <Select
          value={sortMode}
          onValueChange={(v) => setSortMode(v as ClassSortMode)}
        >
          <SelectTrigger className="w-full sm:w-40" aria-label="مرتب‌سازی کلاس‌ها">
            <SelectValue placeholder="مرتب‌سازی" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">جدیدترین اول</SelectItem>
            <SelectItem value="oldest">قدیمی‌ترین اول</SelectItem>
            <SelectItem value="alpha">الفبا (عنوان)</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عنوان یا توضیحات کلاس..."
            className="ps-10"
            aria-label="جستجوی کلاس"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {faDigits(filtered.length)} کلاس
        </p>
      </div>

      {/* جدول (دسکتاپ) + کارت (موبایل) */}
      {loading && !classes ? (
        <>
          <div className="hidden md:block">
            <TableSkeleton rows={5} cols={5} />
          </div>
          <div className="space-y-3 md:hidden" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="glass h-28 animate-pulse rounded-2xl" />
            ))}
          </div>
        </>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={School}
          title="کلاسی یافت نشد"
          description={
            classes && classes.length > 0
              ? "فیلترها را تغییر دهید یا عبارت دیگری جستجو کنید."
              : "کلاس بسازید و لینک دعوت یکتای آن را با کاربران به اشتراک بگذارید — یا از دیالوگ «اعضا» به‌صورت مستقیم (تکی/گروهی) عضو اضافه کنید."
          }
        >
          {(!classes || classes.length === 0) && (
            <Button onClick={openCreate} size="sm" className={`rounded-xl ${btnGradient}`}>
              <Plus className="size-4" />
              ساخت اولین کلاس
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          {/* — جدول دسکتاپ — */}
          <div className="glass hidden overflow-hidden rounded-2xl md:block">
            <div className="max-h-[70vh] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>کلاس</TableHead>
                    <TableHead className="text-center">تعداد اعضا</TableHead>
                    <TableHead className="text-center">لینک دعوت</TableHead>
                    <TableHead className="text-center">تاریخ ایجاد</TableHead>
                    <TableHead className="text-center">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="max-w-64">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-md shadow-teal-500/20"
                            aria-hidden
                          >
                            <School className="size-5 text-teal-950" strokeWidth={2.2} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-foreground">
                              {c.title}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {/* پیش‌نمایش توضیح کلاس — استخراج متن ساده از HTML غنی */}
                              {richTextPreview(c.description) || "بدون توضیحات"}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-foreground/[0.03] px-2.5 py-1 text-[0.65rem] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.03]">
                          <Users className="size-3" />
                          {faDigits(c._count.members)} عضو
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        {/* لینک دعوت — نمایش + کپی */}
                        <div className="flex items-center justify-center gap-1.5">
                          <a
                            href={`/join/${c.inviteSlug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="max-w-36 truncate text-left text-xs font-bold text-teal-700 underline-offset-4 hover:underline dark:text-teal-300"
                            title={inviteUrl(c.inviteSlug)}
                          >
                            /join/{c.inviteSlug}
                          </a>
                          <CopyLinkButton slug={c.inviteSlug} />
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center text-xs text-muted-foreground">
                        {faDate(c.createdAt)}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center">
                          <ClassActionsMenu
                            c={c}
                            onMembers={() => void openMembers(c)}
                            onAssignments={() => void openAssignments(c)}
                            onLink={() => openLinkDialog(c)}
                            onEdit={() => openEdit(c)}
                            onDelete={() => setDeleteTarget(c)}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* — کارت‌های موبایل — */}
          <ul className="space-y-3 md:hidden">
            {filtered.map((c) => (
              <li key={c.id} className="glass rounded-2xl p-4">
                <div className="flex items-start gap-3">
                  <span
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-md shadow-teal-500/20"
                    aria-hidden
                  >
                    <School className="size-5 text-teal-950" strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-foreground">
                      {c.title}
                    </p>
                    <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {/* پیش‌نمایش توضیح کلاس — استخراج متن ساده از HTML غنی */}
                      {richTextPreview(c.description) || "بدون توضیحات"}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-foreground/[0.03] px-2.5 py-1 text-[0.65rem] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.03]">
                    <Users className="size-3" />
                    {faDigits(c._count.members)} عضو
                  </span>
                </div>

                {/* لینک دعوت — نمایش + کپی */}
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-foreground/[0.02] p-2 dark:bg-white/[0.02]">
                  <Link2 className="size-4 shrink-0 text-teal-600 dark:text-teal-300" aria-hidden />
                  <a
                    href={`/join/${c.inviteSlug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="min-w-0 flex-1 truncate text-left text-xs font-bold text-teal-700 underline-offset-4 hover:underline dark:text-teal-300"
                    title={inviteUrl(c.inviteSlug)}
                  >
                    /join/{c.inviteSlug}
                  </a>
                  <CopyLinkButton slug={c.inviteSlug} />
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-3 dark:border-white/[0.07]">
                  <span className="text-[0.65rem] font-semibold text-muted-foreground">
                    ایجاد: {faDate(c.createdAt)}
                  </span>
                  {/* عملیات — یک دکمه که منوی کشویی عملیات را باز می‌کند */}
                  <ClassActionsMenu
                    c={c}
                    mobile
                    onMembers={() => void openMembers(c)}
                    onAssignments={() => void openAssignments(c)}
                    onLink={() => openLinkDialog(c)}
                    onEdit={() => openEdit(c)}
                    onDelete={() => setDeleteTarget(c)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* دیالوگ تأیید حذف — از آیتم «حذف» منوی عملیات باز می‌شود */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}
      >
        <AlertDialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-base">
              حذف کلاس «{deleteTarget?.title}»
            </AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              این کلاس و عضویت‌های ثبت‌شده‌ی آن برای همیشه حذف می‌شود. مطمئن هستید؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <AlertDialogAction
              dir="rtl"
              disabled={deleting}
              onClick={async () => {
                if (!deleteTarget) return;
                setDeleting(true);
                try {
                  await handleDelete(deleteTarget);
                  setDeleteTarget(null);
                } catch {
                  // دیالوگ باز می‌ماند؛ خطا در handleDelete نمایش داده شده است
                } finally {
                  setDeleting(false);
                }
              }}
              className="bg-destructive/90 font-bold text-white hover:bg-destructive"
            >
              {deleting ? <Loader2 className="size-4 animate-spin" /> : null}
              بله، حذف شود
            </AlertDialogAction>
            <AlertDialogCancel dir="rtl" disabled={deleting}>
              انصراف
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ————— دیالوگ ایجاد/ویرایش کلاس ————— */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              {editing ? `ویرایش کلاس «${editing.title}»` : "کلاس جدید"}
            </DialogTitle>
          </DialogHeader>

          {form ? (
            <div className="grid gap-4">
              <div className="space-y-2">
                <Label htmlFor="c-title">عنوان کلاس</Label>
                <Input
                  id="c-title"
                  value={form.title}
                  onChange={(e) =>
                    setForm((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  placeholder="مثلاً: کلاس ریاضی پایه نهم"
                  maxLength={80}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="c-desc">توضیحات (اختیاری)</Label>
                {/* توضیحات کلاس — ویرایشگر متن کلاسیک */}
                <RichTextField
                  id="c-desc"
                  value={form.description}
                  onChange={(v) =>
                    setForm((prev) =>
                      prev ? { ...prev, description: v } : prev
                    )
                  }
                  placeholder="توضیح کوتاه درباره‌ی این کلاس..."
                  minHeight={130}
                  maxChars={400}
                />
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
              {editing ? "ذخیره تغییرات" : "ایجاد کلاس"}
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

      {/* ————— دیالوگ لینک دعوت: مشاهده + کپی + تغییر ————— */}
      <Dialog
        open={!!linkDialogClass}
        onOpenChange={(open) => !open && setLinkDialogClass(null)}
      >
        <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              لینک دعوت «{linkDialogClass?.title}»
            </DialogTitle>
          </DialogHeader>

          {linkDialogClass ? (
            <div className="grid gap-4">
              {/* آدرس کامل فعلی + کپی */}
              <div className="space-y-2">
                <Label>آدرس کامل دعوت</Label>
                <div className="flex items-center gap-2 rounded-xl border border-border bg-foreground/[0.02] p-2 dark:bg-white/[0.02]">
                  <code
                    dir="ltr"
                    className="min-w-0 flex-1 truncate text-left text-xs font-bold text-teal-700 dark:text-teal-300"
                    title={inviteUrl(linkDialogClass.inviteSlug)}
                  >
                    {inviteUrl(linkDialogClass.inviteSlug)}
                  </code>
                  <CopyLinkButton slug={linkDialogClass.inviteSlug} />
                </div>
              </div>

              {/* تغییر شناسه‌ی لینک */}
              <div className="space-y-2 rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.02]">
                <Label htmlFor="c-slug" className="text-sm">
                  تغییر شناسه‌ی لینک
                </Label>
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <span
                      dir="ltr"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground"
                    >
                      /join/
                    </span>
                    <Input
                      id="c-slug"
                      dir="ltr"
                      value={slugInput}
                      onChange={(e) =>
                        setSlugInput(e.target.value.replace(/\s+/g, "-").toLowerCase())
                      }
                      className="pl-16 text-left"
                      maxLength={40}
                      autoComplete="off"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setSlugInput(clientGenerateSlug())}
                    aria-label="تولید خودکار شناسه‌ی جدید"
                    title="تولید خودکار شناسه‌ی تصادفی"
                    className="shrink-0 rounded-xl"
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                </div>
                <p className="text-[0.7rem] leading-5 text-muted-foreground">
                  ۳ تا ۴۰ نویسه: حروف کوچک انگلیسی، رقم و خط تیره — یکتا در کل سایت.
                </p>
              </div>
            </div>
          ) : null}

          <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <Button
              onClick={() => void handleSaveSlug()}
              disabled={slugSaving}
              className={`rounded-xl ${btnGradient}`}
            >
              {slugSaving ? <Loader2 className="size-4 animate-spin" /> : null}
              ذخیره لینک
            </Button>
            <Button
              variant="outline"
              onClick={() => setLinkDialogClass(null)}
              disabled={slugSaving}
              className="rounded-xl"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ————— دیالوگ اعضای کلاس ————— */}
      <Dialog
        open={!!membersClass}
        onOpenChange={(open) => !open && setMembersClass(null)}
      >
        <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              اعضای کلاس «{membersClass?.title}»
            </DialogTitle>
          </DialogHeader>

          {/* ————— افزودن عضو (تکی/گروهی) — فقط نقش مدیر ————— */}
          <div className="rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <UserPlus className="size-4 text-teal-600 dark:text-teal-300" />
                افزودن کاربر به کلاس
              </p>
              <div
                role="tablist"
                aria-label="روش افزودن عضو"
                className="flex items-center rounded-lg border border-border bg-background p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={addMode === "single"}
                  onClick={() => setAddMode("single")}
                  className={cn(
                    "rounded-md px-3 py-1 text-[0.7rem] font-black transition-colors",
                    addMode === "single"
                      ? "bg-gradient-to-l from-teal-400 to-emerald-600 text-teal-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  تکی (جست‌وجو)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={addMode === "bulk"}
                  onClick={() => setAddMode("bulk")}
                  className={cn(
                    "rounded-md px-3 py-1 text-[0.7rem] font-black transition-colors",
                    addMode === "bulk"
                      ? "bg-gradient-to-l from-teal-400 to-emerald-600 text-teal-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  گروهی (شماره‌ها)
                </button>
              </div>
            </div>

            {addMode === "single" ? (
              <div className="mt-3 space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="نام یا شماره موبایل کاربر را جست‌وجو کنید..."
                    className="h-10 rounded-xl ps-9 text-sm"
                    autoComplete="off"
                    aria-label="جست‌وجوی کاربر برای افزودن به کلاس"
                  />
                </div>

                {userSearching ? (
                  <p className="flex items-center gap-1.5 px-1 text-[0.7rem] font-bold text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    در حال جست‌وجو...
                  </p>
                ) : userResults ? (
                  (() => {
                    // اعضای فعلی از نتایج حذف می‌شوند (بدون افزودن تکراری)
                    const memberIds = new Set(
                      (members ?? []).map((m) => m.user.id)
                    );
                    const candidates = userResults.filter(
                      (u) => !memberIds.has(u.id)
                    );
                    if (candidates.length === 0) {
                      return (
                        <p className="px-1 text-[0.7rem] font-bold text-muted-foreground">
                          کاربر دیگری یافت نشد — نتایج فعلی یا عضو کلاس هستند یا
                          وجود ندارند.
                        </p>
                      );
                    }
                    return (
                      <ul className="max-h-44 space-y-1.5 overflow-y-auto pe-1">
                        {candidates.map((u) => (
                          <li
                            key={u.id}
                            className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-2"
                          >
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-xs font-black dark:bg-white/[0.06]">
                              {u.firstName.charAt(0)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-foreground">
                                {u.firstName} {u.lastName}
                                {u.status === "blocked" ? (
                                  <span className="ms-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[0.55rem] font-black text-red-600 dark:text-red-300">
                                    مسدود
                                  </span>
                                ) : null}
                              </p>
                              <p className="truncate text-[0.65rem] text-muted-foreground">
                                <span dir="ltr">{faDigits(u.phone)}</span>
                              </p>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => void handleAddSingle(u)}
                              disabled={addingUserId !== null}
                              className="h-8 rounded-lg bg-gradient-to-l from-teal-400 to-emerald-600 px-3 text-[0.65rem] font-black text-teal-950 hover:opacity-90"
                            >
                              {addingUserId === u.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <UserPlus className="size-3.5" />
                              )}
                              افزودن
                            </Button>
                          </li>
                        ))}
                      </ul>
                    );
                  })()
                ) : (
                  <p className="px-1 text-[0.7rem] leading-5 text-muted-foreground">
                    حداقل ۲ نویسه بنویسید — جست‌وجو در نام، نام خانوادگی، شماره
                    موبایل و کد ملی کاربران.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <Textarea
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                  placeholder={"شماره موبایل کاربران — هر شماره در یک خط:\n09123456789\n09151112233"}
                  className="min-h-24 rounded-xl text-sm leading-6"
                  dir="ltr"
                  aria-label="لیست شماره موبایل برای افزودن گروهی"
                />
                {(() => {
                  const { valid, invalid } = parseBulkPhones(bulkInput);
                  if (!bulkInput.trim()) return null;
                  return (
                    <p className="text-[0.7rem] leading-5 font-bold">
                      <span className="text-emerald-600 dark:text-emerald-300">
                        {faDigits(valid.length)} شماره معتبر
                      </span>
                      {invalid.length > 0 ? (
                        <>
                          {" — "}
                          <span className="text-red-600 dark:text-red-300">
                            {faDigits(invalid.length)} نامعتبر
                          </span>
                        </>
                      ) : null}
                      {valid.length > 0 ? (
                        <>
                          {" — "}
                          <span className="text-muted-foreground">
                            فقط کاربرانِ ثبت‌شده با این شماره‌ها اضافه می‌شوند.
                          </span>
                        </>
                      ) : null}
                    </p>
                  );
                })()}
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => void handleAddBulk()}
                    disabled={bulkSaving || parseBulkPhones(bulkInput).valid.length === 0}
                    className="h-9 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-600 px-4 text-xs font-black text-teal-950 hover:opacity-90"
                  >
                    {bulkSaving ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <UserPlus className="size-4" />
                    )}
                    افزودن گروهی
                  </Button>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    ارقام فارسی هم پذیرفته می‌شود؛ حداکثر ۱۰۰ شماره در هر درخواست.
                  </p>
                </div>
              </div>
            )}
          </div>

          {membersLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-foreground/15 py-10 text-sm font-bold text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              در حال دریافت اعضا...
            </div>
          ) : !members || members.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-foreground/15 py-10 text-center">
              <Users className="size-6 text-muted-foreground" />
              <p className="text-sm font-bold text-foreground">هنوز عضوی ندارد</p>
            </div>
          ) : (
            <div className="space-y-2">
              <ul className="max-h-96 space-y-2 overflow-y-auto pe-1">
                {members.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center gap-3 rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.02]"
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-sm font-black text-teal-950"
                      aria-hidden
                    >
                      {m.user.firstName.charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">
                        {m.user.firstName} {m.user.lastName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span dir="ltr">{faDigits(m.user.phone)}</span>
                        <span className="mx-1.5" aria-hidden>·</span>
                        عضویت: {faDate(m.createdAt)}
                      </p>
                    </div>
                    {/* تعداد تکالیف ارسال‌شده‌ی این عضو در همین کلاس */}
                    <span
                      className="flex shrink-0 items-center gap-1 rounded-full border border-cyan-600/25 bg-cyan-500/10 px-2.5 py-1 text-[0.65rem] font-black text-cyan-700 dark:border-cyan-400/25 dark:bg-cyan-400/10 dark:text-cyan-300"
                      title="تعداد تکالیف ارسال‌شده در این کلاس"
                    >
                      <ClipboardList className="size-3" />
                      {faDigits(m.submissionCount)} تکلیف
                    </span>
                    <ConfirmDelete
                      title={`حذف «${m.user.firstName} ${m.user.lastName}» از کلاس`}
                      description="این کاربر از اعضای کلاس حذف می‌شود و با کلیک دوباره روی لینک دعوت می‌تواند عضو شود. مطمئن هستید؟"
                      confirmLabel="بله، حذف شود"
                      onConfirm={() => handleRemoveMember(m)}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`حذف ${m.user.firstName} ${m.user.lastName} از کلاس`}
                        title="حذف از کلاس"
                      >
                        <UserMinus className="size-4" />
                      </Button>
                    </ConfirmDelete>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <Button
              variant="outline"
              onClick={() => setMembersClass(null)}
              className="rounded-xl"
            >
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* ————— دیالوگ تکالیف کلاس: ایجاد + لیست تکالیف + ارسال‌های اخیر ————— */}
      <Dialog
        open={!!assignmentsClass}
        onOpenChange={(open) => !open && setAssignmentsClass(null)}
      >
        <DialogContent expandable dir="rtl" className="max-h-[88vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              تکالیف کلاس «{assignmentsClass?.title}»
            </DialogTitle>
          </DialogHeader>

          {/* ————— فرم ایجاد/ویرایش تکلیف ————— */}
          <div
            data-assignment-form
            className="rounded-xl border border-border bg-foreground/[0.02] p-3.5 dark:bg-white/[0.02]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <ClipboardList className="size-4 text-cyan-600 dark:text-cyan-300" />
                {assignmentForm?.id ? "ویرایش تکلیف" : "ایجاد تکلیف"}
              </p>
              {!assignmentForm ? (
                <Button
                  size="sm"
                  onClick={startCreateAssignment}
                  className="h-8 rounded-lg bg-gradient-to-l from-cyan-500 to-teal-600 px-3 text-[0.65rem] font-black text-white hover:opacity-90"
                >
                  <Plus className="size-3.5" />
                  تکلیف جدید
                </Button>
              ) : null}
            </div>

            {assignmentForm ? (
              <div className="mt-3 grid gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="a-title">عنوان تکلیف *</Label>
                  <MathTextInput
                    id="a-title"
                    preview={false}
                    value={assignmentForm.title}
                    onChange={(v) =>
                      setAssignmentForm((prev) =>
                        prev ? { ...prev, title: v } : prev
                      )
                    }
                    placeholder="مثلاً: حل تمرین‌های فصل ۳"
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="a-desc">توضیحات</Label>
                  {/* توضیحات تکلیف — ویرایشگر متن کلاسیک */}
                  <RichTextField
                    id="a-desc"
                    value={assignmentForm.description}
                    onChange={(v) =>
                      setAssignmentForm((prev) =>
                        prev ? { ...prev, description: v } : prev
                      )
                    }
                    placeholder="شرح تکلیف، سوالات یا راهنمای تحویل..."
                    minHeight={180}
                    maxChars={2000}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="a-due">مهلت تحویل (اختیاری)</Label>
                    <JalaliDateField
                      id="a-due"
                      value={assignmentForm.dueDate}
                      onChange={(v) =>
                        setAssignmentForm((prev) =>
                          prev ? { ...prev, dueDate: v } : prev
                        )
                      }
                      clearable
                      ariaLabel="انتخاب مهلت تحویل تکلیف"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="a-file">
                      پیوست‌ها (تصویر/PDF/ویدئو — چندتایی، اختیاری)
                    </Label>
                    <input
                      ref={fileInputRef}
                      id="a-file"
                      type="file"
                      multiple
                      className="hidden"
                      accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.pdf,.mp4,.webm,.ogv,.ogg,.mov,.m4v,.mkv"
                      onChange={(e) => {
                        addAssignmentUploads(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    {/* فهرست فایل‌های پیوست — هر فایل با آیکون − قابل حذف است */}
                    {assignmentFiles.length > 0 ? (
                      <ul className="space-y-1.5">
                        {assignmentFiles.map((f, i) => (
                          <li
                            key={`${f.name}-${i}`}
                            className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5"
                          >
                            {f.file ? (
                              <Paperclip className="size-3.5 shrink-0 text-cyan-600 dark:text-cyan-300" />
                            ) : (
                              <Link2 className="size-3.5 shrink-0 text-violet-600 dark:text-violet-300" />
                            )}
                            {f.url ? (
                              <a
                                href={f.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-w-0 flex-1 truncate text-xs font-bold text-foreground underline-offset-4 hover:underline"
                                title={f.name}
                              >
                                {f.name}
                              </a>
                            ) : (
                              <span
                                className="min-w-0 flex-1 truncate text-xs font-bold text-foreground"
                                title={f.name}
                              >
                                {f.name}
                              </span>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setAssignmentFiles((prev) =>
                                  prev.filter((_, j) => j !== i)
                                )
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
                    ) : (
                      <p className="text-[0.65rem] leading-4 text-muted-foreground">
                        هنوز پیوستی نیست — با + فایل اضافه کنید یا لینک فایل را وارد کنید.
                      </p>
                    )}
                    {/* + افزودن: آپلود فایل یا لینک */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-8 rounded-lg px-3 text-[0.68rem] font-black"
                      >
                        <Plus className="size-3.5" />
                        فایل جدید
                      </Button>
                      <GalleryPickerButton
                        onPick={(file) => {
                          setAssignmentFiles((prev) => [
                            ...prev,
                            {
                              url: file.url,
                              name: file.originalName || file.name || file.url,
                            },
                          ]);
                          toast.success("فایل از گالری به پیوست‌ها اضافه شد");
                        }}
                        categories={["image", "video", "document", "archive", "audio"]}
                        label="از گالری"
                        className="h-8 rounded-lg px-3 text-[0.68rem] font-black"
                      />
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Input
                          value={assignmentLink}
                          onChange={(e) => setAssignmentLink(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addAssignmentLink();
                            }
                          }}
                          placeholder="لینک فایل (http…)"
                          dir="ltr"
                          className="h-8 min-w-0 rounded-lg text-[0.68rem]"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={addAssignmentLink}
                          className="h-8 shrink-0 rounded-lg px-3 text-[0.68rem] font-black"
                        >
                          <Plus className="size-3.5" />
                          لینک
                        </Button>
                      </div>
                    </div>
                    <p className="text-[0.65rem] leading-4 text-muted-foreground">
                      تصویر/PDF حداکثر ۲۰MB — ویدئو حداکثر ۲۵۶MB — تا ۱۰ فایل
                    </p>
                  </div>
                </div>
                {assignmentPct !== null ? (
                  <UploadProgressBar
                    percent={assignmentPct}
                    label="در حال ارسال تکلیف و پیوست‌ها…"
                  />
                ) : null}
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => void handleAssignmentSave()}
                    disabled={assignmentSaving}
                    className="h-9 rounded-xl bg-gradient-to-l from-cyan-500 to-teal-600 px-5 text-xs font-black text-white hover:opacity-90"
                  >
                    {assignmentSaving ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    {assignmentForm.id ? "ذخیره تغییرات" : "ایجاد تکلیف"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setAssignmentForm(null)}
                    disabled={assignmentSaving}
                    className="rounded-xl"
                  >
                    انصراف
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {assignmentsLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-foreground/15 py-10 text-sm font-bold text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              در حال دریافت تکالیف...
            </div>
          ) : (
            <>
              {/* ————— لیست تکالیف کلاس ————— */}
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
                  <ClipboardList className="size-3.5 text-cyan-600 dark:text-cyan-300" />
                  تکالیف کلاس
                  <span className="rounded-full border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                    {faDigits(assignments?.length ?? 0)}
                  </span>
                </p>
                {!assignments || assignments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-foreground/15 px-3.5 py-6 text-center text-xs font-bold text-muted-foreground">
                    هنوز تکلیفی ساخته نشده — با دکمه «تکلیف جدید» اولین تکلیف را بسازید.
                  </p>
                ) : (
                  <ul className="max-h-[30rem] space-y-2 overflow-y-auto pe-1">
                    {assignments.map((a) => (
                      <li
                        key={a.id}
                        className="rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-foreground">
                              <MathText as="span" value={a.title} />
                            </p>
                            {a.description ? (
                              /* پیش‌نمایش توضیح تکلیف — استخراج متن ساده از HTML غنی */
                              <MathText as="p" value={richTextPreview(a.description)} className="mt-0.5 line-clamp-2 text-[0.7rem] leading-5 text-muted-foreground" />
                            ) : null}
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.65rem] font-semibold text-muted-foreground">
                              {a.dueDate ? (
                                <span className="flex items-center gap-1">
                                  مهلت: {faDate(a.dueDate)}
                                </span>
                              ) : null}
                              {(a.files ?? []).length > 0 ? (
                                a.files.map((f) => (
                                  <a
                                    key={f.url}
                                    href={f.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex max-w-[10rem] items-center gap-1 truncate text-cyan-700 underline-offset-4 hover:underline dark:text-cyan-300"
                                    title={f.name}
                                  >
                                    <Paperclip className="size-3 shrink-0" />
                                    <span className="truncate">{f.name}</span>
                                  </a>
                                ))
                              ) : null}
                              <span>
                                ایجاد: {faDate(a.createdAt)}
                              </span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className="flex items-center gap-1 rounded-full border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-black tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]"
                              title="تعداد ارسال‌های دانش‌آموزان"
                            >
                              {faDigits(a._count.submissions)} ارسال
                            </span>
                            {/* ارسال‌های این تکلیف — باز/بسته با چشم */}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setExpandedAssignmentId((prev) =>
                                  prev === a.id ? null : a.id
                                )
                              }
                              aria-label={`ارسال‌های تکلیف ${a.title}`}
                              aria-expanded={expandedAssignmentId === a.id}
                              title="ارسال‌های دانش‌آموزان برای این تکلیف"
                              className={cn(
                                "size-8",
                                expandedAssignmentId === a.id &&
                                  "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                              )}
                            >
                              <Eye className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => startEditAssignment(a)}
                              aria-label={`ویرایش تکلیف ${a.title}`}
                              title="ویرایش"
                              className="size-8"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <ConfirmDelete
                              title={`حذف تکلیف «${a.title}»`}
                              description="این تکلیف و همه‌ی ارسال‌های دانش‌آموزان برای آن حذف می‌شود. مطمئن هستید؟"
                              onConfirm={() => handleAssignmentDelete(a)}
                            >
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                aria-label={`حذف تکلیف ${a.title}`}
                                title="حذف"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </ConfirmDelete>
                          </div>
                        </div>

                        {/* ————— ارسال‌های این تکلیف (بازشونده با چشم) ————— */}
                        {expandedAssignmentId === a.id ? (
                          <div className="mt-2.5 space-y-2 border-t border-foreground/[0.07] pt-2.5">
                            <p className="text-[0.65rem] font-black text-muted-foreground">
                              ارسال‌های دانش‌آموزان (به ترتیب تاریخ)
                            </p>
                            {!submissions ||
                            submissions.filter((s) => s.assignmentId === a.id)
                              .length === 0 ? (
                              <p className="rounded-lg border border-dashed border-foreground/15 px-3 py-4 text-center text-[0.7rem] font-bold text-muted-foreground">
                                هنوز ارسالی برای این تکلیف ثبت نشده است.
                              </p>
                            ) : (
                              <ul className="space-y-2">
                                {submissions
                                  .filter((s) => s.assignmentId === a.id)
                                  .map((s) => (
                                      <li
                                        key={s.id}
                                        className="rounded-xl border border-border bg-foreground/[0.02] p-3 dark:bg-white/[0.02]"
                                      >
                                        <div className="flex items-start gap-2.5">
                                          <span
                                            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-sm font-black text-teal-950"
                                            aria-hidden
                                          >
                                            {s.user.firstName.charAt(0)}
                                          </span>
                                          <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                              <p className="truncate text-sm font-bold text-foreground">
                                                {s.user.firstName} {s.user.lastName}
                                              </p>
                                              <span
                                                className={cn(
                                                  "rounded-full border px-2 py-0.5 text-[0.6rem] font-black",
                                                  SUBMISSION_STATUS_META[s.status].badge
                                                )}
                                              >
                                                {SUBMISSION_STATUS_META[s.status].label}
                                              </span>
                                            </div>
                                            <p className="truncate text-[0.65rem] text-muted-foreground">
                                              <span dir="ltr">{faDigits(s.user.phone)}</span>
                                              <span className="mx-1.5" aria-hidden>·</span>
                                              ارسال: {faDate(s.createdAt)}
                                            </p>
                                            {s.note ? (
                                              <MathText as="p" value={s.note} className="mt-1 rounded-lg bg-foreground/[0.04] px-2 py-1 text-[0.65rem] leading-5 text-muted-foreground dark:bg-white/[0.04]" />
                                            ) : null}
                                          </div>
                                          {(s.files ?? []).length > 0 ? (
                                            (s.files ?? []).map((f) => (
                                              <a
                                                key={f.url}
                                                href={f.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border text-cyan-700 transition-colors hover:bg-cyan-500/10 dark:text-cyan-300"
                                                aria-label={`مشاهده ${f.name}`}
                                                title={f.name}
                                              >
                                                <Paperclip className="size-3.5" />
                                              </a>
                                            ))
                                          ) : null}
                                        </div>
                                        {/* تغییر وضعیت — سه حالت: مشاهده نشده / تایید شد / رد شد */}
                                        <div className="mt-2 flex items-center gap-1.5 ps-11">
                                          <Button
                                            size="sm"
                                            variant={s.status === "approved" ? "default" : "outline"}
                                            disabled={statusUpdating === s.id || s.status === "approved"}
                                            onClick={() => void handleSubmissionStatus(s, "approved")}
                                            className="h-7 rounded-lg px-2.5 text-[0.65rem] font-black text-emerald-700 dark:text-emerald-300"
                                          >
                                            <CheckCircle2 className="size-3.5" />
                                            تایید
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant={s.status === "rejected" ? "destructive" : "outline"}
                                            disabled={statusUpdating === s.id || s.status === "rejected"}
                                            onClick={() => void handleSubmissionStatus(s, "rejected")}
                                            className="h-7 rounded-lg px-2.5 text-[0.65rem] font-black"
                                          >
                                            <XCircle className="size-3.5" />
                                            رد
                                          </Button>
                                          {s.status !== "unseen" ? (
                                            <Button
                                              size="sm"
                                              variant="ghost"
                                              disabled={statusUpdating === s.id}
                                              onClick={() => void handleSubmissionStatus(s, "unseen")}
                                              className="h-7 rounded-lg px-2.5 text-[0.65rem] font-black text-muted-foreground"
                                            >
                                              <Eye className="size-3.5" />
                                              بازنشانی (مشاهده نشده)
                                            </Button>
                                          ) : null}
                                          {statusUpdating === s.id ? (
                                            <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                                          ) : null}
                                        </div>
                                      </li>
                                    ))}
                              </ul>
                            )}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

            </>
          )}

          <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <Button
              variant="outline"
              onClick={() => setAssignmentsClass(null)}
              className="rounded-xl"
            >
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
