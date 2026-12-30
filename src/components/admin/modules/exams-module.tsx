"use client";
import { AnswerFileGallery } from "@/components/panel/exam-answer-files";
import { DEFAULT_EXAM_UPLOAD_LIMITS, MAX_EXAM_UPLOAD_MB, MAX_EXAM_UPLOAD_FILES, type AnswerFile, type ExamUploadLimits } from "@/lib/exam-attachments";
import { RichContent } from "@/components/rich/rich-content";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Copy,
  Globe,
  GraduationCap,
  GripVertical,
  ImageIcon,
  KeyRound,
  Layers,
  Library,
  Link as LinkIcon,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Timer,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadWithProgress } from "@/lib/upload-client";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { JalaliDateTimeField } from "@/components/admin/shared/jalali-datetime-field";
import { formatTehranJalali } from "@/lib/promo-banner";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ConfirmDelete } from "@/components/admin/shared/confirm-delete";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { ImageUrlField } from "@/components/admin/shared/image-url-field";
import { useUploadUrl } from "@/components/admin/shared/upload-url-context";
import { MathTextarea, MathTextInput } from "@/components/math/math-input";
import { RichTextField } from "@/components/rich/rich-text-field";
import { richTextPreview } from "@/lib/rich/rich-html";
import { MathText } from "@/components/math/math-text";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { PublishSwitch } from "@/components/admin/shared/publish-switch";
import {
  SortableRows,
  SortableTableRow,
} from "@/components/admin/shared/sortable-rows";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { btnGradient } from "@/components/admin/shared/styles";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import type { ExamAttempt, ExamCourseLinkInfo, ExamQuestion, ExamWithStats } from "../types";
import {
  ACCESS_TYPES,
  ACCESS_TYPE_LABELS,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  countBlanks,
  defaultsForType,
  gradeAttempt,
  parseJsonField,
  tableBlankKeys,
  type ExamAccessType,
  type GradingQuestion,
  type QuestionAnswer,
  type QuestionOptions,
  type QuestionType,
} from "@/lib/exam";
import { faDate, faDigits } from "@/lib/fa";

/* ————————————————— انواع داخلی ماژول ————————————————— */

/** فرم آزمون (رشته‌ای) */
interface ExamForm {
  title: string;
  description: string;
  accessType: ExamAccessType;
  courseId: string;
  /** پیوندهای چنددوره‌ای (accessType=course) — یک یا چند دوره/گروه زمانی */
  courseLinks: CourseLinkDraft[];
  classId: string;
  password: string;
  durationMinutes: string;
  maxAttempts: string;
  allowBack: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showReviewResult: boolean;
  published: boolean;
  /** زمان شروع زمان‌دار (ISO) — خالی یعنی فعال بلافاصله */
  startsAt: string;
  /** پایان بازه‌ی ورود (ISO) — خالی یعنی بدون محدودیت پایانی */
  endsAt: string;
  /** حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — ۰ یعنی بدون محدودیت */
  minSecondsPerQuestion: string;
  /** امکان «مرور دوباره از سوال اول» (پیش‌فرض فعال) */
  allowReviewRestart: boolean;
  /** آزمون اجباری — گذراندن آزمون در بازه‌ی زمانی مشخص‌شده الزامی است */
  mandatory: boolean;
}

/** پیوند دوره/گروه زمانی در فرم آزمون */
interface CourseLinkDraft {
  courseId: string;
  /** null = تمام فراگیران دوره؛ وگرنه فقط فراگیران همان گروه زمانی */
  groupId: string | null;
}

/** پیش‌نام آزمون برای انتخاب دوره */
interface CourseOption {
  id: string;
  title: string;
  /** online | inperson | hybrid — برای برچسب «حضوری/آنلاین» در انتخابگر */
  type?: string;
  /** گروه‌های زمان‌بندی دوره (بخش حضوری) */
  groups?: { id: string; title: string; schedule: string }[];
}

/** پیش‌نام آزمون برای انتخاب کلاس */
interface ClassOption {
  id: string;
  title: string;
}

/** سوال در حال ویرایش (options/answer ساختاریافته — نه JSON رشته) */
interface QuestionDraft {
  key: string;
  id?: string;
  type: QuestionType;
  text: string;
  image: string;
  video: string;
  points: string;
  options: QuestionOptions;
  answer: QuestionAnswer;
  /** true = تغییرات ذخیره‌نشده (دکمه‌ی ثبت لازم) — سوال جدید همیشه true است */
  dirty?: boolean;
}

let draftSeq = 0;
const nextDraftKey = () => `q-${++draftSeq}`;

function toFloat(v: string): number {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function draftFromQuestion(q: ExamQuestion): QuestionDraft {
  return {
    key: nextDraftKey(),
    id: q.id,
    type: (QUESTION_TYPES as readonly string[]).includes(q.type)
      ? (q.type as QuestionType)
      : "multiple_choice",
    text: q.text,
    image: q.image,
    video: q.video,
    points: String(q.points),
    options: parseJsonField<QuestionOptions>(q.options, {}),
    answer: parseJsonField<QuestionAnswer>(q.answer, {}),
    dirty: false,
  };
}

function draftToPayload(d: QuestionDraft) {
  return {
    id: d.id,
    type: d.type,
    text: d.text,
    image: d.image,
    video: d.video,
    points: toFloat(d.points),
    options: d.options,
    answer: d.answer,
  };
}

/** برچسب یک پیوند دوره/گروه زمانی برای نمایش در جدول آزمون‌ها */
function examLinkLabel(l: ExamCourseLinkInfo): string {
  return l.group ? `${l.course.title} — ${l.group.title}` : l.course.title;
}

/* ————————————————— نشان نوع دسترسی ————————————————— */

/** exported — در پنل استاد («ساخت آزمون») هم استفاده می‌شود */

const ACCESS_STYLES: Record<
  ExamAccessType,
  { icon: typeof Globe; className: string }
> = {
  course: {
    icon: GraduationCap,
    className:
      "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300",
  },
  open: {
    icon: Globe,
    className:
      "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300",
  },
  password: {
    icon: KeyRound,
    className:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
  },
  class: {
    icon: Users,
    className:
      "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
  },
};

export function AccessBadge({ type }: { type: string }) {
  const key = (ACCESS_TYPES as readonly string[]).includes(type)
    ? (type as ExamAccessType)
    : "open";
  const s = ACCESS_STYLES[key];
  return (
    <Badge
      variant="outline"
      className={cn("gap-1 whitespace-nowrap", s.className)}
    >
      <s.icon className="size-3" />
      {ACCESS_TYPE_LABELS[key]}
    </Badge>
  );
}

/* ————————————————— انتخابگر دوره‌های هدف (چندانتخابی + جستجو) ————————————————— */

/** برچسب نوع دوره برای نمایش در انتخابگر */
function courseTypeLabel(type?: string): string {
  if (type === "inperson") return "حضوری";
  if (type === "hybrid") return "ترکیبی";
  return "آنلاین";
}

/**
 * انتخاب چند دوره / گروه زمانی برای آزمون دوره‌ای — با جستجو.
 * «تمام دوره» = همه‌ی فراگیران دوره؛ انتخاب گروه زمانی = فقط فراگیران
 * همان گروه (دوره‌های حضوری/ترکیبی دارای گروه‌اند).
 */
function CourseMultiPicker({
  courses,
  value,
  onChange,
}: {
  courses: CourseOption[];
  value: CourseLinkDraft[];
  onChange: (next: CourseLinkDraft[]) => void;
}) {
  const [open, setOpen] = useState(false);

  const has = (courseId: string, groupId: string | null) =>
    value.some(
      (l) => l.courseId === courseId && (l.groupId ?? null) === groupId
    );
  const toggle = (courseId: string, groupId: string | null) => {
    onChange(
      has(courseId, groupId)
        ? value.filter(
            (l) =>
              !(
                l.courseId === courseId &&
                (l.groupId ?? null) === groupId
              )
          )
        : [...value, { courseId, groupId }]
    );
  };

  const courseTitle = (courseId: string) =>
    courses.find((c) => c.id === courseId)?.title ?? "دوره";
  const groupTitle = (courseId: string, groupId: string) =>
    courses
      .find((c) => c.id === courseId)
      ?.groups?.find((g) => g.id === groupId)?.title ?? "";

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls="exam-course-picker-list"
            className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-foreground/[0.14] bg-transparent px-3 text-sm transition-colors hover:border-teal-500/40 dark:border-white/[0.14]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <GraduationCap className="size-4 shrink-0 text-muted-foreground" />
              {value.length === 0 ? (
                <span className="truncate text-muted-foreground">
                  انتخاب دوره‌ها و گروه‌های زمانی…
                </span>
              ) : (
                <span className="truncate font-bold text-foreground">
                  {value.length === 1
                    ? courseTitle(value[0].courseId) +
                      (value[0].groupId
                        ? ` — ${groupTitle(value[0].courseId, value[0].groupId)}`
                        : "")
                    : `${faDigits(value.length)} دوره / گروه زمانی`}
                </span>
              )}
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-180"
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[var(--radix-popover-trigger-width)] rounded-xl p-0"
          align="start"
          dir="rtl"
        >
          <Command>
            <CommandInput placeholder="جستجوی نام دوره یا گروه زمانی…" />
            <CommandList id="exam-course-picker-list" className="max-h-72">
              <CommandEmpty>دوره‌ای یافت نشد.</CommandEmpty>
              {courses.map((c) => (
                <CommandGroup
                  key={c.id}
                  heading={`${c.title} · ${courseTypeLabel(c.type)}`}
                >
                  <CommandItem
                    value={`${c.title} تمام دوره همه فراگیران ${courseTypeLabel(c.type)}`}
                    onSelect={() => toggle(c.id, null)}
                    className="gap-2"
                  >
                    <Checkbox
                      checked={has(c.id, null)}
                      className="pointer-events-none"
                      aria-hidden
                    />
                    <span className="text-sm font-bold">تمام دوره (همه‌ی فراگیران)</span>
                  </CommandItem>
                  {(c.groups ?? []).map((g) => (
                    <CommandItem
                      key={g.id}
                      value={`${c.title} ${g.title} ${g.schedule} گروه زمانی`}
                      onSelect={() => toggle(c.id, g.id)}
                      className="gap-2"
                    >
                      <Checkbox
                        checked={has(c.id, g.id)}
                        className="pointer-events-none"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 text-xs leading-5">
                        <span className="font-bold">{g.title}</span>
                        {g.schedule ? (
                          <span className="text-muted-foreground">
                            {" "}
                            — {g.schedule}
                          </span>
                        ) : null}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* برچسب‌های انتخاب‌شده — با دکمه‌ی حذف */}
      {value.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((l) => {
            const label = l.groupId
              ? `${courseTitle(l.courseId)} — ${groupTitle(l.courseId, l.groupId)}`
              : courseTitle(l.courseId);
            return (
              <span
                key={`${l.courseId}:${l.groupId ?? "all"}`}
                className="flex items-center gap-1 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2 py-1 text-xs font-bold text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
              >
                {label}
                <button
                  type="button"
                  onClick={() => toggle(l.courseId, l.groupId)}
                  aria-label={`حذف ${label}`}
                  className="rounded-md p-0.5 transition-colors hover:bg-teal-500/20"
                >
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ————————————————— انتخابگر کلاس هدف (تکانتخابی + جستجو) ————————————————— */

/** انتخاب کلاس هدف آزمون کلاسی — با جستجو در عنوان کلاس */
function ClassSearchSelect({
  classes,
  value,
  onChange,
}: {
  classes: ClassOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = classes.find((c) => c.id === value) ?? null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls="exam-class-picker-list"
          className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-foreground/[0.14] bg-transparent px-3 text-sm transition-colors hover:border-teal-500/40 dark:border-white/[0.14]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Users className="size-4 shrink-0 text-muted-foreground" />
            {selected ? (
              <span className="truncate font-bold text-foreground">
                {selected.title}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">
                کلاسی انتخاب کنید…
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180"
            )}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] rounded-xl p-0"
        align="start"
        dir="rtl"
      >
        <Command>
          <CommandInput placeholder="جستجوی کلاس…" />
          <CommandList id="exam-class-picker-list" className="max-h-64">
            <CommandEmpty>کلاسی یافت نشد.</CommandEmpty>
            {classes.map((c) => (
              <CommandItem
                key={c.id}
                value={c.title}
                onSelect={() => {
                  onChange(c.id);
                  setOpen(false);
                }}
                className="gap-2"
              >
                <CheckCircle2
                  className={cn(
                    "size-4 shrink-0 text-teal-600 dark:text-teal-300",
                    value === c.id ? "opacity-100" : "opacity-0"
                  )}
                />
                <span className="text-sm font-bold">{c.title}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ————————————————— فیلد ویدئو (آدرس یا آپلود) ————————————————— */

const VIDEO_ACCEPT =
  "video/mp4,video/webm,video/ogg,video/quicktime,.mp4,.webm,.ogv,.mov";
const MAX_VIDEO_BYTES = 256 * 1024 * 1024;

function VideoUrlField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // آدرس آپلود از بافت — ادمین/استاد را از هم جدا می‌کند
  const uploadUrl = useUploadUrl();
  // «درج از گالری» فقط برای مدیر کل (نشست پنل مدیریت)
  const galleryEnabled = uploadUrl === "/api/admin/upload";

  async function handleUpload(file: File | undefined) {
    if (!file || uploading) return;
    if (file.size > MAX_VIDEO_BYTES) {
      toast.error("حجم ویدئو حداکثر ۲۵۶ مگابایت می‌تواند باشد.");
      return;
    }
    setUploading(true);
    setPct(0);
    try {
      const body = new FormData();
      body.append("file", file);
      // بدون kind=video درخشت با خطای «فرمت تصویر» رد می‌شد — پیش‌تر این
      // فیلد kind نمی‌فرستاد و آپلود mp4/webm ناموفق بود.
      body.append("kind", "video");
      body.append("section", "exams");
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

  /** درج ویدئو از گالری فایل‌های بارگذاری‌شده‌ی سایت */
  function pickFromGallery(file: { url: string; originalName?: string; name?: string }) {
    onChange(file.url);
    toast.success("ویدئو از گالری درج شد", {
      description: file.originalName || file.name || undefined,
    });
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
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="shrink-0 rounded-lg text-[0.7rem] font-bold"
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Plus className="size-3.5" />
          )}
          بارگذاری ویدئو
        </Button>
        {galleryEnabled ? (
          <GalleryPickerButton
            onPick={pickFromGallery}
            categories={["video"]}
            label="از گالری"
            disabled={uploading}
          />
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept={VIDEO_ACCEPT}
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
      {hint ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* ————————————————— ادیتور لیست رشته‌ای (گزینه/آیتم) ————————————————— */

function EditableList({
  label,
  items,
  onChange,
  addLabel,
  placeholder,
  min = 0,
  hint,
  rowExtra,
}: {
  label: string;
  items: string[];
  onChange: (next: string[]) => void;
  addLabel: string;
  placeholder?: string;
  min?: number;
  hint?: string;
  /** محتوای اضافی هر ردیف (مثل رادیو انتخاب گزینه‌ی صحیح) */
  rowExtra?: (index: number) => ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            {rowExtra ? rowExtra(i) : null}
            <MathTextInput
              value={item}
              onChange={(v) => {
                const next = [...items];
                next[i] = v;
                onChange(next);
              }}
              placeholder={placeholder}
              aria-label={`${label} — مورد ${faDigits(i + 1)}`}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={items.length <= min}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              aria-label={`حذف ${label} — مورد ${faDigits(i + 1)}`}
              className="shrink-0 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...items, ""])}
        className="rounded-lg text-[0.7rem] font-bold"
      >
        <Plus className="size-3.5" />
        {addLabel}
      </Button>
      {hint ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* ————————————————— ماژول اصلی ————————————————— */

export function ExamsModule() {
  const [exams, setExams] = useState<ExamWithStats[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<CourseOption[] | null>(null);
  const [classes, setClasses] = useState<ClassOption[] | null>(null);

  // تب فعال: فهرست آزمون‌ها / بانک آزمون‌ها
  const [tab, setTab] = useState<"list" | "bank" | "settings">("list");

  // دیالوگ آزمون
  const [examDialogOpen, setExamDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ExamWithStats | null>(null);
  const [form, setForm] = useState<ExamForm | null>(null);
  const [saving, setSaving] = useState(false);

  // دیالوگ برگزاری دوباره (بانک آزمون‌ها)
  const [reholdExam, setReholdExam] = useState<ExamWithStats | null>(null);
  const [reholdTarget, setReholdTarget] = useState<string>("all");
  const [reholdEndsAt, setReholdEndsAt] = useState("");
  const [reholding, setReholding] = useState(false);

  // ادیتور سوالات + پاسخ‌برگه‌ها
  const [questionsExam, setQuestionsExam] = useState<ExamWithStats | null>(
    null
  );
  const [attemptsExam, setAttemptsExam] = useState<ExamWithStats | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [examList, courseList, classList] = await Promise.all([
        apiFetch<ExamWithStats[]>("/api/admin/exams"),
        apiFetch<
          (CourseOption & {
            type?: string;
            groups?: { id: string; title: string; schedule: string }[];
          })[]
        >("/api/admin/courses"),
        apiFetch<ClassOption[]>("/api/admin/classes"),
      ]);
      setExams(examList);
      // گروه‌های زمان‌بندی و نوع دوره برای انتخابگر چنددوره‌ای نگه داشته می‌شوند
      setCourses(
        courseList.map((c) => ({
          id: c.id,
          title: c.title,
          type: c.type,
          groups: (c.groups ?? []).map((g) => ({
            id: g.id,
            title: g.title,
            schedule: g.schedule,
          })),
        }))
      );
      setClasses(classList.map((c) => ({ id: c.id, title: c.title })));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ————— ایجاد / ویرایش ————— */

  function openCreate() {
    setEditing(null);
    setForm({
      title: "",
      description: "",
      accessType: "open",
      courseId: "",
      courseLinks: [],
      classId: "",
      password: "",
      durationMinutes: "0",
      maxAttempts: "1",
      allowBack: true,
      shuffleQuestions: false,
      shuffleOptions: false,
      showReviewResult: true,
      published: true,
      startsAt: "",
      endsAt: "",
      minSecondsPerQuestion: "5",
      allowReviewRestart: true,
      mandatory: false,
    });
    setExamDialogOpen(true);
  }

  function openEdit(exam: ExamWithStats) {
    setEditing(exam);
    // پیوندهای چنددوره‌ای — آزمون قدیمیِ تک‌دوره با همان courseId مقداردهی می‌شود
    const links: CourseLinkDraft[] =
      exam.courseLinks && exam.courseLinks.length > 0
        ? exam.courseLinks.map((l) => ({
            courseId: l.courseId,
            groupId: l.groupId,
          }))
        : exam.courseId && exam.accessType === "course"
          ? [{ courseId: exam.courseId, groupId: null }]
          : [];
    setForm({
      title: exam.title,
      description: exam.description,
      accessType: (exam.accessType as ExamAccessType) ?? "open",
      courseId: exam.courseId ?? "",
      courseLinks: links,
      classId: exam.classId ?? "",
      password: exam.password ?? "",
      durationMinutes: String(exam.durationMinutes ?? 0),
      maxAttempts: String(exam.maxAttempts ?? 1),
      allowBack: exam.allowBack ?? true,
      shuffleQuestions: exam.shuffleQuestions ?? false,
      shuffleOptions: exam.shuffleOptions ?? false,
      showReviewResult: exam.showReviewResult ?? true,
      published: exam.published,
      // تاریخ از API به‌صورت رشته‌ی ISO می‌رسد — new Date هر دو حالت را می‌پذیرد
      startsAt: exam.startsAt
        ? new Date(exam.startsAt as unknown as string | Date).toISOString()
        : "",
      endsAt: exam.endsAt
        ? new Date(exam.endsAt as unknown as string | Date).toISOString()
        : "",
      minSecondsPerQuestion: String(exam.minSecondsPerQuestion ?? 5),
      allowReviewRestart: exam.allowReviewRestart ?? true,
      mandatory: exam.mandatory ?? false,
    });
    setExamDialogOpen(true);
  }

  const set = <K extends keyof ExamForm>(key: K, value: ExamForm[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  // قفل ویرایش حین برگزاری — کاربرانی همین حالا در حال پاسخ‌دهی‌اند؛
  // فقط تغییر «وضعیت انتشار» مجاز است (سرور نیز همین را اعمال می‌کند)
  const editLocked = !!editing && (editing._activeAttempts ?? 0) > 0;

  async function handleSaveExam() {
    if (!form) return;
    if (form.title.trim().length < 2) {
      toast.error("عنوان آزمون حداقل ۲ نویسه است.");
      return;
    }
    if (form.accessType === "course" && form.courseLinks.length === 0) {
      toast.error("حداقل یک دوره (یا گروه زمانی) برای آزمون دوره انتخاب کنید.");
      return;
    }
    if (form.accessType === "class" && !form.classId) {
      toast.error("آزمون کلاس باید به یک کلاس متصل باشد.");
      return;
    }
    if (form.mandatory && !form.endsAt) {
      toast.error("برای آزمون اجباری، تاریخ و ساعت پایان را تعیین کنید.");
      return;
    }
    if (form.accessType === "password" && form.password.trim().length < 3) {
      toast.error("رمز آزمون رمزدار حداقل ۳ نویسه است.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: form.title,
        description: form.description,
        accessType: form.accessType,
        courseId:
          form.accessType === "course"
            ? form.courseLinks[0]?.courseId ?? ""
            : "",
        courses: form.courseLinks,
        classId: form.classId,
        password: form.password,
        durationMinutes: form.durationMinutes,
        maxAttempts: form.maxAttempts,
        allowBack: form.allowBack,
        shuffleQuestions: form.shuffleQuestions,
        shuffleOptions: form.shuffleOptions,
        showReviewResult: form.showReviewResult,
        published: form.published,
        startsAt: form.startsAt,
        endsAt: form.endsAt,
        minSecondsPerQuestion: form.minSecondsPerQuestion,
        allowReviewRestart: form.allowReviewRestart,
        mandatory: form.mandatory,
      };
      if (editing) {
        await apiFetch(`/api/admin/exams/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast.success("آزمون ویرایش شد.");
      } else {
        await apiFetch("/api/admin/exams", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast.success("آزمون ایجاد شد؛ حالا سوالات آن را اضافه کنید.");
      }
      setExamDialogOpen(false);
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  /** تغییر وضعیت انتشار از کلید جدول — بدنه‌ی کامل آزمون بازسازی می‌شود */
  async function handleTogglePublished(
    exam: ExamWithStats,
    next: boolean
  ): Promise<void> {
    try {
      await apiFetch(`/api/admin/exams/${exam.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: exam.title,
          description: exam.description,
          accessType: exam.accessType,
          courseId: exam.courseId ?? "",
          // پیوندهای چنددوره‌ای باید در سوییچ انتشار حفظ شوند (PATCH بازنویسی کامل است)
          courses:
            exam.courseLinks && exam.courseLinks.length > 0
              ? exam.courseLinks.map((l) => ({
                  courseId: l.courseId,
                  groupId: l.groupId,
                }))
              : [],
          classId: exam.classId ?? "",
          password: exam.password ?? "",
          durationMinutes: exam.durationMinutes,
          allowBack: exam.allowBack ?? true,
          maxAttempts: exam.maxAttempts,
          shuffleQuestions: exam.shuffleQuestions ?? false,
          shuffleOptions: exam.shuffleOptions ?? false,
          showReviewResult: exam.showReviewResult ?? true,
          published: next,
          // زمان‌بندی شروع باید در سوییچ انتشار حفظ شود (PATCH بازنویسی کامل است)
          startsAt: exam.startsAt
            ? new Date(exam.startsAt as unknown as string | Date).toISOString()
            : "",
          endsAt: exam.endsAt
            ? new Date(exam.endsAt as unknown as string | Date).toISOString()
            : "",
          minSecondsPerQuestion: exam.minSecondsPerQuestion ?? 5,
          allowReviewRestart: exam.allowReviewRestart ?? true,
          mandatory: exam.mandatory ?? false,
        }),
      });
      setExams(
        (prev) =>
          prev?.map((e) => (e.id === exam.id ? { ...e, published: next } : e)) ??
          null
      );
      toast.success(next ? "آزمون منتشر شد." : "آزمون به پیش‌نویس برگشت.");
    } catch (error) {
      toastApiError(error);
    }
  }

  async function handleDelete(exam: ExamWithStats): Promise<void> {
    try {
      await apiFetch(`/api/admin/exams/${exam.id}`, { method: "DELETE" });
      setExams((prev) => prev?.filter((e) => e.id !== exam.id) ?? null);
      toast.success("آزمون حذف شد.");
    } catch (error) {
      toastApiError(error);
    }
  }

  /* ————— بانک آزمون‌ها: برگزاری دوباره ————— */

  /** باز کردن دیالوگ برگزاری دوباره — پیش‌فرض همان کلاس آزمون بانکی */
  function openRehold(exam: ExamWithStats) {
    setReholdTarget(exam.classId ?? "all");
    setReholdEndsAt("");
    setReholdExam(exam);
  }

  async function handleRehold() {
    if (!reholdExam) return;
    if (reholdExam.mandatory && !reholdEndsAt) {
      toast.error("زمان پایان برگزاری جدید را تعیین کنید.");
      return;
    }
    setReholding(true);
    try {
      await apiFetch(`/api/admin/exams/${reholdExam.id}/rehold`, {
        method: "POST",
        body: JSON.stringify({
          classId: reholdTarget === "all" ? "" : reholdTarget,
          endsAt: reholdExam.mandatory ? reholdEndsAt : undefined,
        }),
      });
      toast.success(
        reholdTarget === "all"
          ? "برگزاری تازه برای همه‌ی کاربران ساخته شد."
          : "برگزاری تازه برای کلاس انتخاب‌شده ساخته شد."
      );
      setReholdExam(null);
      setTab("list");
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setReholding(false);
    }
  }

  /* ————— جابه‌جایی با کشیدن و رها کردن ————— */

  /** ذخیره‌ی ترتیب جدید آزمون‌ها — به‌روی کور محلی، در خطا بازگشت */
  async function handleReorder(orderedIds: string[]): Promise<void> {
    const prev = exams;
    if (!prev) return;
    const byId = new Map(prev.map((e) => [e.id, e]));
    const next = orderedIds
      .map((id) => byId.get(id))
      .filter((e): e is ExamWithStats => e !== undefined);
    setExams(next);
    try {
      await apiFetch("/api/admin/exams/reorder", {
        method: "POST",
        body: JSON.stringify({ ids: orderedIds }),
      });
      toast.success("ترتیب آزمون‌ها ذخیره شد.");
    } catch (error) {
      toastApiError(error);
      setExams(prev);
    }
  }

  /* ————— رندر ————— */

  // آزمون‌های بانک (اصلی) — برگزاری‌های دوباره (isBankCopy) در بانک فهرست نمی‌شوند
  const bankItems = (exams ?? []).filter((e) => !e.isBankCopy);

  /** شمار برگزاری‌های هر آزمون بانکی = خود آزمون + دفعات برگزاری دوباره */
  const holdingsCount = (item: ExamWithStats) =>
    1 + (exams ?? []).filter((e) => e.bankOriginId === item.id).length;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="آزمون‌ها"
        description="ایجاد آزمون دوره‌ای (ویژه اعضای دوره)، کلاسی (ویژه اعضای کلاس)، آزاد و رمزدار؛ با هشت نوع سوال، تصویر و ویدئو و بانک آزمون‌ها برای برگزاری دوباره."
      >
        <Button
          type="button"
          onClick={openCreate}
          className={cn("rounded-xl", btnGradient)}
        >
          <Plus className="size-4" />
          آزمون جدید
        </Button>
      </ModuleHeader>

      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as "list" | "bank" | "settings")}
        dir="rtl"
        className="gap-4"
      >
        <TabsList className="glass h-auto w-full flex-wrap justify-start gap-1 rounded-2xl p-1.5 sm:w-auto">
          <TabsTrigger
            value="list"
            className="flex-none gap-2 rounded-xl px-3.5 py-2 text-xs font-bold"
          >
            <ClipboardCheck className="size-4 shrink-0 text-teal-600 dark:text-teal-300" />
            آزمون‌ها
          </TabsTrigger>
          <TabsTrigger
            value="bank"
            className="flex-none gap-2 rounded-xl px-3.5 py-2 text-xs font-bold"
          >
            <Library className="size-4 shrink-0 text-rose-600 dark:text-rose-300" />
            بانک آزمون‌ها
          </TabsTrigger>
          <TabsTrigger value="settings" className="flex-none gap-2 rounded-xl px-3.5 py-2 text-xs font-bold">تنظیمات</TabsTrigger>
        </TabsList>

        {/* — تب «آزمون‌ها»: برگزاری‌های فعال (اصلی + برگزاری دوباره) — */}
        <TabsContent value="list" className="mt-1 space-y-0">
      {loading ? (
        <TableSkeleton cols={8} />
      ) : !exams || exams.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="هنوز آزمونی ساخته نشده است"
          description="با دکمه‌ی «آزمون جدید» اولین آزمون (دوره‌ای، کلاسی، آزاد یا رمزدار) را بسازید؛ سپس سوالات آن را اضافه کنید. هر آزمون به‌صورت خودکار در بانک آزمون‌ها ذخیره می‌شود."
        >
          <Button
            type="button"
            onClick={openCreate}
            className={cn("rounded-xl", btnGradient)}
          >
            <Plus className="size-4" />
            آزمون جدید
          </Button>
        </EmptyState>
      ) : (
        <SortableRows
          ids={exams.map((e) => e.id)}
          onReorder={(ids) => void handleReorder(ids)}
        >
          <div className="glass overflow-hidden rounded-2xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <span className="sr-only">تغییر ترتیب</span>
                  </TableHead>
                  <TableHead>عنوان</TableHead>
                <TableHead>نوع دسترسی</TableHead>
                <TableHead>دوره / کلاس</TableHead>
                <TableHead>سوالات</TableHead>
                <TableHead>پاسخ‌برگه‌ها</TableHead>
                <TableHead>در حال آزمون</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead className="text-left">عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {exams.map((exam) => (
                <SortableTableRow key={exam.id} id={exam.id}>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-1.5 font-bold text-foreground">
                        <MathText as="span" value={exam.title} />
                        {exam.isBankCopy ? (
                          <Badge
                            variant="outline"
                            className="gap-1 whitespace-nowrap border-rose-500/30 bg-rose-500/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                          >
                            <Repeat className="size-3" />
                            برگزاری دوباره
                          </Badge>
                        ) : null}
                      </span>
                      {exam.durationMinutes > 0 ? (
                        <span className="flex items-center gap-1 text-[0.65rem] text-muted-foreground">
                          <Timer className="size-3" />
                          {faDigits(exam.durationMinutes)} دقیقه
                        </span>
                      ) : null}
                      {exam.startsAt &&
                      new Date(exam.startsAt as unknown as string | Date).getTime() >
                        Date.now() ? (
                        <span className="flex items-center gap-1 text-[0.65rem] font-bold text-amber-600 dark:text-amber-300">
                          <CalendarClock className="size-3" />
                          شروع زمان‌دار: {formatTehranJalali(new Date(exam.startsAt as unknown as string | Date))}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <AccessBadge type={exam.accessType} />
                  </TableCell>
                  <TableCell>
                    {exam.courseLinks && exam.courseLinks.length > 0 ? (
                      <span className="flex max-w-56 flex-col items-start gap-1 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <LinkIcon className="size-3.5 shrink-0" />
                          {exam.courseLinks.length === 1 ? (
                            examLinkLabel(exam.courseLinks[0])
                          ) : (
                            <span className="font-bold text-foreground">
                              {faDigits(exam.courseLinks.length)} دوره / گروه
                            </span>
                          )}
                        </span>
                        {exam.courseLinks.length > 1 ? (
                          <span className="text-[0.65rem] leading-4">
                            {exam.courseLinks.map(examLinkLabel).join("، ")}
                          </span>
                        ) : null}
                      </span>
                    ) : exam.course?.title ? (
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <LinkIcon className="size-3.5" />
                        {exam.course.title}
                      </span>
                    ) : exam.class?.title ? (
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Users className="size-3.5" />
                        {exam.class.title}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="font-bold tabular-nums text-foreground">
                      {faDigits(exam._count?.questions ?? 0)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="font-bold tabular-nums text-foreground">
                      {faDigits(exam._count?.attempts ?? 0)}
                    </span>
                  </TableCell>
                  {/* شمار کاربران «در حال انجام آزمون» — پاسخ‌برگه‌های زنده؛
                      وجود کاربر فعال یعنی ویرایش سوالات/تنظیمات قفل است */}
                  <TableCell>
                    {(exam._activeAttempts ?? 0) > 0 ? (
                      <span
                        className="flex items-center gap-1.5 text-sm font-black tabular-nums text-teal-600 dark:text-teal-300"
                        title="کاربران در حال انجام این آزمون — تا پایان برگزاری، ویرایش سوالات و تنظیمات قفل است (فقط تغییر انتشار مجاز است)"
                      >
                        <Lock
                          className="size-3.5 shrink-0 text-amber-500 dark:text-amber-400"
                          aria-label="ویرایش قفل است"
                        />
                        <span
                          className="size-1.5 animate-pulse rounded-full bg-teal-500 dark:bg-teal-400"
                          aria-hidden
                        />
                        {faDigits(exam._activeAttempts ?? 0)}
                      </span>
                    ) : (
                      <span className="text-sm font-bold tabular-nums text-muted-foreground">
                        {faDigits(0)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <PublishSwitch
                      published={exam.published}
                      onToggle={(next) => handleTogglePublished(exam, next)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setQuestionsExam(exam)}
                        aria-label="سوالات این آزمون"
                        title="سوالات"
                        className="text-teal-600 hover:bg-teal-500/10 dark:text-teal-300"
                      >
                        <Layers className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setAttemptsExam(exam)}
                        aria-label="پاسخ‌برگه‌های این آزمون"
                        title="پاسخ‌برگه‌ها"
                        className="text-violet-600 hover:bg-violet-500/10 dark:text-violet-300"
                      >
                        <ClipboardList className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(exam)}
                        aria-label="ویرایش آزمون"
                        title="ویرایش"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <ConfirmDelete
                        title="حذف آزمون"
                        description={`آزمون «${exam.title}» همراه همه‌ی سوالات و پاسخ‌برگه‌های آن حذف می‌شود. مطمئن هستید؟`}
                        onConfirm={() => handleDelete(exam)}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="حذف آزمون"
                          title="حذف"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </ConfirmDelete>
                    </div>
                  </TableCell>
                </SortableTableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        </SortableRows>
      )}
        </TabsContent>

        {/* — تب «بانک آزمون‌ها»: هر آزمون فقط یک‌بار به‌صورت خودکار ذخیره می‌شود — */}
        <TabsContent value="bank" className="mt-1 space-y-0">
          {loading ? (
            <TableSkeleton cols={6} />
          ) : bankItems.length === 0 ? (
            <EmptyState
              icon={Library}
              title="بانک آزمون‌ها خالی است"
              description="هر آزمونی که می‌سازید به‌صورت خودکار یک‌بار در بانک ذخیره می‌شود؛ با دکمه‌ی «برگزاری دوباره» می‌توانید همان آزمون را برای همان کلاس یا کلاس دیگری دوباره برگزار کنید."
            >
              <Button
                type="button"
                onClick={openCreate}
                className={cn("rounded-xl", btnGradient)}
              >
                <Plus className="size-4" />
                آزمون جدید
              </Button>
            </EmptyState>
          ) : (
            <div className="glass overflow-hidden rounded-2xl">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>عنوان</TableHead>
                    <TableHead>نوع دسترسی</TableHead>
                    <TableHead>دوره / کلاس</TableHead>
                    <TableHead>سوالات</TableHead>
                    <TableHead>برگزاری‌ها</TableHead>
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bankItems.map((exam) => (
                    <TableRow key={exam.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-bold text-foreground">
                            <MathText as="span" value={exam.title} />
                          </span>
                          {exam.durationMinutes > 0 ? (
                            <span className="flex items-center gap-1 text-[0.65rem] text-muted-foreground">
                              <Timer className="size-3" />
                              {faDigits(exam.durationMinutes)} دقیقه
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <AccessBadge type={exam.accessType} />
                      </TableCell>
                      <TableCell>
                        {exam.courseLinks && exam.courseLinks.length > 0 ? (
                          <span className="flex max-w-56 flex-col items-start gap-1 text-sm text-muted-foreground">
                            <span className="flex items-center gap-1.5">
                              <LinkIcon className="size-3.5 shrink-0" />
                              {exam.courseLinks.length === 1 ? (
                                examLinkLabel(exam.courseLinks[0])
                              ) : (
                                <span className="font-bold text-foreground">
                                  {faDigits(exam.courseLinks.length)} دوره / گروه
                                </span>
                              )}
                            </span>
                            {exam.courseLinks.length > 1 ? (
                              <span className="text-[0.65rem] leading-4">
                                {exam.courseLinks.map(examLinkLabel).join("، ")}
                              </span>
                            ) : null}
                          </span>
                        ) : exam.course?.title ? (
                          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <LinkIcon className="size-3.5" />
                            {exam.course.title}
                          </span>
                        ) : exam.class?.title ? (
                          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <Users className="size-3.5" />
                            {exam.class.title}
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="font-bold tabular-nums text-foreground">
                          {faDigits(exam._count?.questions ?? 0)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="gap-1 whitespace-nowrap border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
                        >
                          <Repeat className="size-3" />
                          {faDigits(holdingsCount(exam))} برگزاری
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            onClick={() => openRehold(exam)}
                            className={cn("rounded-xl", btnGradient)}
                          >
                            <Repeat className="size-4" />
                            برگزاری دوباره
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => openEdit(exam)}
                            aria-label="ویرایش آزمون بانک"
                            title="ویرایش"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <ConfirmDelete
                            title="حذف آزمون از بانک"
                            description={`آزمون «${exam.title}» همراه همه‌ی سوالات و پاسخ‌برگه‌های آن حذف می‌شود؛ برگزاری‌های تازه‌ی ساخته‌شده از آن باقی می‌مانند. مطمئن هستید؟`}
                            onConfirm={() => handleDelete(exam)}
                          >
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="حذف آزمون بانک"
                              title="حذف"
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </ConfirmDelete>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
        <TabsContent value="settings" className="mt-1"><ExamUploadSettings /></TabsContent>
      </Tabs>

      {/* ————— دیالوگ ایجاد/ویرایش آزمون ————— */}
      <Dialog open={examDialogOpen} onOpenChange={setExamDialogOpen}>
        <DialogContent expandable
          dir="rtl"
          className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-lg"
        >
          <DialogHeader className="text-right">
            <DialogTitle className="text-lg">
              {editing ? "ویرایش آزمون" : "آزمون جدید"}
            </DialogTitle>
            <DialogDescription>
              نوع دسترسی، رمز (برای آزمون رمزدار) و مدت زمان این‌جا تعیین می‌شود؛
              سوالات پس از ذخیره از دکمه‌ی لایه‌آیکون اضافه می‌شوند.
            </DialogDescription>
          </DialogHeader>

          {form ? (
            <div className="space-y-4">
              {/* بنر قفل ویرایش حین برگزاری + سوییچ انتشارِ همیشه فعال */}
              {editLocked ? (
                <div
                  className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 dark:border-amber-400/30 dark:bg-amber-400/10"
                  role="alert"
                >
                  <p className="flex items-start gap-2 text-xs font-black leading-5 text-amber-700 dark:text-amber-300">
                    <Lock className="size-4 shrink-0" />
                    هم‌اکنون {faDigits(editing?._activeAttempts ?? 0)} کاربر در
                    حال پاسخ‌دهی به این آزمون است؛ تا پایان برگزاری، ویرایش
                    تنظیمات و سوالات قفل است و فقط می‌توانید وضعیت انتشار را
                    تغییر دهید (قطع/وصل ورود کاربران تازه).
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <Label className="text-xs">وضعیت انتشار</Label>
                    <PublishSwitch
                      published={form.published}
                      onToggle={(next) => set("published", next)}
                    />
                  </div>
                </div>
              ) : null}
              <fieldset
                disabled={editLocked}
                className="space-y-4 disabled:opacity-60"
              >
              <div className="space-y-2">
                <Label htmlFor="exam-title">عنوان آزمون</Label>
                <MathTextInput
                  id="exam-title"
                  preview={false}
                  value={form.title}
                  onChange={(v) => set("title", v)}
                  placeholder="مثلاً: آزمون میان‌ترم طراحی وب"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="exam-desc">توضیح (اختیاری)</Label>
                <RichTextField
                  id="exam-desc"
                  value={form.description}
                  onChange={(v) => set("description", v)}
                  placeholder="توضیح کوتاه درباره‌ی آزمون؛ برای کاربران نمایش داده می‌شود."
                  minHeight={130}
                  maxChars={4000}
                />
              </div>

              <div className="space-y-2">
                <Label>نوع دسترسی</Label>
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                  {ACCESS_TYPES.map((type) => {
                    const s = ACCESS_STYLES[type];
                    const active = form.accessType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => {
                          set("accessType", type);
                          if (type !== "course") {
                            set("courseId", "");
                            set("courseLinks", []);
                          }
                          if (type !== "class") set("classId", "");
                          if (type !== "password") set("password", "");
                        }}
                        className={cn(
                          "flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-all",
                          active
                            ? "border-teal-500/50 bg-teal-500/[0.07] dark:border-teal-400/50 dark:bg-teal-400/[0.06]"
                            : "border-foreground/[0.12] bg-foreground/[0.02] hover:border-teal-500/30 dark:border-white/[0.12] dark:bg-white/[0.02]"
                        )}
                        aria-pressed={active}
                      >
                        <s.icon
                          className={cn(
                            "size-5",
                            active
                              ? "text-teal-600 dark:text-teal-300"
                              : "text-muted-foreground"
                          )}
                        />
                        <span className="text-xs font-black text-foreground">
                          {ACCESS_TYPE_LABELS[type]}
                        </span>
                        <span className="text-[0.6rem] leading-4 text-muted-foreground">
                          {type === "course"
                            ? "فراگیران دوره‌های انتخابی"
                            : type === "open"
                              ? "همه‌ی کاربران"
                              : type === "class"
                                ? "فقط اعضای همان کلاس"
                                : "با وارد کردن رمز"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.accessType === "course" ? (
                <div className="space-y-2">
                  <Label>دوره‌های هدف (چندانتخابی)</Label>
                  <CourseMultiPicker
                    courses={courses ?? []}
                    value={form.courseLinks}
                    onChange={(links) => {
                      set("courseLinks", links);
                      set("courseId", links[0]?.courseId ?? "");
                    }}
                  />
                  <p className="text-[0.7rem] leading-5 text-muted-foreground">
                    آزمون برای فراگیران دوره‌های انتخاب‌شده نمایش داده می‌شود؛ با
                    انتخاب «گروه زمانی» می‌توانید آزمون را فقط به فراگیران همان
                    گروه محدود کنید. با تایپ در کادر، دوره یا گروه زمانی موردنظر
                    را جستجو کنید.
                  </p>
                  {(courses ?? []).length === 0 ? (
                    <p className="text-[0.7rem] font-bold leading-5 text-amber-600 dark:text-amber-300">
                      هنوز دوره‌ای ساخته نشده است؛ از ماژول «دوره‌ها» اولین دوره
                      را بسازید.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {form.accessType === "class" ? (
                <div className="space-y-2">
                  <Label>کلاس هدف</Label>
                  <ClassSearchSelect
                    classes={classes ?? []}
                    value={form.classId}
                    onChange={(v) => set("classId", v)}
                  />
                  <p className="text-[0.7rem] leading-5 text-muted-foreground">
                    آزمون فقط برای اعضای همین کلاس در پنل کاربری نمایش داده
                    می‌شود؛ سایر کاربران آن را نمی‌بینند و نمی‌توانند باز کنند. با
                    تایپ در کادر، کلاس موردنظر را جستجو کنید.
                  </p>
                  {(classes ?? []).length === 0 ? (
                    <p className="text-[0.7rem] font-bold leading-5 text-amber-600 dark:text-amber-300">
                      هنوز کلاسی ساخته نشده است؛ از ماژول «کلاس‌ها» اولین کلاس
                      را بسازید.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {form.accessType === "password" ? (
                <div className="space-y-2">
                  <Label htmlFor="exam-password">رمز آزمون</Label>
                  <Input
                    id="exam-password"
                    value={form.password}
                    onChange={(e) => set("password", e.target.value)}
                    placeholder="رمزی که کاربران باید وارد کنند"
                    autoComplete="off"
                  />
                  <p className="text-[0.7rem] leading-5 text-muted-foreground">
                    همه‌ی کاربران آزمون را در لیست می‌بینند؛ شرکت‌کننده‌ها با
                    وارد کردن همین رمز وارد آزمون می‌شوند.
                  </p>
                </div>
              ) : null}

              <div className="grid grid-cols-2 items-end gap-3">
                <div className="space-y-2">
                  <Label htmlFor="exam-duration">مدت آزمون (دقیقه)</Label>
                  <Input
                    id="exam-duration"
                    type="number"
                    min={0}
                    value={form.durationMinutes}
                    onChange={(e) => set("durationMinutes", e.target.value)}
                    placeholder="۰"
                  />
                  <p className="text-[0.7rem] leading-5 text-muted-foreground">
                    صفر یعنی بدون محدودیت زمانی.
                  </p>
                </div>
                <div className={cn("space-y-2", editLocked && "hidden")}>
                  <Label>وضعیت انتشار</Label>
                  <div className="flex h-10 items-center">
                    <PublishSwitch
                      published={form.published}
                      onToggle={(next) => set("published", next)}
                    />
                  </div>
                </div>
              </div>

              {/* ————— بازه‌ی زمانی ورود به آزمون (شروع + پایان) ————— */}
              <div className="space-y-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="flex items-center gap-2">
                  <CalendarClock className="size-4 text-teal-600 dark:text-teal-300" />
                  <p className="text-xs font-black text-foreground">
                    بازه‌ی زمانی ورود به آزمون (اختیاری — به وقت تهران)
                  </p>
                </div>
                {/* زمان شروع زمان‌دار — با دکمه‌ی حذف، زمان‌بندی لغو و آزمون آنی فعال می‌شود */}
                <JalaliDateTimeField
                  id="exam-starts-at"
                  label="زمان شروع (خالی = فعال بلافاصله)"
                  value={form.startsAt}
                  onChange={(v) => set("startsAt", v)}
                  onClear={() => set("startsAt", "")}
                  clearLabel="لغو زمان شروع"
                />
                {/* پایان بازه‌ی ورود — خارج از بازه، شروع «نوبت جدید» ممکن نیست */}
                <JalaliDateTimeField
                  id="exam-ends-at"
                  label={form.mandatory ? "پایان آزمون (الزامی)" : "پایان بازه‌ی ورود (اختیاری)"}
                  value={form.endsAt}
                  onChange={(v) => set("endsAt", v)}
                  onClear={() => set("endsAt", "")}
                  clearLabel="لغو پایان بازه"
                />
                <p className="text-[0.7rem] leading-5 text-muted-foreground">
                  {form.mandatory
                    ? "در زمان پایان، برگه‌های باز با پاسخ‌های ذخیره‌شده بسته می‌شوند؛ حتی اگر از زمان شخصی دانشجو باقی مانده باشد."
                    : "بعد از پایان بازه، شروع نوبت جدید ممکن نیست؛ دانشجو می‌تواند برگهٔ باز را تا پایان زمان خودش ادامه دهد."}
                </p>
              </div>

              {/* سوییچ: آزمون اجباری — گذراندن آزمون در بازه‌ی زمانی الزامی است */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-mandatory" className="text-xs">
                    آزمون اجباری
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    روشن: کاربران آزمون دوره/کلاس باید آن را در بازه‌ی زمانی
                    مشخص‌شده بگذرانند؛ پس از پایان بازه، پاسخ‌برگه‌ی بازِ هر کاربر
                    بسته و تصحیح می‌شود و اگر حداقل یک سوال را پاسخ داده باشد
                    نمره‌اش ثبت می‌شود — وگرنه به‌جای نمره «مهلت پایان یافت»
                    می‌بیند. برای اجرای این قانون باید «پایان بازه‌ی ورود» تعیین
                    شده باشد.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-mandatory"
                    checked={form.mandatory}
                    onCheckedChange={(next) => set("mandatory", next)}
                    aria-label="آزمون اجباری"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.mandatory
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-muted-foreground"
                    )}
                  >
                    {form.mandatory ? "اجباری" : "اختیاری"}
                  </span>
                </div>
              </div>

              {/* حداقل زمان اجباری ماندن روی هر سوال */}
              <div className="space-y-2">
                <Label htmlFor="exam-min-seconds">
                  حداقل زمان ماندن روی هر سوال (ثانیه)
                </Label>
                <Input
                  id="exam-min-seconds"
                  type="number"
                  min={0}
                  max={3600}
                  step={1}
                  value={form.minSecondsPerQuestion}
                  onChange={(e) => set("minSecondsPerQuestion", e.target.value)}
                  placeholder="۵"
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  پیش‌فرض ۵ ثانیه؛ آزمون‌دهنده تا پایان شمارش معکوس روی دکمه‌ی
                  «سوال بعدی» باید روی همان سوال بماند. صفر یعنی بدون محدودیت.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="exam-max-attempts">حداکثر دفعات مجاز شرکت هر کاربر</Label>
                <Input id="exam-max-attempts" type="number" min={1} max={100} step={1} value={form.maxAttempts} onChange={(e) => set("maxAttempts", e.target.value)} />
                <p className="text-xs text-muted-foreground">پیش‌فرض یک بار؛ هر شروع آزمون یک نوبت محسوب می‌شود.</p>
              </div>
              {/* سوییچ: امکان بازگشت به سوالات قبلی هنگام آزمون */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-allow-back" className="text-xs">
                    بازگشت به سوالات قبلی
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    روشن: کاربر هنگام آزمون می‌تواند به سوالات قبلی برگردد و
                    پاسخ‌ها را ویرایش کند · خاموش: فقط حرکت رو به جلو و بدون
                    دسترسی به سوالات قبل.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-allow-back"
                    checked={form.allowBack}
                    onCheckedChange={(next) => set("allowBack", next)}
                    aria-label="بازگشت به سوالات قبلی"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.allowBack
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {form.allowBack ? "با بازگشت" : "بدون بازگشت"}
                  </span>
                </div>
              </div>
              {/* سوییچ: ترتیب تصادفی سوالات برای هر کاربر */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-shuffle-questions" className="text-xs">
                    ترتیب تصادفی سوالات
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    روشن: ترتیب نمایش سوالات برای هر کاربر جداگانه و تصادفی
                    است (در ادامه‌ی آزمون ثابت می‌ماند) · خاموش: همان ترتیب
                    لیست مدیریت.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-shuffle-questions"
                    checked={form.shuffleQuestions}
                    onCheckedChange={(next) => set("shuffleQuestions", next)}
                    aria-label="ترتیب تصادفی سوالات"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.shuffleQuestions
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-muted-foreground"
                    )}
                  >
                    {form.shuffleQuestions ? "تصادفی" : "ثابت"}
                  </span>
                </div>
              </div>
              {/* سوییچ: ترتیب تصادفی گزینه‌های چهارگزینه‌ای */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-shuffle-options" className="text-xs">
                    ترتیب تصادفی گزینه‌ها
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    روشن: گزینه‌های سوالات چهارگزینه‌ای برای هر کاربر به‌هم
                    می‌ریزد · پاسخ صحیح و تصحیح خودکار تغییری نمی‌کند.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-shuffle-options"
                    checked={form.shuffleOptions}
                    onCheckedChange={(next) => set("shuffleOptions", next)}
                    aria-label="ترتیب تصادفی گزینه‌ها"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.shuffleOptions
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-muted-foreground"
                    )}
                  >
                    {form.shuffleOptions ? "تصادفی" : "ثابت"}
                  </span>
                </div>
              </div>
              {/* سوییچ: امکان «مرور دوباره از سوال اول» در سوال آخر */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-review-restart" className="text-xs">
                    مرور دوباره از سوال اول
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    روشن (پیش‌فرض): با رسیدن به سوال آخر، دکمه‌ی «مرور دوباره از
                    سوال اول» نمایش داده می‌شود و آزمون‌دهنده می‌تواند پاسخ‌هایش
                    را از ابتدا بازبینی و اصلاح کند · خاموش: بدون امکان مرور مجدد.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-review-restart"
                    checked={form.allowReviewRestart}
                    onCheckedChange={(next) => set("allowReviewRestart", next)}
                    aria-label="مرور دوباره از سوال اول"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.allowReviewRestart
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {form.allowReviewRestart ? "فعال" : "غیرفعال"}
                  </span>
                </div>
              </div>
              {/* سوییچ: نمایش درست/نادرست در مرور پاسخ‌ها */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="min-w-0 space-y-0.5">
                  <Label htmlFor="exam-show-review" className="text-xs">
                    نمایش درست/نادرست در مرور پاسخ‌ها
                  </Label>
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    خاموش: در برگه‌ی مرور پس از ثبت، نشان «درست/نادرست» و نمره‌ی
                    هر سوال نمایش داده نمی‌شود (فقط پاسخ شما).
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <Switch
                    id="exam-show-review"
                    checked={form.showReviewResult}
                    onCheckedChange={(next) => set("showReviewResult", next)}
                    aria-label="نمایش درست یا نادرست در مرور پاسخ‌ها"
                  />
                  <span
                    className={cn(
                      "text-[0.6rem] font-black whitespace-nowrap",
                      form.showReviewResult
                        ? "text-teal-600 dark:text-teal-300"
                        : "text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {form.showReviewResult ? "نمایش" : "مخفی"}
                  </span>
                </div>
              </div>
              </fieldset>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              disabled={saving}
              onClick={handleSaveExam}
              className={cn("rounded-xl", btnGradient)}
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ClipboardCheck className="size-4" />
              )}
              {editing ? "ذخیره‌ی تغییرات" : "ایجاد آزمون"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setExamDialogOpen(false)}
              className="rounded-xl"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ————— دیالوگ برگزاری دوباره (بانک آزمون‌ها) ————— */}
      <Dialog
        open={!!reholdExam}
        onOpenChange={(open) => {
          if (!open) setReholdExam(null);
        }}
      >
        <DialogContent dir="rtl" className="rounded-2xl sm:max-w-md">
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Repeat className="size-5 text-teal-600 dark:text-teal-300" />
              برگزاری دوباره
            </DialogTitle>
            <DialogDescription className="leading-6">
              از آزمون «{reholdExam?.title}» با{" "}
              {faDigits(reholdExam?._count?.questions ?? 0)} سوال، برگزاری
              تازه‌ای با همان سوالات و پاسخ‌برگه‌های خالی ساخته می‌شود؛ آزمون
              اصلی بانک دست‌نخورده می‌ماند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {reholdExam?.mandatory && (
              <JalaliDateTimeField
                id="rehold-ends-at"
                label="پایان برگزاری جدید (الزامی، به وقت تهران)"
                value={reholdEndsAt}
                onChange={setReholdEndsAt}
                onClear={() => setReholdEndsAt("")}
                clearLabel="پاک کردن زمان پایان"
              />
            )}
            <Label>برگزاری برای</Label>
            <Select value={reholdTarget} onValueChange={setReholdTarget}>
              <SelectTrigger dir="rtl" className="w-full">
                <SelectValue placeholder="مخاطبان برگزاری..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه‌ی کاربران (آزمون آزاد)</SelectItem>
                {(classes ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[0.7rem] leading-5 text-muted-foreground">
              همان کلاس یا کلاس دیگری را انتخاب کنید؛ آزمون تازه فقط برای
              اعضای همان کلاس نمایش داده می‌شود (انتخاب «همه‌ی کاربران» =
              آزمون آزاد).
            </p>
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              disabled={reholding}
              onClick={() => void handleRehold()}
              className={cn("rounded-xl", btnGradient)}
            >
              {reholding ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Repeat className="size-4" />
              )}
              برگزاری دوباره
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={reholding}
              onClick={() => setReholdExam(null)}
              className="rounded-xl"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ————— ادیتور سوالات ————— */}
      {questionsExam ? (
        <QuestionsEditor
          exam={questionsExam}
          onClose={() => setQuestionsExam(null)}
          onChanged={load}
        />
      ) : null}

      {/* ————— پاسخ‌برگه‌ها / تصحیح ————— */}
      {attemptsExam ? (
        <AttemptsViewer
          exam={attemptsExam}
          onClose={() => setAttemptsExam(null)}
        />
      ) : null}
    </div>
  );
}

/* ————————————————— ادیتور سوالات آزمون ————————————————— */

/**
 * ادیتور سوالات — مشترک بین پنل مدیریت و پنل استاد («ساخت آزمون»).
 * apiBase مسیر ریشه‌ی API آزمون است:
 *   • پنل مدیریت → «/api/admin/exams» (پیش‌فرض)
 *   • پنل استاد  → «/api/teacher/exams»
 */
export function QuestionsEditor({
  exam,
  onClose,
  onChanged,
  apiBase = "/api/admin/exams",
}: {
  exam: ExamWithStats;
  onClose: () => void;
  onChanged: () => void;
  /** مسیر ریشه‌ی API آزمون (بدون اسلش پایانی) */
  apiBase?: string;
}) {
  const [drafts, setDraftsState] = useState<QuestionDraft[] | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [newType, setNewType] = useState<QuestionType>("multiple_choice");
  /** ذخیره‌ی گروهی (ثبت همه و بستن) */
  const [saving, setSaving] = useState(false);
  /** شمار کاربران «در حال پاسخ‌دهی» — قفل ویرایش حین برگزاری */
  const [liveCount, setLiveCount] = useState(0);
  /** کلید سوال‌هایی که ثبت لحظه‌ای‌شان در حال ارسال است */
  const [savingKeys, setSavingKeysState] = useState<ReadonlySet<string>>(
    new Set()
  );
  /** تأیید بستن پنجره با وجود سوال ثبت‌نشده */
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  /* ————— آینه‌ی همیشه‌به‌روز فهرست سوال‌ها —————
   * ثبتِ سوال‌ها بلافاصله در دیتابیس اعمال می‌شود؛ توابع async باید همیشه
   * آخرین وضعیت را ببینند (نه وضعیتِ رندرِ زمان فراخوانی). */
  const draftsRef = useRef<QuestionDraft[] | null>(null);
  const setDrafts = useCallback(
    (
      next:
        | QuestionDraft[] | null
        | ((prev: QuestionDraft[] | null) => QuestionDraft[] | null)
    ) => {
      setDraftsState(() => {
        const value =
          typeof next === "function"
            ? next(draftsRef.current)
            : next;
        draftsRef.current = value;
        return value;
      });
    },
    []
  );

  const savingKeysRef = useRef<ReadonlySet<string>>(new Set());
  const setSavingKeys = useCallback((next: ReadonlySet<string>) => {
    savingKeysRef.current = next;
    setSavingKeysState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const full = await apiFetch<ExamWithStats & {
          questions: ExamQuestion[];
          _liveAttempts?: number;
        }>(`${apiBase}/${exam.id}`);
        if (cancelled) return;
        setDrafts(full.questions.map(draftFromQuestion));
        // قفل ویرایش حین برگزاری — شمار زنده از سرور (تازه‌تر از فهرست)
        setLiveCount(Math.max(0, full._liveAttempts ?? 0));
      } catch (error) {
        toastApiError(error);
        onClose();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [exam.id]);

  if (drafts === null) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          dir="rtl"
          className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-3xl"
        >
          <DialogHeader className="text-right">
            <DialogTitle className="text-lg">سوالات آزمون</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-2xl" />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  /** جمع نمره‌ی همه‌ی سوالات — بالای ستون نمره‌ها نمایش داده می‌شود */
  const totalPoints = drafts.reduce((sum, d) => sum + toFloat(d.points), 0);
  const totalPointsLabel = String(parseFloat(totalPoints.toFixed(2)));

  /** سوال تغییر کرده یا ثبت نشده است؟ */
  const isDirtyDraft = (d: QuestionDraft) => d.dirty || !d.id;
  /** سوال کاملاً خالی است؟ (نه متن، نه تصویر، نه ویدئو) — ثبت‌شدنی نیست */
  const isTriviallyEmpty = (d: QuestionDraft) =>
    !richTextPreview(d.text.trim()) && !d.image.trim() && !d.video.trim();

  const update = (key: string, patch: Partial<QuestionDraft>) =>
    setDrafts((prev) =>
      prev
        ? prev.map((d) =>
            d.key === key ? { ...d, ...patch, dirty: true } : d
          )
        : prev
    );
  const updateOptions = (key: string, patch: Record<string, unknown>) =>
    setDrafts((prev) =>
      prev
        ? prev.map((d) =>
            d.key === key
              ? {
                  ...d,
                  options: { ...d.options, ...patch } as QuestionOptions,
                  dirty: true,
                }
              : d
          )
        : prev
    );
  const updateAnswer = (key: string, patch: Record<string, unknown>) =>
    setDrafts((prev) =>
      prev
        ? prev.map((d) =>
            d.key === key
              ? {
                  ...d,
                  answer: { ...d.answer, ...patch } as QuestionAnswer,
                  dirty: true,
                }
              : d
          )
        : prev
    );

  /* ————— ثبت لحظه‌ای یک سوال —————
   * هر سوال بلافاصله پس از نوشته‌شدن در دیتابیس ثبت می‌شود تا با
   * بسته‌شدن ناخواسته‌ی پنجره یا مرورگر چیزی از بین نرود. */
  async function saveDraft(d: QuestionDraft): Promise<boolean> {
    const list = draftsRef.current ?? [];
    const idx = list.findIndex((x) => x.key === d.key);
    if (idx < 0) return false;
    const orderIds = list
      .filter((x, i) => i !== idx && x.id)
      .map((x) => x.id as string);
    const orderHint = list.slice(0, idx).filter((x) => x.id).length;

    setSavingKeys(new Set([...savingKeysRef.current, d.key]));
    try {
      const res = await apiFetch<{ ok: boolean; question: ExamQuestion }>(
        `${apiBase}/${exam.id}/questions`,
        {
          method: "POST",
          body: JSON.stringify({
            question: draftToPayload(d),
            orderIds,
            orderHint,
            position: idx + 1,
          }),
        }
      );
      if (!res?.question?.id) throw new Error("پاسخ سرور معتبر نیست.");
      setDrafts((prev) =>
        prev
          ? prev.map((x) =>
              x.key === d.key
                ? { ...x, id: res.question.id, dirty: false }
                : x
            )
          : prev
      );
      return true;
    } catch (error) {
      toastApiError(error);
      return false;
    } finally {
      const next = new Set(savingKeysRef.current);
      next.delete(d.key);
      setSavingKeys(next);
    }
  }

  /** ثبت سوال از دکمه‌ی «ثبت» کارت — با پیام مناسب */
  async function handleSaveOne(d: QuestionDraft) {
    const wasSaved = !!d.id;
    const ok = await saveDraft(d);
    if (ok) {
      toast.success(
        wasSaved ? "تغییرات سوال ثبت شد." : "سوال با موفقیت ثبت شد."
      );
      onChanged();
    }
  }

  async function addQuestion() {
    // ثبت خودکار سوال‌های قبلیِ تغییر کرده (معمولاً سوال جاری) — تا هیچ
    // سوال نوشته‌شده‌ای با رفتن به سوال بعدی از دست نرود
    if (savingKeysRef.current.size > 0) return;
    const list = draftsRef.current ?? [];
    const toSave = list.filter((d) => isDirtyDraft(d) && !isTriviallyEmpty(d));
    if (toSave.length > 0) {
      for (const d of toSave) {
        const ok = await saveDraft(d);
        if (!ok) {
          setExpandedKey(d.key);
          return; // خطا نمایش داده شد؛ افزودن سوال جدید متوقف می‌شود
        }
      }
      toast.success(
        toSave.length === 1
          ? "سوال قبلی ثبت شد."
          : "تغییرات سوالات قبلی ثبت شد."
      );
      onChanged();
    }
    const defaults = defaultsForType(newType);
    const key = nextDraftKey();
    setDrafts((prev) => [
      ...(prev ?? []),
      {
        key,
        type: newType,
        text: "",
        image: "",
        video: "",
        points: "1",
        options: defaults.options,
        answer: defaults.answer,
        dirty: true,
      },
    ]);
    setExpandedKey(key);
    // اسکرول خودکار به سوال تازه‌افزوده در انتهای فهرست
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = listRef.current;
        if (!el) return;
        const last = el.lastElementChild as HTMLElement | null;
        if (last) {
          // block:"start" — ابتدای کارت (سربرگ + متن سوال) در دید قرار می‌گیرد
          last.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        }
      });
    });
  }

  /** حذف سوال — سوال ثبت‌شده بلافاصله از دیتابیس پاک می‌شود */
  async function removeDraft(d: QuestionDraft) {
    if (d.id) {
      setSavingKeys(new Set([...savingKeysRef.current, d.key]));
      try {
        await apiFetch(`${apiBase}/${exam.id}/questions/${d.id}`, {
          method: "DELETE",
        });
      } catch (error) {
        toastApiError(error);
        return;
      } finally {
        const next = new Set(savingKeysRef.current);
        next.delete(d.key);
        setSavingKeys(next);
      }
    }
    setDrafts((prev) => (prev ? prev.filter((x) => x.key !== d.key) : prev));
    if (expandedKey === d.key) setExpandedKey(null);
    toast.success("سوال حذف شد.");
    onChanged();
  }

  /** جابه‌جایی با کشیدن و رها کردن — ترتیب سوالات ثبت‌شده ذخیره می‌شود */
  async function handleQuestionsReorder(orderedKeys: string[]) {
    const prev = draftsRef.current;
    if (!prev) return;
    const byKey = new Map(prev.map((d) => [d.key, d]));
    const next = orderedKeys
      .map((k) => byKey.get(k))
      .filter((d): d is QuestionDraft => !!d);
    if (next.length !== prev.length) return;
    setDrafts(next);
    const savedIds = next
      .filter((d) => d.id)
      .map((d) => d.id as string);
    if (savedIds.length < 2) return;
    try {
      await apiFetch(`${apiBase}/${exam.id}/questions/reorder`, {
        method: "POST",
        body: JSON.stringify({ ids: savedIds }),
      });
      toast.success("ترتیب جدید سوالات ذخیره شد.");
      onChanged();
    } catch (error) {
      setDrafts(prev);
      toastApiError(error);
    }
  }

  /** بستن پنجره — با وجود سوال ثبت‌نشده، تأیید گرفته می‌شود */
  function requestClose() {
    const hasUnsaved = (draftsRef.current ?? []).some(
      (d) => isDirtyDraft(d) && !isTriviallyEmpty(d)
    );
    if (hasUnsaved) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  }

  /** ثبت همه‌ی سوالات تغییر کرده و بستن پنجره */
  async function handleSaveAllAndClose() {
    if (savingKeysRef.current.size > 0) return;
    const toSave = (draftsRef.current ?? []).filter(
      (d) => isDirtyDraft(d) && !isTriviallyEmpty(d)
    );
    if (toSave.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      for (const d of toSave) {
        const ok = await saveDraft(d);
        if (!ok) return; // خطا نمایش داده شد؛ بستن متوقف می‌شود
      }
      toast.success("همه‌ی سوالات ثبت شد.");
      await onChanged();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent expandable
          dir="rtl"
          className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-3xl"
        >
        <DialogHeader className="text-right">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
            سوالات آزمون
            <span className="text-sm font-bold text-muted-foreground">
              «{exam.title}»
            </span>
          </DialogTitle>
          <DialogDescription>
            هر سوال با دکمه‌ی «ثبت» بلافاصله ذخیره می‌شود؛ با «افزودن سوال»،
            سوال قبلی هم خودکار ثبت می‌شود. ترتیب سوالات را با کشیدن و رها
            کردنِ دستگیره‌ی کنار شماره‌ی سوال عوض کنید.
          </DialogDescription>
        </DialogHeader>

        {/* بنر قفل ویرایش حین برگزاری — مشاهده آزاد، ویرایش قفل */}
        {liveCount > 0 ? (
          <p
            className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-black leading-5 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
            role="alert"
          >
            <Lock className="size-4 shrink-0" />
            هم‌اکنون {faDigits(liveCount)} کاربر در حال پاسخ‌دهی به این آزمون
            است؛ مشاهده‌ی سوالات آزاد است اما افزودن، ویرایش، حذف و تغییر ترتیب
            تا پایان برگزاری قفل است (سرور نیز درخواست‌های تغییر را رد می‌کند).
          </p>
        ) : null}

        <div ref={listRef} className="max-h-[60vh] space-y-3 overflow-y-auto p-1">
          {/* نوار افزودن سوال — حین برگزاری قفل */}
          <fieldset
            disabled={liveCount > 0}
            className="glass flex flex-wrap items-center gap-2 rounded-2xl p-3 disabled:opacity-60"
          >
            <Select value={newType} onValueChange={(v) => setNewType(v as QuestionType)}>
              <SelectTrigger dir="rtl" className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUESTION_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              onClick={addQuestion}
              disabled={saving || savingKeys.size > 0}
              className={cn("rounded-xl", btnGradient)}
            >
              <Plus className="size-4" />
              افزودن سوال
            </Button>
            <span className="ms-auto flex flex-wrap items-center justify-end gap-1.5 text-xs font-bold">
              <span className="text-muted-foreground">{faDigits(drafts.length)} سوال</span>
              <span
                className="rounded-lg border border-teal-500/30 bg-teal-500/10 px-2 py-1 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
                title="جمع نمره‌ی همه‌ی سوالات آزمون"
              >
                جمع نمرات: {faDigits(totalPointsLabel)}
              </span>
              {drafts.some((d) => isDirtyDraft(d) && !isTriviallyEmpty(d)) ? (
                <span
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                  title="سوال‌های ثبت‌نشده دارید"
                >
                  ثبت‌نشده
                </span>
              ) : null}
            </span>
          </fieldset>

          {drafts.length === 0 ? (
            <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/15 bg-foreground/[0.02] px-4 py-8 text-sm text-muted-foreground dark:border-white/15 dark:bg-white/[0.02]">
              نوع سوال را انتخاب و «افزودن سوال» را بزنید.
            </p>
          ) : null}

          <SortableRows
            ids={drafts.map((d) => d.key)}
            onReorder={(ids) => void handleQuestionsReorder(ids)}
          >
            {drafts.map((d, i) => (
              <QuestionCard
                key={d.key}
                index={i}
                draft={d}
                expanded={expandedKey === d.key}
                saving={savingKeys.has(d.key)}
                locked={liveCount > 0}
                onToggle={() =>
                  setExpandedKey(expandedKey === d.key ? null : d.key)
                }
                onSave={() => void handleSaveOne(d)}
                onRemove={() => void removeDraft(d)}
                update={update}
                updateOptions={updateOptions}
                updateAnswer={updateAnswer}
              />
            ))}
          </SortableRows>
        </div>

        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            type="button"
            disabled={saving || savingKeys.size > 0 || liveCount > 0}
            onClick={handleSaveAllAndClose}
            className={cn("rounded-xl", btnGradient)}
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ClipboardCheck className="size-4" />
            )}
            ثبت همه و بستن
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={requestClose}
            className="rounded-xl"
          >
            بستن
          </Button>
        </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* تأیید بستن پنجره با وجود سوال ثبت‌نشده */}
      <AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <AlertDialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-base">
              سوال ثبت‌نشده دارید
            </AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              یکی یا چند سوال هنوز ثبت نشده‌اند؛ با بستن پنجره، تغییرات آن‌ها
              از بین می‌رود. ابتدا «ثبت» را بزنید یا با تأیید، بدون ثبت
              ببندید.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <AlertDialogAction
              dir="rtl"
              onClick={() => {
                setConfirmCloseOpen(false);
                onClose();
              }}
              className="font-bold"
            >
              بستن بدون ثبت
            </AlertDialogAction>
            <AlertDialogCancel dir="rtl">ادامه‌ی ویرایش</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* ————————————————— کارت سوال (باز/بسته + ادیتور) ————————————————— */

function QuestionCard({
  index,
  draft,
  expanded,
  saving,
  locked = false,
  onToggle,
  onSave,
  onRemove,
  update,
  updateOptions,
  updateAnswer,
}: {
  index: number;
  draft: QuestionDraft;
  expanded: boolean;
  /** ثبت لحظه‌ای این سوال در حال ارسال است */
  saving: boolean;
  /** قفل حین برگزاری — مشاهده آزاد، ویرایش/حذف/کشیدن قفل */
  locked?: boolean;
  onToggle: () => void;
  /** ثبت فوری همین سوال (دکمه‌ی «ثبت») */
  onSave: () => void;
  /** حذف سوال (سوال ثبت‌شده بلافاصله از دیتابیس پاک می‌شود) */
  onRemove: () => void;
  update: (key: string, patch: Partial<QuestionDraft>) => void;
  updateOptions: (key: string, patch: Record<string, unknown>) => void;
  updateAnswer: (key: string, patch: Record<string, unknown>) => void;
}) {
  const key = draft.key;
  const opts = draft.options as Record<string, unknown>;
  const ans = draft.answer as Record<string, unknown>;
  // آدرس تصویر/ویدئو — به‌صورت پیش‌فرض جمع‌شده؛ با کلیک روی آیکون لینک باز می‌شوند
  const [showImage, setShowImage] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  /** سوال تغییر کرده یا هنوز ثبت نشده است؟ */
  const dirty = draft.dirty || !draft.id;

  // — کشیدن و رها کردن برای تغییر ترتیب (دستگیره‌ی کنار شماره‌ی سوال) —
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: draft.key });
  const dragStyle: React.CSSProperties | undefined = transform
    ? {
        transform: CSS.Translate.toString(transform),
        transition: transition ?? undefined,
      }
    : undefined;

  const mediaToggleClass = (active: boolean) =>
    cn(
      "relative flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors",
      active
        ? "border-teal-500/50 bg-teal-500/[0.08] text-teal-700 dark:border-teal-400/50 dark:bg-teal-400/[0.08] dark:text-teal-300"
        : "border-foreground/[0.12] bg-card text-foreground hover:border-teal-500/40 hover:text-teal-700 dark:border-white/[0.12] dark:hover:border-teal-400/40 dark:hover:text-teal-300"
    );

  return (
    <div
      ref={setNodeRef}
      style={dragStyle}
      className={cn(
        "rounded-2xl border transition-colors",
        expanded
          ? "border-teal-500/40 bg-teal-500/[0.03] dark:border-teal-400/40 dark:bg-teal-400/[0.03]"
          : "border-foreground/[0.1] bg-foreground/[0.02] dark:border-white/[0.1] dark:bg-white/[0.02]",
        isDragging && "z-20 opacity-70 ring-1 ring-teal-500/40"
      )}
    >
      {/* سربرگ کارت */}
      <div className="flex items-center gap-1.5 p-3">
        {/* دستگیره‌ی کشیدن — ترتیب سوالات را با کشیدن و رها کردن عوض کنید */}
        <button
          type="button"
          {...(locked ? {} : { ...attributes, ...listeners })}
          ref={setActivatorNodeRef}
          disabled={locked}
          aria-label={`تغییر ترتیب سوال ${faDigits(index + 1)}`}
          title={
            locked
              ? "حین برگزاری آزمون، تغییر ترتیب قفل است"
              : "برای تغییر ترتیب، بکشید و رها کنید"
          }
          className="flex size-7 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.05] text-xs font-black tabular-nums text-foreground dark:bg-white/[0.06]">
          {faDigits(index + 1)}
        </span>
        <Badge variant="outline" className="whitespace-nowrap text-[0.6rem]">
          {QUESTION_TYPE_LABELS[draft.type]}
        </Badge>
        <MathText
          as="span"
          value={richTextPreview(draft.text.trim()) || "بدون متن"}
          className="hidden min-w-0 flex-1 truncate text-sm font-semibold text-muted-foreground sm:inline"
        />
        <span className="shrink-0 text-[0.65rem] font-bold text-muted-foreground">
          {faDigits(toFloat(draft.points))} نمره
        </span>
        {/* نشان وضعیت ثبت */}
        <span
          className={cn(
            "hidden shrink-0 whitespace-nowrap rounded-lg border px-1.5 py-0.5 text-[0.6rem] font-black md:inline",
            dirty
              ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
              : "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
          )}
          title={dirty ? "این سوال هنوز ثبت نشده است" : "این سوال ثبت شده است"}
        >
          {dirty ? "ثبت نشده" : "ثبت شده"}
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          {/* ثبت فوری همین سوال */}
          <Button
            type="button"
            size="sm"
            onClick={onSave}
            disabled={saving || !dirty || locked}
            title={
              locked
                ? "حین برگزاری آزمون، ثبت تغییرات قفل است"
                : dirty
                  ? "ثبت این سوال — بلافاصله در آزمون ذخیره می‌شود"
                  : "این سوال ثبت شده است"
            }
            className={cn(
              "h-8 gap-1 rounded-lg px-2.5 text-xs font-black",
              dirty
                ? btnGradient
                : "border-teal-500/30 bg-teal-500/10 text-teal-700 hover:bg-teal-500/20 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
            )}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
            ثبت
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggle}
            aria-label={expanded ? "بستن ویرایش سوال" : "ویرایش سوال"}
            className="size-8 text-teal-600 dark:text-teal-300"
          >
            {expanded ? (
              <ChevronUp className="size-4" />
            ) : (
              <Pencil className="size-4" />
            )}
          </Button>
          <ConfirmDelete
            title="حذف سوال"
            description={
              draft.id
                ? "این سوال ثبت شده و بلافاصله از آزمون حذف می‌شود؛ برگه‌های پاسخِ در جریان ممکن است آسیب ببینند. مطمئن هستید؟"
                : "این سوال هنوز ثبت نشده و پیش‌نویس آن حذف می‌شود. مطمئن هستید؟"
            }
            onConfirm={onRemove}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={saving || locked}
              aria-label="حذف سوال"
              className="size-8 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          </ConfirmDelete>
        </div>
      </div>

      {/* بدنه‌ی ویرایش — حین برگزاری فقط-خواندنی (fieldset + سد اشاره‌گر) */}
      {expanded ? (
        <fieldset
          disabled={locked}
          className={cn(
            "space-y-3 border-t border-foreground/[0.07] p-3 dark:border-white/[0.07]",
            locked && "pointer-events-none opacity-60"
          )}
        >
          {/* متن سوال */}
          <div className="space-y-2">
            <Label htmlFor={`${key}-text`}>متن سوال</Label>
            {draft.type === "fill_blank" ? (
              /* جای‌خالی: متن ساده — منطق تفکیک ___ به متن بدون HTML نیاز دارد */
              <MathTextarea
                id={`${key}-text`}
                value={draft.text}
                onChange={(v) => update(key, { text: v })}
                placeholder="متن را با ___ به‌عنوان جای خالی بنویسید؛ مثال: پایتخت ایران ___ است."
                className="min-h-20"
              />
            ) : (
              <RichTextField
                id={`${key}-text`}
                value={draft.text}
                onChange={(v) => update(key, { text: v })}
                placeholder={
                  draft.type === "table_fill"
                    ? "اختیاری — توضیح جدول (میتواند خالی بماند)"
                    : "متن سوال را بنویسید... (از دکمه‌ی ƒx برای فرمول ریاضی استفاده کنید)"
                }
                minHeight={110}
                maxChars={8000}
              />
            )}
          </div>

          {/* — فیلدهای اختصاصی هر نوع — */}
          {draft.type === "multiple_choice" ? (
            <McOptionsEditor
              draft={draft}
              updateOptions={updateOptions}
              updateAnswer={updateAnswer}
            />
          ) : null}

          {draft.type === "true_false" ? (
            <div className="space-y-2">
              <Label>پاسخ صحیح</Label>
              <div className="grid grid-cols-2 gap-2">
                {(["true", "false"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateAnswer(key, { answer: v })}
                    className={cn(
                      "rounded-xl border p-3 text-sm font-black transition-all",
                      (ans.answer as string) === v
                        ? "border-teal-500/50 bg-teal-500/[0.07] text-teal-700 dark:border-teal-400/50 dark:bg-teal-400/[0.06] dark:text-teal-300"
                        : "border-foreground/[0.12] bg-foreground/[0.02] text-foreground dark:border-white/[0.12] dark:bg-white/[0.02]"
                    )}
                    aria-pressed={(ans.answer as string) === v}
                  >
                    {v === "true" ? "درست" : "نادرست"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {draft.type === "fill_blank" ? (
            <FillBlankEditor draft={draft} updateAnswer={updateAnswer} />
          ) : null}

          {/* سوییچ «فقط فایل پاسخ» — برای سوالات دارای آپلود فایل (جای خالی) */}
          {draft.type === "fill_blank" ? (
            <FileOnlySwitch
              checked={!!opts.fileOnly}
              onChange={(v) => updateOptions(key, { fileOnly: v })}
            />
          ) : null}

          {draft.type === "short_answer" ? (
            <div className="space-y-2">
              <Label htmlFor={`${key}-accepted`}>پاسخ‌های مجاز</Label>
              <MathTextInput
                id={`${key}-accepted`}
                value={((ans.accepted as string[]) ?? []).join("|")}
                onChange={(v) =>
                  updateAnswer(key, {
                    accepted: v.split("|").map((s) => s.trim()).filter(Boolean),
                  })
                }
                placeholder="مثال: قرمز|سرخ|Red — با | جدا کنید"
              />
              <p className="text-[0.7rem] leading-5 text-muted-foreground">
                هر کدام از این پاسخ‌ها (بدون توجه به فاصله و کوچکی/بزرگی حروف)
                پذیرفته می‌شود.
              </p>
              <div className="flex items-center justify-between rounded-xl border border-foreground/[0.08] px-3 py-2.5 dark:border-white/[0.08]">
                <div>
                  <Label className="text-xs font-bold">امکان درج فرمول ریاضی برای دانشجو</Label>
                  <p className="mt-0.5 text-[0.65rem] leading-4 text-muted-foreground">
                    دانشجو برای نوشتن پاسخ، دکمه‌ی ƒx و ویرایشگر فرمول را می‌بیند.
                  </p>
                </div>
                <Switch
                  checked={!!opts.allowMath}
                  onCheckedChange={(v) => updateOptions(key, { allowMath: v })}
                  aria-label="امکان درج فرمول ریاضی"
                />
              </div>
              <FileOnlySwitch
                checked={!!opts.fileOnly}
                onChange={(v) => updateOptions(key, { fileOnly: v })}
              />
            </div>
          ) : null}

          {draft.type === "essay" ? (
            <div className="space-y-2">
              <Label htmlFor={`${key}-sample`}>پاسخ نمونه (راهنمای تصحیح)</Label>
              <RichTextField
                id={`${key}-sample`}
                value={(ans.sample as string) ?? ""}
                onChange={(v) => updateAnswer(key, { sample: v })}
                placeholder="پاسخ نمونه‌ی تشریحی — فقط برای راهنمای تصحیح شما؛ کاربر آن را نمی‌بیند."
                minHeight={110}
                maxChars={8000}
              />
              <p className="text-[0.7rem] leading-5 text-muted-foreground">
                پاسخ کاربر به‌صورت متن آزاد ذخیره می‌شود و نمره‌ی نهایی توسط شما
                در «پاسخ‌برگه‌ها» ثبت می‌شود.
              </p>
              <div className="flex items-center justify-between rounded-xl border border-foreground/[0.08] px-3 py-2.5 dark:border-white/[0.08]">
                <div>
                  <Label className="text-xs font-bold">امکان درج فرمول ریاضی برای دانشجو</Label>
                  <p className="mt-0.5 text-[0.65rem] leading-4 text-muted-foreground">
                    دانشجو می‌تواند در پاسخ خود فرمول ریاضی بنویسد؛ فرمول‌ها برای
                    شما (در تصحیح) به‌صورت استاندارد نمایش داده می‌شوند.
                  </p>
                </div>
                <Switch
                  checked={!!opts.allowMath}
                  onCheckedChange={(v) => updateOptions(key, { allowMath: v })}
                  aria-label="امکان درج فرمول ریاضی"
                />
              </div>
              <FileOnlySwitch
                checked={!!opts.fileOnly}
                onChange={(v) => updateOptions(key, { fileOnly: v })}
              />
            </div>
          ) : null}

          {draft.type === "matching" ? (
            <MatchingEditor
              draft={draft}
              updateOptions={updateOptions}
              updateAnswer={updateAnswer}
            />
          ) : null}

          {draft.type === "ordering" ? (
            <EditableList
              label="آیتم‌ها به ترتیب صحیح"
              items={(opts.items as string[]) ?? []}
              onChange={(next) => updateOptions(key, { items: next })}
              addLabel="آیتم جدید"
              placeholder="متن آیتم"
              min={2}
              hint="آیتم‌ها را به همان ترتیبی که باید در پاسخ نهایی قرار بگیرند بنویسید؛ برای کاربر به‌هم‌ریخته نمایش داده می‌شوند."
            />
          ) : null}

          {draft.type === "table_fill" ? (
            <TableFillEditor
              draft={draft}
              updateOptions={updateOptions}
              updateAnswer={updateAnswer}
            />
          ) : null}

          {/* نمره و رسانه — ردیف جمع‌وجور؛ آدرس تصویر/ویدئو با کلیک روی آیکون لینک باز می‌شود */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] px-2.5 py-2 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <Label htmlFor={`${key}-points`} className="shrink-0 text-xs font-bold">
              نمره‌ی سوال
            </Label>
            <Input
              id={`${key}-points`}
              type="number"
              min={0.5}
              step={0.5}
              value={draft.points}
              onChange={(e) => update(key, { points: e.target.value })}
              className="h-8 w-20 shrink-0 rounded-lg text-center text-sm font-bold"
            />
            <span
              className="h-5 w-px shrink-0 bg-foreground/[0.12] dark:bg-white/[0.12]"
              aria-hidden
            />
            <button
              type="button"
              onClick={() => setShowImage((v) => !v)}
              aria-expanded={showImage}
              aria-controls={`${key}-image`}
              title={showImage ? "بستن فیلد آدرس تصویر" : "باز کردن فیلد آدرس تصویر"}
              className={mediaToggleClass(showImage)}
            >
              <LinkIcon className="size-3.5" />
              تصویر
              {draft.image.trim() ? (
                <span
                  className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-teal-500 dark:bg-teal-400"
                  aria-label="این سوال تصویر دارد"
                />
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setShowVideo((v) => !v)}
              aria-expanded={showVideo}
              aria-controls={`${key}-video`}
              title={showVideo ? "بستن فیلد آدرس ویدئو" : "باز کردن فیلد آدرس ویدئو"}
              className={mediaToggleClass(showVideo)}
            >
              <LinkIcon className="size-3.5" />
              ویدئو
              {draft.video.trim() ? (
                <span
                  className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-teal-500 dark:bg-teal-400"
                  aria-label="این سوال ویدئو دارد"
                />
              ) : null}
            </button>
          </div>

          {/* آدرس تصویر — بازشونده */}
          {showImage ? (
            <ImageUrlField
              id={`${key}-image`}
              label="آدرس تصویر سوال (اختیاری)"
              value={draft.image}
              onChange={(v) => update(key, { image: v })}
              section="exams"
              previewClassName="h-16 w-16"
            />
          ) : null}

          {/* آدرس ویدئو — بازشونده */}
          {showVideo ? (
            <VideoUrlField
              id={`${key}-video`}
              label="آدرس ویدئو سوال (اختیاری)"
              value={draft.video}
              onChange={(v) => update(key, { video: v })}
              hint="فایل ویدئو (حداکثر ۲۵۶ مگابایت) یا آدرس مستقیم (mp4/webm)."
            />
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}

/* ————————————————— ادیتور گزینه‌های چهارگزینه‌ای (متن + تصویر هر گزینه) ————————————————— */

/**
 * گزینه‌های سوال چهارگزینه‌ای — هر گزینه: رادیوی پاسخ صحیح + متن +
 * تصویر اختیاری (آپلود یا آدرس) + حذف. تصویرها در options.images
 * هم‌اندازه‌ی گزینه‌ها نگه داشته می‌شوند و با حذف/افزودن گزینه جابه‌جا می‌شوند.
 */
function McOptionsEditor({
  draft,
  updateOptions,
  updateAnswer,
}: {
  draft: QuestionDraft;
  updateOptions: (key: string, patch: Record<string, unknown>) => void;
  updateAnswer: (key: string, patch: Record<string, unknown>) => void;
}) {
  const key = draft.key;
  const opts = draft.options as Record<string, unknown>;
  const ans = draft.answer as Record<string, unknown>;
  const items = (opts.options as string[]) ?? [];
  const imagesRaw = opts.images;
  const images: string[] = Array.isArray(imagesRaw)
    ? (imagesRaw as unknown[]).map((v) => (typeof v === "string" ? v : ""))
    : [];
  /** تصویر گزینه‌ی i (خالی = بدون تصویر) */
  const imageAt = (i: number): string => images[i] ?? "";
  /** گزینه‌ای که فیلد تصویرش باز است */
  const [openImage, setOpenImage] = useState<number | null>(null);

  /** ذخیره‌ی هم‌زمان متن گزینه‌ها و تصویرهای هم‌اندازه */
  const setItems = (next: string[], nextImages: string[]) => {
    updateOptions(key, {
      options: next,
      // آرایه‌ی تصویر فقط وقتی نگه داشته می‌شود که حداقل یک تصویر باشد
      ...(nextImages.some((s) => s.trim()) ? { images: nextImages } : {}),
    });
  };

  const setItemText = (i: number, text: string) => {
    setItems(
      items.map((v, j) => (j === i ? text : v)),
      items.map((_, j) => imageAt(j))
    );
  };

  const setImageAt = (i: number, url: string) => {
    setItems(
      items.map((_, j) => items[j] ?? ""),
      items.map((_, j) => (j === i ? url : imageAt(j)))
    );
  };

  const addItem = () => {
    setItems([...items, ""], [...items.map((_, j) => imageAt(j)), ""]);
    // گزینه‌ی تازه در حالت بسته می‌ماند — متن اول نوشته می‌شود
  };

  const removeItem = (i: number) => {
    if (items.length <= 2) return;
    const correct = (ans.answer as number) ?? 0;
    // جابه‌جایی اندیس پاسخ صحیح با حذف گزینه
    let nextCorrect = correct;
    if (i < correct) nextCorrect = correct - 1;
    else if (i === correct) nextCorrect = Math.max(0, Math.min(i, items.length - 2));
    setItems(
      items.filter((_, j) => j !== i),
      items.map((_, j) => imageAt(j)).filter((_, j) => j !== i)
    );
    updateAnswer(key, { answer: nextCorrect });
    if (openImage === i) setOpenImage(null);
  };

  const hasAnyImage = images.some((s) => s.trim());

  return (
    <div className="space-y-2">
      <Label>
        گزینه‌ها (گزینه‌ی صحیح را با دکمه‌ی رادیویی تعیین کنید؛ هر گزینه می‌تواند
        تصویر داشته باشد)
      </Label>
      <div className="space-y-2">
        {items.map((item, i) => {
          const correct = (ans.answer as number) === i;
          const img = imageAt(i);
          return (
            <div
              key={i}
              className={cn(
                "space-y-2 rounded-xl border p-2.5 transition-colors",
                correct
                  ? "border-teal-500/40 bg-teal-500/[0.04] dark:border-teal-400/40 dark:bg-teal-400/[0.04]"
                  : "border-foreground/[0.1] bg-foreground/[0.02] dark:border-white/[0.1] dark:bg-white/[0.02]"
              )}
            >
              <div className="flex items-center gap-2">
                {/* رادیوی گزینه‌ی صحیح */}
                <button
                  type="button"
                  onClick={() => updateAnswer(key, { answer: i })}
                  aria-label={`گزینه‌ی ${faDigits(i + 1)} صحیح است`}
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-all",
                    correct
                      ? "border-teal-500 bg-gradient-to-br from-teal-400 to-emerald-500 dark:border-teal-400"
                      : "border-foreground/30 bg-card dark:border-white/30"
                  )}
                >
                  {correct ? (
                    <CheckCircle2 className="size-3 text-teal-950" />
                  ) : null}
                </button>
                <MathTextInput
                  value={item}
                  onChange={(v) => setItemText(i, v)}
                  placeholder="متن گزینه"
                  aria-label={`متن گزینه‌ی ${faDigits(i + 1)}`}
                />
                {/* دکمه‌ی تصویر گزینه — باز/بسته شدن فیلد تصویر همین گزینه */}
                <button
                  type="button"
                  onClick={() =>
                    setOpenImage(openImage === i ? null : i)
                  }
                  aria-expanded={openImage === i}
                  title={
                    img
                      ? "این گزینه تصویر دارد — برای ویرایش کلیک کنید"
                      : "افزودن تصویر به این گزینه"
                  }
                  className={cn(
                    "relative flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
                    img || openImage === i
                      ? "border-teal-500/50 bg-teal-500/[0.08] text-teal-700 dark:border-teal-400/50 dark:bg-teal-400/[0.08] dark:text-teal-300"
                      : "border-foreground/[0.12] bg-card text-muted-foreground hover:border-teal-500/40 hover:text-teal-700 dark:border-white/[0.12] dark:hover:border-teal-400/40 dark:hover:text-teal-300"
                  )}
                >
                  <ImageIcon className="size-4" />
                  {img ? (
                    <span
                      className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-teal-500 dark:bg-teal-400"
                      aria-label="این گزینه تصویر دارد"
                    />
                  ) : null}
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={items.length <= 2}
                  onClick={() => removeItem(i)}
                  aria-label={`حذف گزینه‌ی ${faDigits(i + 1)}`}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              {/* فیلد تصویر همین گزینه — بازشونده */}
              {openImage === i ? (
                <ImageUrlField
                  id={`${key}-opt-image-${i}`}
                  label={`تصویر گزینه‌ی ${faDigits(i + 1)} (اختیاری — به‌عنوان خودِ گزینه نمایش داده می‌شود)`}
                  value={img}
                  onChange={(v) => setImageAt(i, v)}
                  section="exams"
                  previewClassName="h-16 w-16"
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addItem}
        className="rounded-lg text-[0.7rem] font-bold"
      >
        <Plus className="size-3.5" />
        گزینه‌ی جدید
      </Button>
      <p className="text-[0.7rem] leading-5 text-muted-foreground">
        حداقل دو گزینه لازم است{hasAnyImage ? "؛ تصویر هر گزینه زیر متن همان گزینه به کاربر نمایش داده می‌شود" : "؛ با دکمه‌ی تصویر می‌توانید برای هر گزینه تصویر (گزینه‌ی تصویری) تعیین کنید"}.
      </p>
    </div>
  );
}

/* ————————————————— سوییچ «فقط فایل پاسخ» ————————————————— */

/** برای سوالات دارای آپلود فایل — روشن: کادر پاسخ متنی برای کاربر مخفی می‌شود */
function FileOnlySwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between rounded-xl border px-3 py-2.5",
        checked
          ? "border-teal-500/40 bg-teal-500/[0.06] dark:border-teal-400/30 dark:bg-teal-400/[0.06]"
          : "border-foreground/[0.08] dark:border-white/[0.08]"
      )}
    >
      <div className="min-w-0">
        <Label className="text-xs font-bold">فقط فایل پاسخ پذیرفته شود</Label>
        <p className="mt-0.5 text-[0.65rem] leading-4 text-muted-foreground">
          روشن: کاربر فقط می‌تواند فایل (عکس/PDF) ارسال کند و کادر پاسخ متنی
          این سوال برای او نمایش داده نمی‌شود.
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1">
        <Switch
          checked={checked}
          onCheckedChange={onChange}
          aria-label="فقط فایل پاسخ پذیرفته شود"
        />
        <span
          className={cn(
            "text-[0.6rem] font-black whitespace-nowrap",
            checked
              ? "text-teal-600 dark:text-teal-300"
              : "text-muted-foreground"
          )}
        >
          {checked ? "فقط فایل" : "متن + فایل"}
        </span>
      </div>
    </div>
  );
}

/* ————————————————— ادیتور جای خالی ————————————————— */

function FillBlankEditor({
  draft,
  updateAnswer,
}: {
  draft: QuestionDraft;
  updateAnswer: (key: string, patch: Record<string, unknown>) => void;
}) {
  const key = draft.key;
  const ans = draft.answer as Record<string, unknown>;
  const blanks = (ans.blanks as string[][]) ?? [];
  const count = countBlanks(draft.text);

  return (
    <div className="space-y-2">
      <Label>پاسخ‌های مجاز هر جای خالی</Label>
      {count === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[0.7rem] font-bold leading-5 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
          <XCircle className="size-4 shrink-0" />
          متن سوال هنوز جای خالی ندارد — در متن از «___» استفاده کنید (هر
          «___» یک جای خالی است).
        </p>
      ) : null}
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.05] text-[0.65rem] font-black text-muted-foreground dark:bg-white/[0.06]">
            {faDigits(i + 1)}
          </span>
          <MathTextInput
            value={(blanks[i] ?? []).join("|")}
            onChange={(v) => {
              const next = Array.from({ length: count }, (_, j) =>
                j === i
                  ? v.split("|").map((s) => s.trim()).filter(Boolean)
                  : (blanks[j] ?? [])
              );
              updateAnswer(key, { blanks: next });
            }}
            placeholder="پاسخ‌های مجاز با | جدا کنید — مثال: تهران|پایتخت"
            aria-label={`پاسخ جای خالی ${faDigits(i + 1)}`}
          />
        </div>
      ))}
      {count > 0 ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">
          {faDigits(count)} جای خالی در متن سوال شناسایی شد؛ برای هرکدام حداقل
          یک پاسخ بنویسید.
        </p>
      ) : null}
    </div>
  );
}

/* ————————————————— ادیتور وصل‌کردنی ————————————————— */

function MatchingEditor({
  draft,
  updateOptions,
  updateAnswer,
}: {
  draft: QuestionDraft;
  updateOptions: (key: string, patch: Record<string, unknown>) => void;
  updateAnswer: (key: string, patch: Record<string, unknown>) => void;
}) {
  const key = draft.key;
  const opts = draft.options as Record<string, unknown>;
  const ans = draft.answer as Record<string, unknown>;
  const left = (opts.left as string[]) ?? [];
  const right = (opts.right as string[]) ?? [];
  const pairs = (ans.pairs as number[]) ?? [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EditableList
          label="آیتم‌های سمت راست (اول)"
          items={left}
          onChange={(next) => {
            updateOptions(key, { left: next });
            const np = Array.from(
              { length: next.length },
              (_, i) => pairs[i] ?? i
            );
            updateAnswer(key, { pairs: np });
          }}
          addLabel="آیتم جدید"
          placeholder="مثلاً: پایتخت فرانسه"
          min={2}
        />
        <EditableList
          label="آیتم‌های سمت چپ (دوم)"
          items={right}
          onChange={(next) => updateOptions(key, { right: next })}
          addLabel="آیتم جدید"
          placeholder="مثلاً: پاریس"
          min={2}
        />
      </div>

      <div className="space-y-2">
        <Label>اتصال صحیح (هر آیتم اول → آیتم دوم)</Label>
        <div className="space-y-2">
          {left.map((l, i) => (
            <div key={i} className="flex items-center gap-2">
              <RichContent
                as="span"
                value={l || `آیتم ${faDigits(i + 1)}`}
                className="min-w-0 flex-1 truncate rounded-lg border border-foreground/[0.1] bg-foreground/[0.02] px-3 py-2 text-sm font-semibold dark:border-white/[0.1] dark:bg-white/[0.02]"
              />
              <Select
                value={String(pairs[i] ?? 0)}
                onValueChange={(v) => {
                  const np = Array.from(
                    { length: left.length },
                    (_, j) => (j === i ? parseInt(v, 10) : pairs[j] ?? j)
                  );
                  updateAnswer(key, { pairs: np });
                }}
              >
                <SelectTrigger dir="rtl" className="w-40 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {right.map((r, j) => (
                    <SelectItem key={j} value={String(j)}>
                      <RichContent as="span" value={r || `آیتم ${faDigits(j + 1)}`} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <p className="text-[0.7rem] leading-5 text-muted-foreground">
          کاربر هر آیتم اول را به یکی از آیتم‌های دوم وصل می‌کند؛ اتصال‌های
          بالا پاسخ صحیح هستند.
        </p>
      </div>
    </div>
  );
}

/* ————————————————— ادیتور پرکردن جدول ————————————————— */

function TableFillEditor({
  draft,
  updateOptions,
  updateAnswer,
}: {
  draft: QuestionDraft;
  updateOptions: (key: string, patch: Record<string, unknown>) => void;
  updateAnswer: (key: string, patch: Record<string, unknown>) => void;
}) {
  const key = draft.key;
  const opts = draft.options as Record<string, unknown>;
  const ans = draft.answer as Record<string, unknown>;
  const headers = (opts.headers as string[]) ?? [];
  const rows = (opts.rows as string[][]) ?? [];
  const cells = (ans.cells as Record<string, string[]>) ?? {};
  const blanks = tableBlankKeys({
    headers,
    rows: rows.map((r) => Array.from({ length: headers.length }, (_, c) => r[c] ?? "")),
  });

  function setCell(r: number, c: number, value: string) {
    const next = rows.map((row, ri) =>
      ri === r
        ? Array.from({ length: headers.length }, (_, ci) => row[ci] ?? "")
        : row
    );
    next[r][c] = value;
    updateOptions(key, { rows: next });
  }

  function setHeaders(next: string[]) {
    // تعداد ستون‌ها تغییر کرد — ردیف‌ها هم‌اندازه می‌شوند (خانه‌های جدید = خالی)
    const nextRows = rows.map((row) =>
      Array.from(
        { length: next.length },
        (_, c) => row[c] ?? ""
      )
    );
    updateOptions(key, { headers: next, rows: nextRows });
  }

  return (
    <div className="space-y-4">
      <EditableList
        label="ستون‌های جدول"
        items={headers}
        onChange={setHeaders}
        addLabel="ستون جدید"
        placeholder="نام ستون — مثلاً: شهر"
        min={1}
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label>جدول (خانه‌ی خالی = جای پاسخ کاربر)</Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              updateOptions(key, {
                rows: [
                  ...rows,
                  Array.from({ length: Math.max(headers.length, 1) }, () => ""),
                ],
              })
            }
            className="rounded-lg text-[0.7rem] font-bold"
          >
            <Plus className="size-3.5" />
            ردیف جدید
          </Button>
        </div>

        {headers.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-foreground/[0.1] dark:border-white/[0.1]">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-foreground/[0.04] dark:bg-white/[0.04]">
                  {headers.map((h, c) => (
                    <th
                      key={c}
                      className="px-2 py-2 text-center text-xs font-black text-muted-foreground"
                    >
                      {h || `ستون ${faDigits(c + 1)}`}
                    </th>
                  ))}
                  <th className="w-10" aria-label="حذف ردیف" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r} className="border-t border-foreground/[0.07] dark:border-white/[0.07]">
                    {headers.map((_, c) => (
                      <td key={c} className="p-1">
                        <MathTextInput
                          value={row[c] ?? ""}
                          onChange={(v) => setCell(r, c, v)}
                          placeholder={row[c] === undefined || !row[c] ? "خالی = پاسخ کاربر" : ""}
                          aria-label={`خانه ${faDigits(r + 1)},${faDigits(c + 1)}`}
                          preview={false}
                          className={cn(
                            "min-w-28 px-2 py-1.5 text-sm",
                            !row[c]
                              ? "border-dashed border-teal-500/40 bg-teal-500/[0.04] focus-visible:ring-ring/50 dark:border-teal-400/40 dark:bg-teal-400/[0.03]"
                              : "border-transparent bg-foreground/[0.02] dark:bg-white/[0.02]"
                          )}
                        />
                      </td>
                    ))}
                    <td className="p-1 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={rows.length <= 1}
                        onClick={() =>
                          updateOptions(key, {
                            rows: rows.filter((_, i) => i !== r),
                          })
                        }
                        aria-label={`حذف ردیف ${faDigits(r + 1)}`}
                        className="size-8 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {/* پاسخ‌های مجاز خانه‌های خالی */}
      {blanks.length > 0 ? (
        <div className="space-y-2">
          <Label>پاسخ‌های مجاز خانه‌های خالی</Label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {blanks.map((cellKey) => {
              const [r, c] = cellKey.split(",").map((n) => parseInt(n, 10));
              return (
                <div key={cellKey} className="flex items-center gap-2">
                  <span className="w-24 shrink-0 truncate text-[0.65rem] font-bold text-muted-foreground">
                    {headers[c] || `ستون ${faDigits(c + 1)}`}
                  </span>
                  <MathTextInput
                    value={(cells[cellKey] ?? []).join("|")}
                    onChange={(v) =>
                      updateAnswer(key, {
                        cells: {
                          ...cells,
                          [cellKey]: v
                            .split("|")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      })
                    }
                    placeholder="پاسخ‌ها با | جدا شوند"
                    aria-label={`پاسخ مجاز خانه ${faDigits(r + 1)},${faDigits(c + 1)}`}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ————————————————— پاسخ‌برگه‌ها / تصحیح تشریحی ————————————————— */

interface AttemptRow extends ExamAttempt {
  answerFiles?: AnswerFile[];
  user: { id: string; firstName: string; lastName: string; phone: string };
}

/** پیش‌نویس نمره‌دهی یک پاسخ‌برگه — مقادیر خام فرم (رشته‌ای) */
interface GradeDraft {
  /** questionId → مقدار خام input نمره‌ی آن سوال */
  grades: Record<string, string>;
  /** مقدار خام input نمره‌ی نهایی */
  final: string;
  /** نمره‌ی نهایی دستی؟ (false = خودکار از جمع نمره‌ی سوالات) */
  manual: boolean;
}

/** گرد کردن نمره به دو رقم اعشار */
function roundGrade(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * نمایش پاسخ‌برگه‌ها و تصحیح — مشترک بین پنل مدیریت و پنل استاد.
 * apiBase مسیر ریشه‌ی API آزمون است:
 *   • پنل مدیریت → «/api/admin/exams» (پیش‌فرض)
 *   • پنل استاد  → «/api/teacher/exams»
 */
export function AttemptsViewer({
  exam,
  onClose,
  apiBase = "/api/admin/exams",
}: {
  exam: ExamWithStats;
  onClose: () => void;
  /** مسیر ریشه‌ی API آزمون (بدون اسلش پایانی) */
  apiBase?: string;
}) {
  const [attempts, setAttempts] = useState<AttemptRow[] | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[] | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({});
  const [gradingId, setGradingId] = useState<string | null>(null);
  // نمایش «همه‌ی سوالات» به‌جای فقطِ سوالات نیازمند تصحیح — به ازای هر پاسخ‌برگه
  const [showAllQuestions, setShowAllQuestions] = useState<Record<string, boolean>>({});

  /* ترتیب نمایش پاسخ‌برگه‌ها — گروه‌بندی بر اساس کاربر:
   * شرکت‌کنندگان مکرر (بیش از یک نوبت) کنار هم و با نشان «شرکت مکرر».
   * ترتیب گروه‌ها = جدیدترین پاسخ‌برگه‌ی هر کاربر (نزولی)؛ درون گروه نیز نزولی. */
  const { orderedAttempts, attemptBadgeInfo } = useMemo(() => {
    const info = new Map<string, { num: number; total: number }>();
    if (!attempts) return { orderedAttempts: null, attemptBadgeInfo: info };
    const groups = new Map<string, AttemptRow[]>();
    for (const a of attempts) {
      const key = a.user.id || a.user.phone;
      const list = groups.get(key);
      if (list) list.push(a);
      else groups.set(key, [a]);
    }
    // شماره‌گذاری نوبت هر پاسخ‌برگه بر اساس ترتیب زمانی (قدیمی → جدید)
    for (const list of groups.values()) {
      const chrono = [...list].sort(
        (x, y) =>
          new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime()
      );
      chrono.forEach((a, i) => info.set(a.id, { num: i + 1, total: list.length }));
    }
    const ordered = Array.from(groups.values())
      .map((list) =>
        [...list].sort(
          (x, y) =>
            new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()
        )
      )
      .sort(
        (g1, g2) =>
          new Date(g2[0].createdAt).getTime() -
          new Date(g1[0].createdAt).getTime()
      )
      .flat();
    return { orderedAttempts: ordered, attemptBadgeInfo: info };
  }, [attempts]);

  const load = useCallback(async () => {
    try {
      const [attemptList, full] = await Promise.all([
        apiFetch<AttemptRow[]>(`${apiBase}/${exam.id}/attempts`),
        apiFetch<ExamWithStats & { questions: ExamQuestion[] }>(
          `${apiBase}/${exam.id}`
        ),
      ]);
      setAttempts(attemptList);
      setQuestions(full.questions);
    } catch (error) {
      toastApiError(error);
    }
  }, [exam.id]);

  useEffect(() => {
    void load();
  }, [load]);

  function questionsFor(a: AttemptRow): ExamQuestion[] {
    try { const snapshot = a.examSnapshot && JSON.parse(a.examSnapshot); if (Array.isArray(snapshot?.questions)) return snapshot.questions; } catch { /* legacy */ }
    return questions ?? [];
  }

  // — تصحیح خودکار محلی (نتیجه‌ی هر سوال + نمره‌ی خودکار آن) —
  function autoGradeOf(a: AttemptRow) {
    if (!questions) return null;
    const gradingQuestions: GradingQuestion[] = questionsFor(a).map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      points: q.points,
      options: parseJsonField<QuestionOptions>(q.options, {}),
      answer: parseJsonField<QuestionAnswer>(q.answer, {}),
    }));
    return gradeAttempt(
      gradingQuestions,
      parseJsonField<Record<string, unknown>>(a.answers, {}),
      new Set((a.answerFiles ?? []).map(f => f.questionId))
    );
  }

  /** نمره‌ی مؤثر هر سوال: ذخیره‌شده (ویرایش مدیر) > خودکار تصحیح */
  function effectiveGrades(a: AttemptRow): Record<string, number> {
    const stored = parseJsonField<Record<string, number>>(a.grades, {});
    const autoEarned = new Map(
      (autoGradeOf(a)?.perQuestion ?? []).map((g) => [g.questionId, g.earned])
    );
    const out: Record<string, number> = {};
    for (const q of questionsFor(a)) {
      out[q.id] = q.id in stored ? stored[q.id] : (autoEarned.get(q.id) ?? 0);
    }
    return out;
  }

  /** جمع نمره‌ی سوالات از مقادیر خام پیش‌نویس (مقدار نامعتبر = ۰) */
  function gradesSumOf(grades: Record<string, string>): number {
    return roundGrade(
      Object.values(grades).reduce((sum, raw) => {
        const v = parseFloat(raw);
        return sum + (Number.isFinite(v) ? v : 0);
      }, 0)
    );
  }

  /** پیش‌نویس تازه از داده‌ی سرور — اولین نمایش پاسخ‌برگه */
  function initDraft(a: AttemptRow): GradeDraft {
    const eff = effectiveGrades(a);
    const sum = roundGrade(Object.values(eff).reduce((s, v) => s + v, 0));
    const hasScore = a.score !== null && Number.isFinite(a.score);
    // نمره‌ی نهایی ذخیره‌شده که با جمع نمره‌ی سوالات نخواند → دستی تلقی می‌شود
    const manual =
      a.scoreManual || (hasScore && Math.abs((a.score ?? 0) - sum) > 0.005);
    return {
      grades: Object.fromEntries(
        Object.entries(eff).map(([qid, v]) => [qid, String(v)])
      ),
      final: String(hasScore ? (a.score ?? sum) : sum),
      manual,
    };
  }

  /** ویرایش نمره‌ی یک سوال — در حالت خودکار، نمره‌ی نهایی بازمحاسبه می‌شود */
  function updateQuestionGrade(a: AttemptRow, qid: string, value: string) {
    setDrafts((prev) => {
      const cur = prev[a.id] ?? initDraft(a);
      const grades = { ...cur.grades, [qid]: value };
      return {
        ...prev,
        [a.id]: {
          grades,
          final: cur.manual ? cur.final : String(gradesSumOf(grades)),
          manual: cur.manual,
        },
      };
    });
  }

  /** ثبت دستی نمره‌ی نهایی — تایپ مستقیم در فیلد نهایی */
  function updateFinal(a: AttemptRow, value: string) {
    setDrafts((prev) => {
      const cur = prev[a.id] ?? initDraft(a);
      return { ...prev, [a.id]: { ...cur, final: value, manual: true } };
    });
  }

  /** بازگردانی نمره‌ی نهایی به جمع خودکار نمره‌ی سوالات */
  function resetFinalToSum(a: AttemptRow) {
    setDrafts((prev) => {
      const cur = prev[a.id] ?? initDraft(a);
      return {
        ...prev,
        [a.id]: {
          ...cur,
          final: String(gradesSumOf(cur.grades)),
          manual: false,
        },
      };
    });
  }

  /** ذخیره‌ی نمره‌ی همه‌ی سوالات + نمره‌ی نهایی (خودکار از جمع یا دستی) */
  async function handleSaveGrades(a: AttemptRow) {
    if (!questions) return;
    const draft = drafts[a.id] ?? initDraft(a);

    const grades: Record<string, number> = {};
    const attemptQuestions = questionsFor(a);
    for (let i = 0; i < attemptQuestions.length; i++) {
      const q = attemptQuestions[i];
      const v = parseFloat(draft.grades[q.id] ?? "");
      if (!Number.isFinite(v) || v < 0) {
        toast.error(`نمره‌ی سوال ${faDigits(i + 1)} معتبر نیست.`);
        return;
      }
      if (v > q.points + 0.001) {
        toast.error(
          `نمره‌ی سوال ${faDigits(i + 1)} نمی‌تواند بیش از ${faDigits(q.points)} باشد.`
        );
        return;
      }
      grades[q.id] = Math.min(v, q.points);
    }

    let finalScore: number | undefined;
    if (draft.manual) {
      const v = parseFloat(draft.final);
      if (!Number.isFinite(v) || v < 0) {
        toast.error("نمره‌ی نهایی معتبر نیست.");
        return;
      }
      if (v > a.totalPoints + 0.001) {
        toast.error(
          `نمره‌ی نهایی نمی‌تواند بیش از ${faDigits(a.totalPoints)} باشد.`
        );
        return;
      }
      finalScore = Math.min(v, a.totalPoints);
    }

    setGradingId(a.id);
    try {
      await apiFetch(`${apiBase}/${exam.id}/attempts`, {
        method: "PATCH",
        body: JSON.stringify({
          attemptId: a.id,
          grades,
          finalManual: draft.manual,
          finalScore,
        }),
      });
      toast.success("نمره‌های پاسخ‌برگه ذخیره شد.");
      // پیش‌نویس کنار می‌رود تا از داده‌ی تازه‌ی سرور دوباره ساخته شود
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[a.id];
        return next;
      });
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setGradingId(null);
    }
  }

  function describeUserAnswer(q: ExamQuestion, user: unknown): string {
    const opts = parseJsonField<Record<string, unknown>>(q.options, {});
    switch (q.type) {
      case "multiple_choice": {
        const list = (opts.options as string[]) ?? [];
        return typeof user === "number" && list[user] ? list[user] : "بی‌پاسخ";
      }
      case "true_false":
        return user === "true"
          ? "درست"
          : user === "false"
            ? "نادرست"
            : "بی‌پاسخ";
      case "fill_blank":
        return Array.isArray(user)
          ? (user as string[]).join(" / ")
          : "بی‌پاسخ";
      case "short_answer":
      case "essay":
        return typeof user === "string" && user.trim() ? user : "بی‌پاسخ";
      case "matching": {
        const left = (opts.left as string[]) ?? [];
        const right = (opts.right as string[]) ?? [];
        if (!Array.isArray(user)) return "بی‌پاسخ";
        return (user as number[])
          .map((v, i) => `${left[i] ?? "؟"} ← ${right[v] ?? "—"}`)
          .join("؛ ");
      }
      case "ordering": {
        const items = (opts.items as string[]) ?? [];
        if (!Array.isArray(user)) return "بی‌پاسخ";
        return (user as number[]).map((v) => items[v] ?? "؟").join(" ← ");
      }
      case "table_fill": {
        if (!user || typeof user !== "object") return "بی‌پاسخ";
        const headers = (opts.headers as string[]) ?? [];
        return Object.entries(user as Record<string, string>)
          .map(([k, v]) => {
            const c = parseInt(k.split(",")[1] ?? "0", 10);
            return `${headers[c] ?? k}: ${v}`;
          })
          .join("؛ ");
      }
      default:
        return "—";
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent expandable
        dir="rtl"
        className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-3xl"
      >
        <DialogHeader className="text-right">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
            پاسخ‌برگه‌های آزمون
            <span className="text-sm font-bold text-muted-foreground">
              «{exam.title}»
            </span>
          </DialogTitle>
          <DialogDescription>
            نمره‌ی کسب‌شده‌ی هر سوال قابل ویرایش است؛ نمره‌ی نهایی خودکار از
            جمع نمره‌ی سوالات به دست می‌آید و در صورت نیاز دستی هم قابل تغییر
            است.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-3 overflow-y-auto p-1">
          {attempts === null ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-2xl" />
              ))}
            </div>
          ) : attempts.length === 0 ? (
            <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/15 bg-foreground/[0.02] px-4 py-10 text-sm text-muted-foreground dark:border-white/15 dark:bg-white/[0.02]">
              هنوز کسی در این آزمون شرکت نکرده است.
            </p>
          ) : (
            (orderedAttempts ?? []).map((a) => {
              const expanded = expandedId === a.id;
              const answers = parseJsonField<Record<string, unknown>>(
                a.answers,
                {}
              );
              const draft = expanded
                ? (drafts[a.id] ?? initDraft(a))
                : null;
              const sum = draft ? gradesSumOf(draft.grades) : 0;
              const autoPerQuestion = expanded
                ? (autoGradeOf(a)?.perQuestion ?? [])
                : [];
              const autoEarned = new Map(
                autoPerQuestion.map((g) => [g.questionId, g] as const)
              );
              // نشان «شرکت مکرر» — کاربر بیش از یک نوبت در این آزمون داشته است
              const badge = attemptBadgeInfo.get(a.id);
              const isRepeatTaker = !!badge && badge.total > 1;
              // سوالات نیازمند تصحیح (تشریحی / سوالِ دارای فایل پاسخ) —
              // پیش‌فرضِ نمای بازشده فقط همین‌ها را نشان می‌دهد
              const pendingCount = expanded && questions
                ? questionsFor(a).filter(
                    (q) => (autoEarned.get(q.id)?.correct ?? null) === null
                  ).length
                : 0;
              const showAll = showAllQuestions[a.id] ?? pendingCount === 0;
              const visibleEntries = questions
                ? questionsFor(a)
                    .map((q, i) => ({ q, num: i + 1 }))
                    .filter(
                      ({ q }) =>
                        showAll || (autoEarned.get(q.id)?.correct ?? null) === null
                    )
                : [];
              return (
                <div
                  key={a.id}
                  className={cn(
                    "rounded-2xl border border-foreground/[0.1] bg-foreground/[0.02] dark:border-white/[0.1] dark:bg-white/[0.02]",
                    isRepeatTaker && "border-amber-500/25 dark:border-amber-400/20"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : a.id)}
                    className="flex w-full flex-wrap items-center gap-2 p-3 text-right"
                  >
                    <span className="text-sm font-black text-foreground">
                      {a.user.firstName} {a.user.lastName}
                    </span>
                    <span dir="ltr" className="text-xs text-muted-foreground">
                      {a.user.phone}
                    </span>
                    {isRepeatTaker && badge ? (
                      <Badge
                        variant="outline"
                        title="این کاربر بیش از یک بار در این آزمون شرکت کرده است — نوبت‌هایش کنار هم گروه شده‌اند"
                        className="border-amber-500/30 bg-amber-500/10 text-[0.6rem] text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      >
                        <Copy className="size-3" />
                        شرکت مکرر — نوبت {faDigits(badge.num)} از{" "}
                        {faDigits(badge.total)}
                      </Badge>
                    ) : null}
                    <span className="ms-auto flex items-center gap-2">
                      {a.hasEssay && a.score === null ? (
                        <Badge
                          variant="outline"
                          className="border-amber-500/30 bg-amber-500/10 text-[0.6rem] text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                        >
                          تشریحی — در انتظار تصحیح
                        </Badge>
                      ) : a.hasEssay ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/30 bg-emerald-500/10 text-[0.6rem] text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                        >
                          تشریحی — تصحیح‌شده
                        </Badge>
                      ) : null}
                      <Badge variant="outline" className="text-[0.6rem]">
                        <Clock className="size-3" />
                        {faDate(a.finishedAt ?? a.createdAt)}
                      </Badge>
                      {a.scoreManual ? (
                        <Badge variant="outline" className="text-[0.6rem]">
                          نمره‌ی دستی
                        </Badge>
                      ) : null}
                      <span className="text-xs font-black tabular-nums text-teal-700 dark:text-teal-300">
                        {faDigits(a.score ?? a.autoScore)} از{" "}
                        {faDigits(a.totalPoints)}
                      </span>
                      {expanded ? (
                        <ChevronUp className="size-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-4 text-muted-foreground" />
                      )}
                    </span>
                  </button>

                  {expanded && questions && draft ? (
                    <div className="space-y-3 border-t border-foreground/[0.07] p-4 dark:border-white/[0.07]">
                      {(a.answerFiles ?? []).some(f => !questionsFor(a).some(q => q.id === f.questionId)) && (
                        <div className="space-y-2 rounded-xl border border-border p-3"><p className="text-xs font-bold">فایل‌های پاسخ سوالات نسخه‌ی قبلی آزمون</p>
                          <AnswerFileGallery files={(a.answerFiles ?? []).filter(f => !questionsFor(a).some(q => q.id === f.questionId))} />
                        </div>
                      )}
                      {/* فیلتر سوالات: پیش‌فرض فقط سوالات نیازمند تصحیح (تشریحی/پیوست‌دار)؛
                          با «همه سوالات» سوالات تصحیح خودکار (مثل چهارگزینه‌ای) هم دیده می‌شوند */}
                      {pendingCount > 0 && questions ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-foreground/[0.07] bg-foreground/[0.02] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.02]">
                          <p className="text-[0.7rem] font-black leading-5 text-muted-foreground">
                            {showAll
                              ? `همه‌ی سوالات (${faDigits(questionsFor(a).length)})`
                              : `فقط سوالات نیازمند تصحیح (${faDigits(pendingCount)} از ${faDigits(questionsFor(a).length)})`}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 rounded-lg px-2.5 text-[0.65rem] font-black"
                            onClick={() =>
                              setShowAllQuestions((prev) => ({
                                ...prev,
                                [a.id]: !showAll,
                              }))
                            }
                          >
                            <ClipboardList className="size-3.5" />
                            {showAll ? "فقط سوالات نیازمند تصحیح" : "همه سوالات"}
                          </Button>
                        </div>
                      ) : null}
                      {visibleEntries.map(({ q, num }) => {
                        const user = answers[q.id];
                        const isEssay = q.type === "essay";
                        const autoG = autoEarned.get(q.id);
                        const raw = draft.grades[q.id] ?? "";
                        const earned = parseFloat(raw);
                        const edited =
                          autoG && Number.isFinite(earned)
                            ? Math.abs(earned - autoG.earned) > 0.005
                            : false;
                        const overMax =
                          Number.isFinite(earned) && earned > q.points + 0.001;
                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-foreground/[0.08] bg-background/60 p-3 dark:border-white/[0.08]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="text-sm font-bold leading-6 text-foreground">
                                <MathText
                                  as="span"
                                  value={`${faDigits(num)}. ${richTextPreview(q.text) || "—"}`}
                                />
                                <span className="ms-1 text-[0.62rem] font-medium text-muted-foreground">
                                  (
                                  {QUESTION_TYPE_LABELS[
                                    q.type as QuestionType
                                  ] ?? q.type}
                                  {" — "}
                                  {faDigits(q.points)} نمره)
                                </span>
                              </p>
                              {autoG ? (
                                autoG.correct === true ? (
                                  <Badge
                                    variant="outline"
                                    className="border-emerald-500/30 bg-emerald-500/10 text-[0.6rem] text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300"
                                  >
                                    درست
                                  </Badge>
                                ) : autoG.correct === false ? (
                                  <Badge
                                    variant="outline"
                                    className="border-red-500/30 bg-red-500/10 text-[0.6rem] text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300"
                                  >
                                    نادرست
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="border-amber-500/30 bg-amber-500/10 text-[0.6rem] text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                                  >
                                    در انتظار تصحیح
                                  </Badge>
                                )
                              ) : null}
                            </div>
                            <p className="mt-2 text-xs leading-6 text-muted-foreground">
                              <span className="font-bold">پاسخ کاربر: </span>
                              <MathText
                                as="bdi"
                                value={describeUserAnswer(q, user)}
                                className={cn("font-semibold", isEssay ? "text-foreground" : undefined)}
                              />
                            </p>
                            <AnswerFileGallery files={(a.answerFiles ?? []).filter(f => f.questionId === q.id)} />
                            {isEssay ? (
                              <p className="mt-1 text-[0.7rem] leading-5 text-muted-foreground">
                                پاسخ نمونه:{" "}
                                <MathText
                                  as="span"
                                  value={richTextPreview(parseJsonField<{ sample?: string }>(q.answer, {}).sample) || "—"}
                                />
                              </p>
                            ) : null}
                            {/* نمره‌ی کسب‌شده‌ی این سوال — قابل ویرایش مدیر */}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Label
                                htmlFor={`q-${a.id}-${q.id}`}
                                className="text-[0.7rem] font-bold"
                              >
                                نمره‌ی کسب‌شده:
                              </Label>
                              <Input
                                id={`q-${a.id}-${q.id}`}
                                type="number"
                                min={0}
                                max={q.points}
                                step={0.25}
                                dir="ltr"
                                className={cn(
                                  "h-8 w-20 rounded-lg",
                                  overMax &&
                                    "border-red-500/60 focus-visible:ring-red-500/40",
                                  !overMax && edited && "border-amber-500/60"
                                )}
                                value={raw}
                                onChange={(e) =>
                                  updateQuestionGrade(a, q.id, e.target.value)
                                }
                              />
                              <span className="text-[0.7rem] text-muted-foreground">
                                از {faDigits(q.points)}
                              </span>
                              {edited && autoG ? (
                                <Badge
                                  variant="outline"
                                  className="text-[0.6rem] text-amber-700 dark:text-amber-300"
                                >
                                  ویرایش مدیر — خودکار: {faDigits(autoG.earned)}
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}

                      {/* نمره‌ی نهایی — خودکار از جمع نمره‌ی سوالات یا دستی */}
                      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-teal-500/25 bg-teal-500/[0.04] p-3 dark:border-teal-400/20 dark:bg-teal-400/[0.03]">
                        <div className="space-y-1">
                          <Label
                            htmlFor={`final-${a.id}`}
                            className="text-xs font-bold"
                          >
                            نمره‌ی نهایی (از {faDigits(a.totalPoints)})
                          </Label>
                          <Input
                            id={`final-${a.id}`}
                            type="number"
                            min={0}
                            max={a.totalPoints}
                            step={0.25}
                            dir="ltr"
                            className="w-28"
                            value={draft.final}
                            onChange={(e) => updateFinal(a, e.target.value)}
                          />
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[0.6rem]",
                            draft.manual
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-300"
                              : "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:border-teal-400/40 dark:bg-teal-400/10 dark:text-teal-300"
                          )}
                        >
                          {draft.manual
                            ? "نمره‌ی دستی"
                            : "خودکار از جمع نمره‌ها"}
                        </Badge>
                        {draft.manual ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => resetFinalToSum(a)}
                          >
                            <Calculator className="size-4" />
                            بازگردانی به جمع خودکار
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          disabled={gradingId === a.id}
                          onClick={() => handleSaveGrades(a)}
                          className={cn("rounded-xl", btnGradient)}
                        >
                          {gradingId === a.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <ClipboardCheck className="size-4" />
                          )}
                          ثبت نمره‌ها
                        </Button>
                        <span className="ms-auto text-[0.65rem] text-muted-foreground">
                          جمع نمره‌ی سوالات: {faDigits(sum)} از{" "}
                          {faDigits(a.totalPoints)}
                          {a.hasEssay
                            ? ` — نمره‌ی خودکار سوالات عینی: ${faDigits(a.autoScore)}`
                            : ""}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="sm:justify-start">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="rounded-xl"
          >
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function ExamUploadSettings() {
  const [limits, setLimits] = useState<ExamUploadLimits>(DEFAULT_EXAM_UPLOAD_LIMITS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setLimits(await apiFetch<ExamUploadLimits>("/api/admin/exams/settings")); setReady(true); }
    catch (e) { toastApiError(e); setReady(false); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function save() {
    setSaving(true);
    try {
      setLimits(await apiFetch<ExamUploadLimits>("/api/admin/exams/settings", { method: "PATCH", body: JSON.stringify(limits) }));
      toast.success("تنظیمات آزمون ذخیره شد.");
    } catch (e) { toastApiError(e); } finally { setSaving(false); }
  }
  return (
    <div className="glass space-y-4 rounded-2xl border border-border p-4 sm:p-6">
      <h3 className="text-base font-black">تنظیمات ارسال فایل پاسخ آزمون</h3>
      {loading ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : !ready ?
        <Button variant="outline" onClick={() => void load()}>تلاش مجدد</Button> : <>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="exam-upload-size">حداکثر حجم هر فایل (مگابایت)</Label><Input id="exam-upload-size" type="number" min={1} max={MAX_EXAM_UPLOAD_MB} value={limits.maxMb} onChange={e => setLimits(v => ({ ...v, maxMb: Number(e.target.value) }))} /></div>
          <div className="space-y-2"><Label htmlFor="exam-upload-count">حداکثر تعداد فایل در کل یک پاسخ‌برگه</Label><Input id="exam-upload-count" type="number" min={1} max={MAX_EXAM_UPLOAD_FILES} value={limits.maxFiles} onChange={e => setLimits(v => ({ ...v, maxFiles: Number(e.target.value) }))} /></div>
        </div>
        <p className="text-xs leading-6 text-muted-foreground">محدودیت‌ها برای تمام آزمون‌ها اعمال می‌شوند. تصاویر و PDF فقط برای صاحب پاسخ‌برگه و افراد مجاز به تصحیح قابل دسترسی هستند. فایل‌های از قبل ثبت‌شده حذف نمی‌شوند.</p>
        <Button type="button" disabled={saving || !Number.isInteger(limits.maxMb) || limits.maxMb < 1 || limits.maxMb > MAX_EXAM_UPLOAD_MB || !Number.isInteger(limits.maxFiles) || limits.maxFiles < 1 || limits.maxFiles > MAX_EXAM_UPLOAD_FILES} onClick={() => void save()} className={cn("rounded-xl", btnGradient)}>{saving ? "در حال ذخیره..." : "ذخیره تنظیمات"}</Button>
      </>}
    </div>
  );
}
