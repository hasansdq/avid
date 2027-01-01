"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ClipboardCheck, ClipboardList, Copy, GraduationCap, Loader2, Pencil, Plus, Search, Trash2, Banknote, CalendarClock, Armchair, CalendarDays, Users, Columns3, Archive, ArchiveRestore, EllipsisVertical, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { CourseAttendancePage } from "@/components/admin/shared/course-attendance";
import { CourseLearnersPage } from "@/components/admin/shared/course-learners";
import { CourseGroupsDialog } from "@/components/admin/shared/course-groups-dialog";
import { CourseAssignmentsDialog } from "@/components/admin/shared/course-assignments-dialog";
import {
  CourseGroupsEditor,
  GROUP_CAPACITY_MAX,
  GROUPS_MAX,
  type GroupEditorPatch,
  type GroupEditorRow,
} from "@/components/admin/shared/course-groups-editor";
import { startDateToInput } from "@/lib/group-schedule";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { ImageUrlField, OptionalImage } from "@/components/admin/shared/image-url-field";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { PublishStatusSelect } from "@/components/admin/shared/publish-status-select";
import {
  SortableCard,
  SortableRows,
  SortableTableRow,
} from "@/components/admin/shared/sortable-rows";
import { btnGradient } from "@/components/admin/shared/styles";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import type {
  Course,
  CourseWithUsage,
} from "@/components/admin/types";
import {
  COURSE_ICON_OPTIONS,
  COURSE_LEVELS,
  COURSE_PUBLISH_STATUSES,
  COURSE_THEME_OPTIONS,
  COURSE_TYPES,
  coursePublishStatusOf,
  getCourseIcon,
  getCourseTheme,
  isCourseType,
  type CoursePublishStatus,
  type CourseType,
} from "@/lib/course-theme";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";
import { ageRangeLabel } from "@/lib/age";
import { RichTextField } from "@/components/rich/rich-text-field";

/**
 * پیش‌نویس گروه زمانی در فرم دوره — همان ساختار ردیف ویرایشگر مشترک
 * (کد گروه، تاریخ شروع، روزهای کلاس، ساعت کلاس، ظرفیت، بایگانی)؛
 * هنگام ذخیره‌ی فرم به سرور می‌رود. گروه‌های بایگانی‌شده هم بارگذاری
 * می‌شوند و در همان جدول (زیر جداکننده‌ی «بایگانی شده») دیده می‌شوند.
 */
type GroupDraft = GroupEditorRow;

/** فرم دوره — همه‌ی ورودی‌ها رشته هستند و هنگام ذخیره تبدیل می‌شوند */
interface CourseForm {
  title: string;
  description: string;
  category: string;
  type: CourseType;
  level: string;
  /**
   * گروه سنی مخاطبان دوره — دو فیلد عددی «از سن» و «تا سن» (سال).
   * سنِ نام‌نویس‌شونده (خود کاربر یا «شخص دیگر») باید داخل همین بازه باشد
   * تا ثبت‌نام ممکن شود؛ خالی/صفر یعنی بدون محدودیت از آن سمت. متن نمایشی
   * (مثلاً «۱۳ تا ۱۸ سال») از همین دو عدد ساخته می‌شود.
   */
  ageMin: string;
  ageMax: string;
  /** جنسیت مخاطبان دوره — mixed | female | male */
  gender: "mixed" | "female" | "male";
  /** تاریخ شروع دوره — متن آزاد (بدون تقویم)؛ مثلاً «هفته اول تیر ماه» */
  startDate: string;
  /** پیش‌نیازهای دوره — فهرست قابل گسترش از متن‌های کوتاه */
  prerequisites: string[];
  instructor: string;
  hours: string;
  sessions: string;
  // «قیمت (تومان)» از فرم حذف شده — ستون price پایگاه‌ داده با شهریه‌ی نقدی هم‌گام نگه داشته می‌شود
  cashTuition: string;
  installmentTuition: string;
  capacity: string;
  /** تعداد سیستم‌های موجود آموزشگاه (نفر) — صفر یعنی بدون محدودیت */
  systemCapacity: string;
  sortOrder: string;
  schedule: string;
  icon: string;
  /** تصویر شاخص دوره (آپلود یا آدرس) — خالی یعنی آیکون */
  imageUrl: string;
  theme: string;
  tag: string;
  /** وضعیت انتشار — منتشر شده / پیش‌نویس / پایان یافته */
  status: CoursePublishStatus;
  /** گروه‌های زمان‌بندی — برای دوره‌های حضوری و ترکیبی (حضوری و آنلاین) */
  groups: GroupDraft[];
  /** تعداد اقساط این دوره — فقط وقتی شهریه‌ی اقساطی مثبت است */
  installmentCount: string;
  /** فاصله‌ی روزانه‌ی اقساط از روز ثبت‌نام (روز) */
  installmentIntervalDays: string;
}

type TypeFilter = "all" | CourseType;

/** فیلتر وضعیت انتشار — «پایان یافته» سومین وضعیت است */
type StatusFilter = "all" | CoursePublishStatus;

/* — نمایش/مخفی‌کردن ستون‌های جدول (با ماندگاری در localStorage) — */

type ColKey =
  | "type"
  | "level"
  | "price"
  | "sessions"
  | "capacity"
  | "sortOrder"
  | "published";

interface ColumnDef {
  key: ColKey;
  label: string;
  /** ستون‌های پیش‌فرضِ مخفی: جلسات و ظرفیت */
  defaultVisible: boolean;
}

const COURSE_COLUMNS: ColumnDef[] = [
  { key: "type", label: "نوع", defaultVisible: true },
  { key: "level", label: "سطح", defaultVisible: true },
  { key: "price", label: "شهریه", defaultVisible: true },
  { key: "sessions", label: "جلسات", defaultVisible: false },
  { key: "capacity", label: "ظرفیت", defaultVisible: false },
  { key: "sortOrder", label: "ترتیب", defaultVisible: true },
  { key: "published", label: "وضعیت", defaultVisible: true },
];

const COLS_STORAGE_KEY = "avid_admin_course_cols";

const defaultVisibleCols = (): Record<ColKey, boolean> =>
  Object.fromEntries(
    COURSE_COLUMNS.map((c) => [c.key, c.defaultVisible])
  ) as Record<ColKey, boolean>;

function toInt(v: string): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : 0;
}

/** مبلغ تومانی با جداکننده‌ی هزارگان فارسی */
const faAmount = (n: number) => faDigits(n.toLocaleString("en-US"));

/** پیش‌فرض ظرفیت بر اساس نوع دوره (نفر) */
const DEFAULT_CAPACITY: Record<CourseType, string> = {
  inperson: "10",
  online: "20",
  hybrid: "20",
};

/** عنوان گروه بعدی بر اساس شمارش موجود */
const faGroupTitle = (n: number) => `گروه ${faDigits(n)}`;

/** گزینه‌های جنسیت مخاطبان دوره */
const COURSE_GENDERS: { value: "mixed" | "female" | "male"; label: string }[] = [
  { value: "mixed", label: "مختلط (همه)" },
  { value: "female", label: "خانم‌ها" },
  { value: "male", label: "آقایان" },
];

/** مقدار جنسیت دوره از دیتابیس — ناشناخته = مختلط */
function courseGenderValue(v: string | null | undefined): "mixed" | "female" | "male" {
  return v === "female" || v === "male" ? v : "mixed";
}

/** پیش‌نیازهای دوره از ستون JSON دیتابیس — به آرایه‌ی رشته‌ها */
function parsePrereqColumn(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== "string" || raw.trim() === "") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && item.trim() !== ""
    );
  } catch {
    return [];
  }
}

/** حداکثر تعداد پیش‌نیازهای هر دوره (هماهنگ با parseCourse سرور) */
const PREREQ_MAX = 10;

/** — پیش‌فرض تعداد اقساط دوره (طبق طرح سایت: سه‌قسطی) — */
const DEFAULT_INSTALLMENT_COUNT = 3;

/** — پیش‌فرض فاصله‌ی روزانه‌ی اقساط از روز ثبت‌نام — */
const DEFAULT_INSTALLMENT_INTERVAL_DAYS = 30;

/** حداکثر تعداد اقساط و حداکثر فاصله (روز) — هماهنگ با parseCourse سرور */
const INSTALLMENT_COUNT_MAX = 36;
const INSTALLMENT_INTERVAL_MAX = 365;

/** توزیع مبلغ کل طرح بین اقساط (سهم هر قسط برای پیش‌نمایش فرم) */
function installmentShares(
  total: number,
  count: number
): number[] {
  if (total <= 0 || count <= 0) return [];
  const first = Math.ceil(total / count);
  const remaining = total - first;
  const base = count > 1 ? Math.floor(remaining / (count - 1)) : 0;
  const last = count > 1 ? remaining - base * (count - 2) : 0;
  return Array.from(
    { length: count },
    (_, i) => (i === 0 ? first : i === count - 1 ? last : base)
  );
}

/** ماژول دوره‌ها — مدیریت دوره‌های آنلاین، حضوری و ترکیبی */
export function CoursesModule() {
  const [courses, setCourses] = useState<CourseWithUsage[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");

  // — نمایش/مخفی‌کردن ستون‌ها (جلسات و ظرفیت به‌طور پیش‌فرض مخفی) —
  const [visibleCols, setVisibleCols] = useState<Record<ColKey, boolean>>(
    defaultVisibleCols
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLS_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<Record<ColKey, boolean>>;
      setVisibleCols((prev) => ({ ...prev, ...saved }));
    } catch {
      // مقدار ذخیره‌شده خراب است — همان پیش‌فرض‌ها اعمال می‌شود
    }
  }, []);

  function toggleCol(key: ColKey) {
    setVisibleCols((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ذخیره‌سازی محلی در دسترس نیست — فقط همین نشست اعمال می‌شود
      }
      return next;
    });
  }

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CourseWithUsage | null>(null);
  const [form, setForm] = useState<CourseForm | null>(null);
  const [saving, setSaving] = useState(false);
  /** عنوان دوره‌ی مبدأ هنگام «کپی دوره» — برای نمایش در عنوان دیالوگ ایجاد */
  const [duplicatedFrom, setDuplicatedFrom] = useState<string | null>(null);

  // — دوره‌ی انتخاب‌شده برای صفحه‌ی حضور و غیاب —
  const [attendanceCourse, setAttendanceCourse] = useState<CourseWithUsage | null>(null);

  // — دوره‌ی انتخاب‌شده برای دیالوگ «تکالیف دوره» (ارسال تکلیف) —
  const [assignmentsCourse, setAssignmentsCourse] = useState<CourseWithUsage | null>(null);

  // — دوره‌ی انتخاب‌شده برای صفحه‌ی «لیست فراگیران» —
  const [learnersCourse, setLearnersCourse] = useState<CourseWithUsage | null>(null);
  /**
   * گروهِ کانونی صفحه‌ی فراگیران — وقتی از «گروه‌های بایگانی‌شده» گزینه‌ی
   * «مدیریت فراگیران» انتخاب می‌شود، لیست فقط فراگیران همان گروه را نشان
   * می‌دهد (قابل رفع با دکمه‌ی «نمایش همه‌ی گروه‌ها»).
   */
  const [learnersFocusGroupId, setLearnersFocusGroupId] = useState<string | null>(null);
  // — دوره‌ی انتخاب‌شده برای دیالوگ «مدیریت گروه ها» —
  const [groupsCourse, setGroupsCourse] = useState<CourseWithUsage | null>(null);
  /** باکس بازشونده‌ی «گروه‌های زمان‌بندی دوره» در فرم — پیش‌فرض بسته */
  const [groupsOpen, setGroupsOpen] = useState(false);
  /** دوره‌ی در انتظار تأیید حذف — منوی عملیات فقط همین را باز می‌کند */
  const [deleteTarget, setDeleteTarget] = useState<CourseWithUsage | null>(null);
  /** حذف در جریان است — دکمه‌های دیالوگ تأیید قفل می‌شوند */
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setCourses(await apiFetch<CourseWithUsage[]>("/api/admin/courses"));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!courses) return [];
    const q = search.trim();
    return courses.filter((c) => {
      if (typeFilter !== "all" && c.type !== typeFilter) return false;
      if (
        statusFilter !== "all" &&
        coursePublishStatusOf(c) !== statusFilter
      )
        return false;
      if (
        q &&
        !c.title.includes(q) &&
        !c.instructor.includes(q) &&
        !COURSE_PUBLISH_STATUSES[coursePublishStatusOf(c)].label.includes(q)
      )
        return false;
      return true;
    });
  }, [courses, typeFilter, statusFilter, search]);

  // — صفحه‌ی «لیست فراگیران» — با کلیک روی آیکون فراگیران هر دوره باز
  // می‌شود و با «بازگشت» به لیست برمی‌گردد
  if (learnersCourse) {
    return (
      <CourseLearnersPage
        course={learnersCourse}
        focusGroupId={learnersFocusGroupId}
        onBack={() => {
          setLearnersCourse(null);
          setLearnersFocusGroupId(null);
        }}
      />
    );
  }

  // — صفحه‌ی حضور و غیاب — با کلیک روی هر دوره باز می‌شود و با «بازگشت» به لیست برمی‌گردد
  if (attendanceCourse) {
    return (
      <CourseAttendancePage
        course={attendanceCourse}
        onBack={() => setAttendanceCourse(null)}
      />
    );
  }

  function openCreate() {
    setEditing(null);
    setDuplicatedFrom(null);
    const nextOrder = courses ? courses.length + 1 : 1;
    setForm({
      title: "",
      description: "",
      category: "",
      type: "online",
      level: COURSE_LEVELS[0],
      ageMin: "",
      ageMax: "",
      gender: "mixed",
      startDate: "",
      prerequisites: [],
      instructor: "",
      hours: "0",
      sessions: "0",
      cashTuition: "10000000",
      installmentTuition: "12000000",
      capacity: DEFAULT_CAPACITY.online,
      systemCapacity: "0",
      sortOrder: String(nextOrder),
      schedule: "",
      icon: "Sparkles",
      imageUrl: "",
      theme: "teal",
      tag: "",
      status: "published",
      groups: [],
      // پیش‌فرض: سه قسط با فاصله‌ی ۳۰ روزه از روز ثبت‌نام
      installmentCount: String(DEFAULT_INSTALLMENT_COUNT),
      installmentIntervalDays: String(DEFAULT_INSTALLMENT_INTERVAL_DAYS),
    });
    setGroupsOpen(false);
    setDialogOpen(true);
  }

  function openEdit(course: CourseWithUsage) {
    setEditing(course);
    setDuplicatedFrom(null);
    setForm({
      title: course.title,
      description: course.description,
      category: course.category,
      type: isCourseType(course.type) ? course.type : "online",
      level: course.level,
      ageMin: course.ageMin != null ? String(course.ageMin) : "",
      ageMax: course.ageMax != null ? String(course.ageMax) : "",
      gender: courseGenderValue(course.gender),
      startDate: course.startDate ?? "",
      prerequisites: parsePrereqColumn(course.prerequisites),
      instructor: course.instructor,
      hours: String(course.hours),
      sessions: String(course.sessions),
      cashTuition: String(course.cashTuition),
      installmentTuition: String(course.installmentTuition),
      capacity: String(course.capacity),
      systemCapacity: String(course.systemCapacity),
      sortOrder: String(course.sortOrder),
      schedule: course.schedule,
      icon: course.icon,
      imageUrl: course.imageUrl ?? "",
      theme: course.theme,
      tag: course.tag ?? "",
      status: coursePublishStatusOf(course),
      // همه‌ی گروه‌ها (فعال و بایگانی‌شده) در فرم بارگذاری می‌شوند — همان جدول
      // مشترک با پنجره‌ی «مدیریت گروه ها»؛ گروه بایگانی‌شده با «خروج از بایگانی»
      // در همین فرم دوباره فعال می‌شود و با ذخیره‌ی فرم ثبت می‌گردد
      groups: (course.groups ?? []).map((g) => ({
        key: g.id,
        id: g.id,
        title: g.title,
        startDate: g.startDate ? startDateToInput(new Date(g.startDate)) : "",
        daysOfWeek: g.daysOfWeek ?? "",
        time: g.time ?? "",
        capacity: g.capacity,
        archived: g.archived,
        enrolledCount: g.enrolledCount,
        legacySchedule: g.schedule,
      })),
      // طرح اقساط دوره: تعداد و فاصله‌ی روزانه از روز ثبت‌نام
      installmentCount: String(
        course.installmentCount > 0
          ? course.installmentCount
          : DEFAULT_INSTALLMENT_COUNT
      ),
      installmentIntervalDays: String(
        course.installmentIntervalDays > 0
          ? course.installmentIntervalDays
          : DEFAULT_INSTALLMENT_INTERVAL_DAYS
      ),
    });
    setGroupsOpen(false);
    setDialogOpen(true);
  }

  /**
   * کپی دوره برای برگزاری مجدد — فرم ایجاد با محتوای دوره‌ی مبدا پیش‌پر
   * می‌شود (گروه‌ها و قالب اقساط بدون شناسه، تا رکوردهای تازه ساخته شوند و
   * ثبت‌نام‌های دوره‌ی قبلی دست‌نخورده بمانند). کپی همیشه «پیش‌نویس» است تا
   * مدیر پس از ویرایش (تاریخ‌ها، ظرفیت و…) آن را منتشر کند؛ دوره‌ی قبلی
   * حذف یا تغییر نمی‌کند.
   */
  function openDuplicate(course: CourseWithUsage) {
    setEditing(null);
    setDuplicatedFrom(course.title);
    const nextOrder = courses ? courses.length + 1 : 1;
    setForm({
      title: `${course.title} — کپی`.slice(0, 120),
      description: course.description,
      category: course.category,
      type: isCourseType(course.type) ? course.type : "online",
      level: course.level,
      ageMin: course.ageMin != null ? String(course.ageMin) : "",
      ageMax: course.ageMax != null ? String(course.ageMax) : "",
      gender: courseGenderValue(course.gender),
      startDate: course.startDate ?? "",
      prerequisites: parsePrereqColumn(course.prerequisites),
      instructor: course.instructor,
      hours: String(course.hours),
      sessions: String(course.sessions),
      cashTuition: String(course.cashTuition),
      installmentTuition: String(course.installmentTuition),
      capacity: String(course.capacity),
      systemCapacity: String(course.systemCapacity),
      sortOrder: String(nextOrder),
      schedule: course.schedule,
      icon: course.icon,
      imageUrl: course.imageUrl ?? "",
      theme: course.theme,
      tag: course.tag ?? "",
      // کپی همیشه به‌صورت پیش‌نویس ساخته می‌شود؛ انتشار با ویرایش مدیر
      status: "draft",
      // شناسه‌ی گروه‌ها عمداً حفظ نمی‌شود — گروه‌های تازه ساخته می‌شوند؛
      // گروه‌های بایگانی‌شده‌ی دوره‌ی مبدأ کپی نمی‌شوند (تاریخچه‌ی دوره‌ی قبلی‌اند)
      groups: (course.groups ?? [])
        .filter((g) => !g.archived)
        .map((g, i) => ({
          key: `copy-${i}-${g.id}`,
          id: null,
          title: g.title,
          startDate: g.startDate ? startDateToInput(new Date(g.startDate)) : "",
          daysOfWeek: g.daysOfWeek ?? "",
          time: g.time ?? "",
          capacity: g.capacity,
          archived: false,
          legacySchedule: g.schedule,
        })),
      // طرح اقساط دوره: تعداد و فاصله‌ی روزانه از روز ثبت‌نام
      installmentCount: String(
        course.installmentCount > 0
          ? course.installmentCount
          : DEFAULT_INSTALLMENT_COUNT
      ),
      installmentIntervalDays: String(
        course.installmentIntervalDays > 0
          ? course.installmentIntervalDays
          : DEFAULT_INSTALLMENT_INTERVAL_DAYS
      ),
    });
    setGroupsOpen(false);
    setDialogOpen(true);
  }

  const set = <K extends keyof CourseForm>(key: K, value: CourseForm[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  /* — گروه‌های زمان‌بندی (دوره‌ی حضوری) — پیش‌نویس محلی؛ با ذخیره‌ی فرم ثبت می‌شود — */

  /** تغییر یک ردیف گروه (بر اساس کلید پایدار) — از ویرایشگر مشترک صدا زده می‌شود */
  const patchGroup = (row: GroupEditorRow, patch: GroupEditorPatch) => {
    setForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.key === row.key ? { ...g, ...patch } : g
        ),
      };
    });
  };

  /** افزودن گروه جدید به پیش‌نویس — شماره‌گذاری گروه‌های فعال */
  const addGroup = () => {
    setForm((prev) => {
      if (!prev) return prev;
      const n = prev.groups.filter((g) => !g.archived).length + 1;
      const draft: GroupDraft = {
        key: `new-${Date.now()}-${n}`,
        id: null,
        title: faGroupTitle(n),
        startDate: "",
        daysOfWeek: "",
        time: "",
        capacity: toInt(DEFAULT_CAPACITY.inperson),
        archived: false,
      };
      return { ...prev, groups: [...prev.groups, draft] };
    });
  };

  /**
   * بایگانی گروه از فرم — گروهِ ذخیره‌شده با archived:true در ذخیره‌ی فرم به
   * سرور می‌رود (ثبت‌نام‌هایش دست‌نخورده می‌مانند) و در جدول به بخش «بایگانی
   * شده» می‌رود؛ گروه تازه‌ساخت (بدون id) مستقیم حذف می‌شود.
   */
  const archiveGroup = (row: GroupEditorRow) => {
    if (!row.id) {
      setForm((prev) =>
        prev
          ? { ...prev, groups: prev.groups.filter((g) => g.key !== row.key) }
          : prev
      );
      return;
    }
    patchGroup(row, { archived: true });
  };

  /** خروج گروه بایگانی‌شده از بایگانی (قبل از ذخیره) — با ذخیره‌ی فرم ثبت می‌شود */
  const restoreGroup = (row: GroupEditorRow) => {
    patchGroup(row, { archived: false });
  };

  /** حذف گروه از پیش‌نویس فرم — گروهِ دارای ثبت‌نام فعال در سرور حذف نمی‌شود (۴۰۹) */
  const removeGroup = (row: GroupEditorRow) => {
    setForm((prev) =>
      prev ? { ...prev, groups: prev.groups.filter((g) => g.key !== row.key) } : prev
    );
  };

  /* — طرح اقساط دوره (وقتی شهریه‌ی اقساطی مثبت است) — سررسیدها از روز
     ثبت‌نام با فاصله‌ی روزانه‌ی تعیین‌شده ساخته می‌شوند و در handleSave
     اعتبارسنجی می‌شوند — */

  /** گروه‌های فعالِ فرم — مجموع ظرفیتشان ظرفیت دوره را می‌سازد */
  const activeGroups = (form?.groups ?? []).filter((g) => !g.archived);
  /** گروه‌های بایگانی‌شده در فرم — در همان جدول زیر جداکننده نمایش داده می‌شوند */
  const archivedGroups = (form?.groups ?? []).filter((g) => g.archived);

  /** مجموع ظرفیت گروه‌های فعال (نفر) */
  const groupsCapacitySum = activeGroups.reduce(
    (sum, g) => sum + toInt(String(g.capacity)),
    0
  );

  /**
   * تغییر نوع دوره در حالت «ایجاد» — اگر ظرفیت هنوز دست‌کاری نشده باشد
   * (۰ یا یکی از پیش‌فرض‌ها)، به پیش‌فرض نوع جدید می‌رود: حضوری ۱۰ / آنلاین ۲۰.
   * برای حضوری و ترکیبی، اگر گروهی تعریف نشده یک گروه پیش‌فرض ساخته می‌شود.
   */
  function changeType(nextType: CourseType) {
    if (!form) return;
    // آنلاین گروه ندارد؛ حضوری و ترکیبی گروه‌دار می‌شوند (گروه پیش‌فرض در نبود گروه فعال)
    const nextGroups =
      nextType === "online"
        ? []
        : form.groups.filter((g) => !g.archived).length === 0
          ? [
              ...form.groups,
              {
                key: `new-${Date.now()}-1`,
                id: null,
                title: faGroupTitle(1),
                startDate: "",
                daysOfWeek: "",
                time: "",
                capacity: toInt(DEFAULT_CAPACITY.inperson),
                archived: false,
              },
            ]
          : form.groups;
    setForm({
      ...form,
      type: nextType,
      groups: nextGroups,
    });
    if (!editing) {
      const untouched = ["0", ...Object.values(DEFAULT_CAPACITY)].includes(
        form.capacity
      );
      if (untouched) set("capacity", DEFAULT_CAPACITY[nextType]);
    }
  }

  /**
   * تغییر وضعیت انتشار/پایان دوره از جدول (منوی وضعیت ردیف) — بهینه‌با
   * روال آپدیت + بازگشت در صورت خطا.
   * «پایان یافته» = published:false + finished:true → دوره از سایت حذف
   * و در پنل دانشجویانِ همان دوره «پایان یافته» نشان داده می‌شود.
   */
  async function setCourseStatus(
    course: CourseWithUsage,
    next: CoursePublishStatus
  ) {
    const prev = coursePublishStatusOf(course);
    if (prev === next) return;

    setCourses(
      (p) =>
        p?.map((c) =>
          c.id === course.id
            ? {
                ...c,
                published: next === "published",
                finished: next === "finished",
              }
              : c
        ) ?? p
    );
    try {
      await apiFetch<Course>(`/api/admin/courses/${course.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...course,
          published: next === "published",
          finished: next === "finished",
        }),
      });
      toast.success(
        next === "finished"
          ? `دوره «${course.title}» پایان یافته اعلام شد؛ از فهرست سایت حذف و در پنل دانشجویانِ همین دوره «پایان یافته» نمایش داده می‌شود.`
          : next === "published"
            ? "دوره فعال شد و در فرم پیش‌ثبت‌نام نمایش داده می‌شود"
            : "دوره غیرفعال شد و از فرم پیش‌ثبت‌نام حذف می‌شود"
      );
    } catch (error) {
      setCourses(
        (p) =>
          p?.map((c) =>
            c.id === course.id
              ? {
                  ...c,
                  published: prev === "published",
                  finished: prev === "finished",
                }
              : c
          ) ?? p
      );
      toastApiError(error);
    }
  }

  async function handleDelete(course: Course) {
    try {
      await apiFetch(`/api/admin/courses/${course.id}`, { method: "DELETE" });
      toast.success(`دوره «${course.title}» حذف شد`);
      await load();
    } catch (error) {
      toastApiError(error);
      throw error; // دیالوگ تأیید باز بماند
    }
  }

  /* ————— جابه‌جایی با کشیدن و رها کردن ————— */

  // فقط وقتی هیچ فیلتر/جستجویی فعال نیست، ترتیب قابل تغییر است
  const canReorder =
    typeFilter === "all" && statusFilter === "all" && search.trim() === "";

  /** ذخیره‌ی ترتیب جدید دوره‌ها — به‌روی کور محلی، در خطا بازگشت */
  async function handleReorder(orderedIds: string[]): Promise<void> {
    const prev = courses;
    if (!prev) return;
    const byId = new Map(prev.map((c) => [c.id, c]));
    const next = orderedIds
      .map((id) => byId.get(id))
      .filter((c): c is CourseWithUsage => c !== undefined);
    setCourses(next);
    try {
      await apiFetch("/api/admin/courses/reorder", {
        method: "POST",
        body: JSON.stringify({ ids: orderedIds }),
      });
      toast.success("ترتیب دوره‌ها ذخیره شد.");
    } catch (error) {
      toastApiError(error);
      setCourses(prev);
    }
  }

  async function handleSave() {
    if (!form || saving) return;
    const title = form.title.trim();
    const description = form.description.trim();
    if (title.length < 2 || title.length > 120) {
      toast.error("عنوان دوره باید بین ۲ تا ۱۲۰ نویسه باشد.");
      return;
    }
    if (description.length < 5 || description.length > 600) {
      toast.error("توضیحات دوره باید بین ۵ تا ۶۰۰ نویسه باشد.");
      return;
    }

    // — گروه‌های زمان‌بندی (حضوری) — همه‌ی ردیف‌ها (فعال و بایگانی‌شده) با فیلدهای
    // ساخت‌یافته ارسال می‌شوند؛ سرور متن نمایشی schedule را از تاریخ/روزها/ساعت
    // بازسازی می‌کند و گروهِ علامت‌خورده را بایگانی می‌کند (حذف نمی‌شود)
    const groups = form.groups.map((g, i) => {
      const hasStructured = Boolean(g.startDate || g.daysOfWeek || g.time);
      // گروهی که در سرور فیلد ساخت‌یافته داشته و اکنون همه‌اش پاک شده هم کلیدهای
      // ساخت‌یافته (خالی) می‌فرستد تا سرور آن‌ها را پاک کند؛ گروهِ متنیِ دست‌نخورده
      // فقط متن قبلی را می‌فرستد تا سرور آن را دست‌نخورده نگه دارد
      const orig = editing?.groups?.find((eg) => eg.id === g.id);
      const origStructured = Boolean(
        orig && (orig.startDate || orig.daysOfWeek || orig.time)
      );
      const sendStructured = hasStructured || origStructured;
      return {
        ...(g.id ? { id: g.id } : {}),
        title: g.title.trim(),
        // بدون فیلد ساخت‌یافته، متن نمایشی قبلی دست‌نخورده می‌ماند
        schedule: origStructured ? "" : (g.legacySchedule ?? "").trim(),
        capacity: toInt(String(g.capacity)),
        sortOrder: i,
        ...(g.archived && g.id ? { archived: true } : {}),
        ...(sendStructured
          ? {
              startDate: g.startDate || "",
              daysOfWeek: g.daysOfWeek,
              time: g.time,
            }
          : {}),
      };
    });
    // گروه‌های فعال — ظرفیت دوره از مجموع ظرفیت همین گروه‌ها ساخته می‌شود
    const activeSaveGroups = groups.filter((g) => !g.archived);
    if (groups.some((g) => g.title.length < 1 || g.title.length > 60)) {
      toast.error("کد هر گروه باید ۱ تا ۶۰ نویسه باشد (مثلاً: گروه ۱ یا A-۱).");
      return;
    }
    if (groups.some((g) => g.capacity < 0 || g.capacity > GROUP_CAPACITY_MAX)) {
      toast.error(
        `ظرفیت هر گروه باید بین ۰ تا ${faDigits(GROUP_CAPACITY_MAX)} نفر باشد.`
      );
      return;
    }
    if (activeSaveGroups.length > GROUPS_MAX) {
      toast.error(`حداکثر ${faDigits(GROUPS_MAX)} گروه فعال برای هر دوره.`);
      return;
    }

    const numbers = {
      hours: toInt(form.hours),
      sessions: toInt(form.sessions),
      // «کارآموزان» از فرم حذف شده — عدد نمایشی فعلی حفظ می‌شود (ایجاد = ۰)
      students: editing ? editing.students : 0,
      // «قیمت» از فرم حذف شده — برای سازگاری، ستون price همان شهریه‌ی نقدی را دنبال می‌کند
      price: toInt(form.cashTuition),
      cashTuition: toInt(form.cashTuition),
      installmentTuition: toInt(form.installmentTuition),
      capacity:
        form.type !== "online" && activeSaveGroups.length > 0
          ? activeSaveGroups.reduce((sum, g) => sum + g.capacity, 0)
          : toInt(form.capacity),
      systemCapacity: toInt(form.systemCapacity),
      sortOrder: toInt(form.sortOrder),
    };
    if (Object.values(numbers).some((n) => n < 0)) {
      toast.error("مقادیر عددی نمی‌توانند منفی باشند.");
      return;
    }

    // — بازه‌ی سنی مجاز ثبت‌نام — هر دو باید بین ۰ تا ۱۲۰ باشند و «از»
    // نمی‌تواند از «تا» بیشتر باشد (صفر/خالی = بدون محدودیت از آن سمت) —
    const ageMin = toInt(form.ageMin);
    const ageMax = toInt(form.ageMax);
    if (ageMin < 0 || ageMin > 120 || ageMax < 0 || ageMax > 120) {
      toast.error("سنین دوره باید بین ۰ تا ۱۲۰ سال باشند.");
      return;
    }
    if (ageMin > 0 && ageMax > 0 && ageMin > ageMax) {
      toast.error("حداقل سن دوره نمی‌تواند از حداکثر سن بیشتر باشد.");
      return;
    }
    // صفر = بدون گزینه اقساطی؛ مقدار مثبت نمی‌تواند کمتر از نقدی باشد
    if (
      numbers.installmentTuition > 0 &&
      numbers.installmentTuition < numbers.cashTuition
    ) {
      toast.error(
        "مبلغ کل اقساطی نمی‌تواند کمتر از شهریه‌ی نقدی همین دوره باشد."
      );
      return;
    }

    // — اعتبارسنجی طرح اقساط (وقتی گزینه اقساطی فعال است) — تعداد و فاصله‌ی
    // روزانه‌ی اقساط از روز ثبت‌نام؛ سررسید هر قسط خودکار محاسبه می‌شود —
    const installmentCount =
      numbers.installmentTuition > 0 ? toInt(form.installmentCount) : 0;
    const installmentIntervalDays = toInt(form.installmentIntervalDays);
    if (numbers.installmentTuition > 0) {
      if (installmentCount < 1 || installmentCount > INSTALLMENT_COUNT_MAX) {
        toast.error(
          `تعداد اقساط باید بین ۱ تا ${faDigits(INSTALLMENT_COUNT_MAX)} باشد.`
        );
        return;
      }
      if (
        installmentIntervalDays < 1 ||
        installmentIntervalDays > INSTALLMENT_INTERVAL_MAX
      ) {
        toast.error(
          `فاصله‌ی اقساط باید بین ۱ تا ${faDigits(INSTALLMENT_INTERVAL_MAX)} روز باشد.`
        );
        return;
      }
    }

    // — اعتبارسنجی پیش‌نیازها — متن‌های خالی کنار گذاشته می‌شوند و تعداد
    // محدود است؛ متن‌های تکراری حذف می‌شوند —
    const prerequisites = form.prerequisites
      .map((p) => p.trim())
      .filter((p, i, arr) => p !== "" && arr.indexOf(p) === i)
      .slice(0, PREREQ_MAX);

    const payload = {
      title,
      description,
      category: form.category.trim() || "عمومی",
      type: form.type,
      level: form.level,
      // بازه‌ی سنی مجاز ثبت‌نام — صفر/خالی = بدون محدودیت از آن سمت؛
      // متن نمایشی گروه سنی در سرور از همین بازه ساخته می‌شود
      ageMin: toInt(form.ageMin),
      ageMax: toInt(form.ageMax),
      gender: form.gender,
      startDate: form.startDate.trim(),
      prerequisites,
      instructor: form.instructor.trim(),
      ...numbers,
      installmentCount: installmentCount > 0 ? installmentCount : DEFAULT_INSTALLMENT_COUNT,
      installmentIntervalDays:
        installmentIntervalDays > 0
          ? installmentIntervalDays
          : DEFAULT_INSTALLMENT_INTERVAL_DAYS,
      schedule: form.schedule.trim(),
      icon: form.icon,
      imageUrl: form.imageUrl.trim(),
      theme: form.theme,
      tag: form.tag.trim() || null,
      published: form.status === "published",
      finished: form.status === "finished",
      groups,
    };

    setSaving(true);
    try {
      if (editing) {
        await apiFetch<Course>(`/api/admin/courses/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("دوره با موفقیت ویرایش شد");
      } else {
        await apiFetch<Course>("/api/admin/courses", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success(
          duplicatedFrom
            ? "کپی دوره به‌صورت «پیش‌نویس» ایجاد شد؛ پس از ویرایش، از منوی وضعیت آن را منتشر کنید"
            : "دوره جدید ایجاد شد"
        );
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  const FormIcon = form ? getCourseIcon(form.icon) : null;
  const formTheme = form ? getCourseTheme(form.theme) : null;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="دوره‌ها"
        description="مدیریت دوره‌های آنلاین، حضوری و ترکیبی آکادمی — ایجاد، ویرایش، انتشار و حذف."
      >
        <Button
          onClick={openCreate}
          className={`rounded-xl ${btnGradient}`}
        >
          <Plus className="size-4" />
          افزودن دوره
        </Button>
      </ModuleHeader>

      {/* فیلترها */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <Select
          value={typeFilter}
          onValueChange={(v) => setTypeFilter(v as TypeFilter)}
        >
          <SelectTrigger className="w-full sm:w-36" aria-label="فیلتر نوع دوره">
            <SelectValue placeholder="نوع دوره" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه دوره‌ها</SelectItem>
            <SelectItem value="online">آنلاین</SelectItem>
            <SelectItem value="inperson">حضوری</SelectItem>
            <SelectItem value="hybrid">حضوری و آنلاین</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as StatusFilter)}
        >
          <SelectTrigger
            className="w-full sm:w-36"
            aria-label="فیلتر وضعیت دوره"
          >
            <SelectValue placeholder="وضعیت" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه وضعیت‌ها</SelectItem>
            {(Object.keys(COURSE_PUBLISH_STATUSES) as CoursePublishStatus[]).map(
              (key) => (
                <SelectItem key={key} value={key}>
                  {COURSE_PUBLISH_STATUSES[key].label}
                </SelectItem>
              )
            )}
          </SelectContent>
        </Select>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عنوان، مدرس یا وضعیت..."
            className="ps-10"
            aria-label="جستجوی دوره"
          />
        </div>
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <p className="text-xs text-muted-foreground">
            {faDigits(filtered.length)} دوره
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg text-xs font-bold"
                aria-label="نمایش و مخفی‌کردن ستون‌های جدول"
              >
                <Columns3 className="size-4" />
                ستون‌ها
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {COURSE_COLUMNS.map((col) => (
                <DropdownMenuCheckboxItem
                  key={col.key}
                  checked={visibleCols[col.key]}
                  onCheckedChange={() => toggleCol(col.key)}
                  onSelect={(e) => e.preventDefault()}
                  className="text-xs"
                >
                  {col.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* جدول (دسکتاپ) + کارت (موبایل) */}
      {loading && !courses ? (
        <>
          <div className="hidden md:block">
            <TableSkeleton rows={5} cols={8} />
          </div>
          <div className="space-y-3 md:hidden" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="glass h-28 animate-pulse rounded-2xl" />
            ))}
          </div>
        </>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="دوره‌ای یافت نشد"
          description={
            courses && courses.length > 0
              ? "فیلترها را تغییر دهید یا عبارت دیگری جستجو کنید."
              : "هنوز دوره‌ای ثبت نشده است؛ اولین دوره آموزشی را ایجاد کنید."
          }
        >
          {(!courses || courses.length === 0) && (
            <Button onClick={openCreate} size="sm" className={`rounded-xl ${btnGradient}`}>
              <Plus className="size-4" />
              افزودن اولین دوره
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          {/* — جدول دسکتاپ — */}
          <SortableRows
            ids={filtered.map((c) => c.id)}
            onReorder={(ids) => void handleReorder(ids)}
            disabled={!canReorder}
          >
          <div className="glass hidden overflow-hidden rounded-2xl md:block">
            <div className="max-h-[70vh] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {canReorder ? (
                      <TableHead className="w-10">
                        <span className="sr-only">تغییر ترتیب</span>
                      </TableHead>
                    ) : null}
                    <TableHead>دوره</TableHead>
                    {visibleCols.type ? <TableHead>نوع</TableHead> : null}
                    {visibleCols.level ? <TableHead>سطح</TableHead> : null}
                    {visibleCols.price ? <TableHead>شهریه</TableHead> : null}
                    {visibleCols.sessions ? <TableHead>جلسات</TableHead> : null}
                    {visibleCols.capacity ? <TableHead>ظرفیت</TableHead> : null}
                    {visibleCols.sortOrder ? <TableHead>ترتیب</TableHead> : null}
                    {visibleCols.published ? <TableHead>وضعیت</TableHead> : null}
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((course) => {
                    const type =
                      COURSE_TYPES[isCourseType(course.type) ? course.type : "online"];
                    const TypeIcon = type.icon;
                    const theme = getCourseTheme(course.theme);
                    const Icon = getCourseIcon(course.icon);
                    return (
                      <SortableTableRow key={course.id} id={course.id} enabled={canReorder}>
                        <TableCell className="max-w-56 p-1">
                          {/* عنوان دوره — کلیک: صفحه‌ی حضور و غیاب */}
                          <button
                            type="button"
                            onClick={() => setAttendanceCourse(course)}
                            title="حضور و غیاب دوره"
                            aria-label={`حضور و غیاب دوره ${course.title}`}
                            className="group flex w-full items-center gap-3 rounded-xl p-1 text-start outline-none transition-colors hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {course.imageUrl?.trim() ? (
                              <OptionalImage
                                src={course.imageUrl}
                                alt={`تصویر دوره ${course.title}`}
                                fallback={
                                  <span
                                    className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${theme.tile}`}
                                  >
                                    <Icon className="size-5 text-white" strokeWidth={1.9} />
                                  </span>
                                }
                                sizes="40px"
                                className="size-10 shrink-0 rounded-xl border border-border shadow-md"
                              />
                            ) : (
                              <span
                                className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${theme.tile}`}
                              >
                                <Icon className="size-5 text-white" strokeWidth={1.9} />
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-foreground transition-colors group-hover:text-teal-600 dark:group-hover:text-teal-300">
                                {course.title}
                              </p>
                              <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                {course.category}
                                <ClipboardCheck
                                  className="size-3 shrink-0 text-teal-500/70 opacity-0 transition-opacity group-hover:opacity-100 dark:text-teal-300/70"
                                  aria-hidden
                                />
                              </p>
                            </div>
                          </button>
                        </TableCell>
                        {visibleCols.type ? (
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={`gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.65rem] font-bold ${type.badge}`}
                            >
                              <TypeIcon className="size-3" />
                              {type.label}
                            </Badge>
                          </TableCell>
                        ) : null}
                        {visibleCols.level ? (
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {course.level}
                          </TableCell>
                        ) : null}
                        {visibleCols.price ? (
                          <TableCell>
                            <div className="space-y-0.5">
                              {course.cashTuition === 0 ? (
                                <Badge className="rounded-full border-0 bg-emerald-500/15 px-2.5 py-1 text-[0.65rem] font-black text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                                  رایگان
                                </Badge>
                              ) : (
                                <span className="whitespace-nowrap text-sm font-bold text-emerald-700 dark:text-emerald-300">
                                  {faAmount(course.cashTuition)}{" "}
                                  <span className="text-[0.6rem] font-medium text-muted-foreground">
                                    تومان
                                  </span>
                                </span>
                              )}
                              {/* شهریه‌ی اختصاصی پیش‌ثبت‌نام */}
                              <p
                                className="whitespace-nowrap text-[0.6rem] font-semibold text-muted-foreground"
                                title="شهریه نقدی و کل اقساطی همین دوره"
                              >
                                {course.cashTuition > 0 ||
                                course.installmentTuition > 0 ? (
                                  <>
                                    نقدی {faAmount(course.cashTuition)}
                                    {course.installmentTuition > 0
                                      ? ` · اقساطی ${faAmount(
                                          course.installmentTuition
                                        )} (${faDigits(
                                          course.installmentCount > 0
                                            ? course.installmentCount
                                            : 3
                                        )} قسط)`
                                      : ""}
                                  </>
                                ) : (
                                  "بدون شهریه"
                                )}
                              </p>
                            </div>
                          </TableCell>
                        ) : null}
                        {visibleCols.sessions ? (
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {faDigits(course.sessions)} جلسه ·{" "}
                            {faDigits(course.hours)} ساعت
                          </TableCell>
                        ) : null}
                        {visibleCols.capacity ? (
                          <TableCell>
                            {(() => {
                              // گروه‌های فعال — بایگانی‌شده‌ها در شمار ظرفیت/تعداد گروه نیستند
                              const active =
                                course.groups?.filter((g) => !g.archived) ?? [];
                              const archivedCount =
                                (course.groups?.length ?? 0) - active.length;
                              return (course.type !== "online" && active.length > 0) ||
                                course.capacity > 0 ? (
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="whitespace-nowrap text-xs font-bold tabular-nums text-foreground"
                                    title={
                                      active.length
                                        ? active
                                            .map(
                                              (g) =>
                                                `${g.title}${g.schedule ? ` (${g.schedule})` : ""}: ${faDigits(g.enrolledCount ?? 0)}/${faDigits(g.capacity)}`
                                            )
                                            .join(" · ")
                                        : undefined
                                    }
                                  >
                                    <span
                                      className={
                                        (course.enrolledCount ?? 0) >= course.capacity &&
                                        course.capacity > 0
                                          ? "text-red-600 dark:text-red-400"
                                          : undefined
                                      }
                                    >
                                      {faDigits(course.enrolledCount ?? 0)}
                                    </span>
                                    <span className="text-muted-foreground">
                                      {" / "}
                                      {faDigits(course.capacity)}
                                    </span>
                                  </span>
                                  {active.length ? (
                                    <Badge className="rounded-full border-0 bg-violet-500/15 px-2 py-0.5 text-[0.6rem] font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300" title="گروه‌های زمان‌بندی فعال این دوره">
                                      {faDigits(active.length)} گروه
                                    </Badge>
                                  ) : null}
                                  {archivedCount > 0 ? (
                                    <Badge
                                      className="rounded-full border-0 bg-slate-500/15 px-2 py-0.5 text-[0.6rem] font-black text-slate-700 dark:bg-slate-400/15 dark:text-slate-200"
                                      title={`${faDigits(archivedCount)} گروه بایگانی‌شده — از منوی عملیات دوره قابل مشاهده/فعال‌سازی است`}
                                    >
                                      <Archive className="size-3" />
                                      {faDigits(archivedCount)} بایگانی
                                    </Badge>
                                  ) : null}
                                  {course.capacity > 0 &&
                                  (course.enrolledCount ?? 0) >= course.capacity ? (
                                    <Badge className="rounded-full border-0 bg-red-500/15 px-2 py-0.5 text-[0.6rem] font-black text-red-700 dark:bg-red-400/15 dark:text-red-300">
                                      <Armchair className="size-3" />
                                      تکمیل
                                    </Badge>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  بدون محدودیت
                                </span>
                              );
                            })()}
                          </TableCell>
                        ) : null}
                        {visibleCols.sortOrder ? (
                          <TableCell className="text-xs text-muted-foreground">
                            {faDigits(course.sortOrder)}
                          </TableCell>
                        ) : null}
                        {visibleCols.published ? (
                          <TableCell>
                            <CourseStatusMenu
                              course={course}
                              onPick={(next) =>
                                void setCourseStatus(course, next)
                              }
                            />
                          </TableCell>
                        ) : null}
                        <TableCell className="text-left">
                          <div className="flex items-center justify-end gap-1">
                            {course.type !== "online" ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`مدیریت گروه‌های دوره ${course.title}`}
                                title="مدیریت گروه ها"
                                onClick={() => setGroupsCourse(course)}
                                className="text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground"
                              >
                                <CalendarClock className="size-4" />
                              </Button>
                            ) : null}
                            <CourseActionsMenu
                              course={course}
                              onLearners={() => {
                                setLearnersFocusGroupId(null);
                                setLearnersCourse(course);
                              }}
                              onAttendance={() => setAttendanceCourse(course)}
                              onAssignments={() => setAssignmentsCourse(course)}
                              onDuplicate={() => openDuplicate(course)}
                              onEdit={() => openEdit(course)}
                              onDelete={() => setDeleteTarget(course)}
                            />
                          </div>
                        </TableCell>
                      </SortableTableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
          </SortableRows>

          {/* — کارت‌های موبایل (قابل ویرایش و حذف) — */}
          <SortableRows
            ids={filtered.map((c) => c.id)}
            onReorder={(ids) => void handleReorder(ids)}
            disabled={!canReorder}
          >
            <ul className="space-y-3 md:hidden">
            {filtered.map((course) => {
              const type =
                COURSE_TYPES[isCourseType(course.type) ? course.type : "online"];
              const TypeIcon = type.icon;
              const theme = getCourseTheme(course.theme);
              const Icon = getCourseIcon(course.icon);
              const iconTile = (
                <span
                  className={`flex size-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${theme.tile}`}
                >
                  <Icon className="size-7 text-white" strokeWidth={1.9} />
                </span>
              );
              return (
                <SortableCard
                  key={course.id}
                  id={course.id}
                  enabled={canReorder}
                  className="glass rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3">
                    {course.imageUrl?.trim() ? (
                      <OptionalImage
                        src={course.imageUrl}
                        alt={`تصویر دوره ${course.title}`}
                        fallback={iconTile}
                        sizes="64px"
                        className="size-16 shrink-0 rounded-xl border border-border shadow-md"
                      />
                    ) : (
                      iconTile
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        {/* عنوان دوره — کلیک: صفحه‌ی حضور و غیاب */}
                        <button
                          type="button"
                          onClick={() => setAttendanceCourse(course)}
                          title="حضور و غیاب دوره"
                          aria-label={`حضور و غیاب دوره ${course.title}`}
                          className="group min-w-0 rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <p className="truncate text-sm font-black text-foreground transition-colors group-hover:text-teal-600 dark:group-hover:text-teal-300">
                            {course.title}
                          </p>
                          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                            {course.category}
                            <ClipboardCheck
                              className="size-3 shrink-0 text-teal-500/70 opacity-0 transition-opacity group-hover:opacity-100 dark:text-teal-300/70"
                              aria-hidden
                            />
                          </p>
                        </button>
                        {visibleCols.published ? (
                          <CourseStatusMenu
                            course={course}
                            onPick={(next) =>
                              void setCourseStatus(course, next)
                            }
                          />
                        ) : null}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={`gap-1 rounded-full px-2.5 py-1 text-[0.6rem] font-bold ${type.badge}`}
                        >
                          <TypeIcon className="size-3" />
                          {type.label}
                        </Badge>
                        {visibleCols.level ? (
                          <Badge
                            variant="outline"
                            className="rounded-full border-foreground/15 bg-foreground/[0.04] px-2.5 py-1 text-[0.6rem] font-bold text-muted-foreground"
                          >
                            {course.level}
                          </Badge>
                        ) : null}
                        {visibleCols.price ? (
                          course.cashTuition === 0 ? (
                            <Badge className="rounded-full border-0 bg-emerald-500/15 px-2.5 py-1 text-[0.6rem] font-black text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                              رایگان
                            </Badge>
                          ) : (
                            <span className="whitespace-nowrap text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              {faAmount(course.cashTuition)}
                              <span className="text-[0.6rem] font-medium text-muted-foreground">
                                {" "}
                                تومان
                              </span>
                            </span>
                          )
                        ) : null}
                        {visibleCols.sessions ? (
                          <span className="rounded-full bg-foreground/[0.05] px-2 py-1 text-[0.6rem] font-semibold text-muted-foreground">
                            {faDigits(course.sessions)} جلسه · {faDigits(course.hours)} ساعت
                          </span>
                        ) : null}
                        {visibleCols.capacity ? (
                          (() => {
                            const active =
                              course.groups?.filter((g) => !g.archived) ?? [];
                            const archivedCount =
                              (course.groups?.length ?? 0) - active.length;
                            return (course.type !== "online" && active.length > 0) ||
                              course.capacity > 0 ? (
                              <span
                                className={`rounded-full px-2 py-1 text-[0.6rem] font-bold tabular-nums ${
                                  course.capacity > 0 &&
                                  (course.enrolledCount ?? 0) >= course.capacity
                                    ? "bg-red-500/15 text-red-700 dark:bg-red-400/15 dark:text-red-300"
                                    : "bg-foreground/[0.05] text-muted-foreground"
                                }`}
                                title={
                                  active.length
                                    ? active
                                        .map(
                                          (g) =>
                                            `${g.title}${g.schedule ? ` (${g.schedule})` : ""}: ${faDigits(g.enrolledCount ?? 0)}/${faDigits(g.capacity)}`
                                        )
                                        .join(" · ")
                                    : undefined
                                }
                              >
                                {faDigits(course.enrolledCount ?? 0)} / {faDigits(course.capacity)}
                                {active.length
                                  ? ` · ${faDigits(active.length)} گروه`
                                  : ""}
                                {archivedCount > 0
                                  ? ` · ${faDigits(archivedCount)} بایگانی`
                                  : ""}
                              </span>
                            ) : (
                              <span className="rounded-full bg-foreground/[0.05] px-2 py-1 text-[0.6rem] font-semibold text-muted-foreground">
                                بدون محدودیت
                              </span>
                            );
                          })()
                        ) : null}
                        {visibleCols.sortOrder ? (
                          <span className="rounded-full bg-foreground/[0.05] px-2 py-1 text-[0.6rem] font-semibold text-muted-foreground">
                            ترتیب {faDigits(course.sortOrder)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* عملیات — یک دکمه که منوی کشویی عملیات را باز می‌کند */}
                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-foreground/[0.07] pt-3 dark:border-white/[0.07]">
                    {course.type !== "online" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`مدیریت گروه‌های دوره ${course.title}`}
                        className="h-11 rounded-xl px-3 text-xs font-bold"
                        onClick={() => setGroupsCourse(course)}
                      >
                        <CalendarClock className="size-4" />
                        گروه‌ها
                      </Button>
                    ) : null}
                    <CourseActionsMenu
                      course={course}
                      mobile
                      onLearners={() => {
                        setLearnersFocusGroupId(null);
                        setLearnersCourse(course);
                      }}
                      onAttendance={() => setAttendanceCourse(course)}
                      onAssignments={() => setAssignmentsCourse(course)}
                      onDuplicate={() => openDuplicate(course)}
                      onEdit={() => openEdit(course)}
                      onDelete={() => setDeleteTarget(course)}
                    />
                  </div>
                </SortableCard>
              );
            })}
            </ul>
          </SortableRows>
        </>
      )}

      {/* دیالوگ ایجاد/ویرایش */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent expandable dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-4xl">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              {editing
                ? "ویرایش دوره"
                : duplicatedFrom
                  ? "کپی دوره — برگزاری مجدد"
                  : "ایجاد دوره جدید"}
            </DialogTitle>
          </DialogHeader>

          {form && FormIcon && formTheme ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="عنوان دوره" htmlFor="course-title">
                  <Input
                    id="course-title"
                    value={form.title}
                    onChange={(e) => set("title", e.target.value)}
                    placeholder="مثلاً: دوره جامع هوش مصنوعی"
                    maxLength={120}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="توضیحات" htmlFor="course-description">
                  {/* توضیحات — ویرایشگر متن کلاسیک */}
                  <RichTextField
                    id="course-description"
                    value={form.description}
                    onChange={(v) => set("description", v)}
                    placeholder="توضیح کوتاهی درباره محتوا و نتایج دوره..."
                    minHeight={140}
                    maxChars={600}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <ImageUrlField
                  id="course-imageUrl"
                  label="تصویر دوره (اختیاری)"
                  value={form.imageUrl}
                  onChange={(v) => set("imageUrl", v)}
                  section="courses"
                  previewClassName="h-[90px] w-40"
                  previewAlt="پیش‌نمایش تصویر دوره"
                />
              </div>
              <Field label="دسته‌بندی" htmlFor="course-category">
                <Input
                  id="course-category"
                  value={form.category}
                  onChange={(e) => set("category", e.target.value)}
                  placeholder="مثلاً: هوش مصنوعی"
                />
              </Field>
              <Field label="نوع دوره" htmlFor="course-type">
                <Select
                  value={form.type}
                  onValueChange={(v) => changeType(v as CourseType)}
                >
                  <SelectTrigger id="course-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="online">آنلاین</SelectItem>
                    <SelectItem value="inperson">حضوری</SelectItem>
                    <SelectItem value="hybrid">حضوری و آنلاین</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="سطح دوره" htmlFor="course-level">
                <Select
                  value={form.level}
                  onValueChange={(v) => set("level", v)}
                >
                  <SelectTrigger id="course-level" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COURSE_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        {level}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="مدرس" htmlFor="course-instructor">
                <Input
                  id="course-instructor"
                  value={form.instructor}
                  onChange={(e) => set("instructor", e.target.value)}
                  placeholder="نام مدرس دوره"
                />
              </Field>
              <Field
                label="گروه سنی (سال)"
                htmlFor="course-age-min"
              >
                <div className="flex items-center gap-2">
                  <Input
                    id="course-age-min"
                    type="number"
                    min={0}
                    max={120}
                    inputMode="numeric"
                    value={form.ageMin}
                    onChange={(e) =>
                      set(
                        "ageMin",
                        e.target.value.replace(/[^\d]/g, "").slice(0, 3)
                      )
                    }
                    placeholder="از (مثلاً ۱۳)"
                    className="h-10 text-center tabular-nums"
                  />
                  <span className="shrink-0 select-none text-xs font-black text-muted-foreground">
                    تا
                  </span>
                  <Input
                    id="course-age-max"
                    type="number"
                    min={0}
                    max={120}
                    inputMode="numeric"
                    value={form.ageMax}
                    onChange={(e) =>
                      set(
                        "ageMax",
                        e.target.value.replace(/[^\d]/g, "").slice(0, 3)
                      )
                    }
                    placeholder="تا (مثلاً ۱۸)"
                    className="h-10 text-center tabular-nums"
                  />
                  <span className="shrink-0 select-none text-xs font-black text-muted-foreground">
                    سال
                  </span>
                </div>
                {form.ageMin || form.ageMax ? (
                  <p className="mt-1.5 text-[0.65rem] font-bold leading-5 text-teal-700 dark:text-teal-300">
                    نمایش در سایت:{" "}
                    {ageRangeLabel(
                      toInt(form.ageMin) || null,
                      toInt(form.ageMax) || null
                    ) || "—"}
                  </p>
                ) : null}
              </Field>
              <Field
                label="جنسیت مخاطبان دوره"
                htmlFor="course-gender"
              >
                <Select
                  value={form.gender}
                  onValueChange={(v) =>
                    set("gender", v as CourseForm["gender"])
                  }
                >
                  <SelectTrigger id="course-gender" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COURSE_GENDERS.map((g) => (
                      <SelectItem key={g.value} value={g.value}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field
                label="تاریخ شروع دوره (اختیاری)"
                htmlFor="course-startDate"
              >
                <Input
                  id="course-startDate"
                  value={form.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                  placeholder="مثلاً: هفته اول تیر ماه"
                  maxLength={80}
                />
              </Field>

              {/* پیش‌نیازهای دوره — فهرست قابل گسترش (حداکثر ۱۰ مورد) */}
              <div className="space-y-3 rounded-xl border border-teal-500/25 bg-teal-500/[0.04] p-4 sm:col-span-2 dark:border-teal-400/20 dark:bg-teal-400/[0.04]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black text-foreground">
                    پیش‌نیازهای دوره (اختیاری)
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={form.prerequisites.length >= PREREQ_MAX}
                    onClick={() =>
                      set("prerequisites", [...form.prerequisites, ""])
                    }
                    className="h-8 rounded-lg border-teal-500/30 px-2.5 text-[0.65rem] font-black text-teal-700 hover:bg-teal-500/10 disabled:opacity-50 dark:border-teal-400/30 dark:text-teal-300 dark:hover:bg-teal-400/10"
                  >
                    <Plus className="size-3.5" />
                    افزودن پیش‌نیاز
                  </Button>
                </div>
                {form.prerequisites.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-foreground/20 bg-foreground/[0.02] px-3.5 py-3 text-[0.65rem] font-semibold leading-5 text-muted-foreground dark:border-white/20 dark:bg-white/[0.02]">
                    هنوز پیش‌نیازی تعریف نشده است؛ با دکمه‌ی «افزودن پیش‌نیاز»
                    مورد اول را اضافه کنید (مثلاً «آشنایی مقدماتی با کامپیوتر»).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {form.prerequisites.map((p, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="flex size-7 shrink-0 select-none items-center justify-center rounded-lg bg-foreground/[0.05] text-[0.65rem] font-black text-muted-foreground dark:bg-white/[0.06]">
                          {faDigits(i + 1)}
                        </span>
                        <Input
                          value={p}
                          onChange={(e) =>
                            set(
                              "prerequisites",
                              form.prerequisites.map((item, idx) =>
                                idx === i ? e.target.value : item
                              )
                            )
                          }
                          placeholder="مثلاً: آشنایی مقدماتی با کامپیوتر"
                          maxLength={120}
                          className="h-9"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={`حذف پیش‌نیاز ${faDigits(i + 1)}`}
                          onClick={() =>
                            set(
                              "prerequisites",
                              form.prerequisites.filter((_, idx) => idx !== i)
                            )
                          }
                          className="size-9 shrink-0 rounded-lg text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-400/10"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {form.type !== "online" ? (
                <div className="overflow-hidden rounded-xl border border-violet-500/25 bg-violet-500/[0.04] dark:border-violet-400/20 dark:bg-violet-400/[0.04] sm:col-span-2">
                  {/* سربرگ باکس — کلیک: باز/بستن لیست گروه‌ها (پیش‌فرض بسته، بدون اشغال فضا) */}
                  <button
                    type="button"
                    onClick={() => setGroupsOpen((o) => !o)}
                    aria-expanded={groupsOpen}
                    aria-controls="course-groups-panel"
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors hover:bg-violet-500/[0.06] dark:hover:bg-violet-400/[0.08]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-700 dark:bg-violet-400/15 dark:text-violet-200">
                        <CalendarDays className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black text-foreground">
                          {form.type === "hybrid"
                            ? "گروه‌های زمان‌بندی بخش حضوری دوره"
                            : "گروه‌های زمان‌بندی دوره"}
                        </span>
                        <span className="block text-[0.65rem] leading-5 text-muted-foreground">
                          {faDigits(activeGroups.length)} گروه فعال
                          {archivedGroups.length > 0
                            ? ` · ${faDigits(archivedGroups.length)} بایگانی‌شده`
                            : ""}
                          {" · "}مجموع ظرفیت {faDigits(groupsCapacitySum)} نفر
                          {activeGroups.length === 0
                            ? " — بدون گروه فعال، ظرفیت کلی دوره مبناست"
                            : ""}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="select-none rounded-full border border-foreground/10 bg-foreground/[0.04] px-2.5 py-1 text-[0.65rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                        {groupsOpen ? "بستن" : "مشاهده"}
                      </span>
                      <ChevronDown
                        className={cn(
                          "size-4 text-muted-foreground transition-transform",
                          groupsOpen && "rotate-180"
                        )}
                      />
                    </span>
                  </button>

                  {groupsOpen ? (
                    <div
                      id="course-groups-panel"
                      className="space-y-3 border-t border-violet-500/20 p-3 dark:border-violet-400/15"
                    >
                      <CourseGroupsEditor
                        rows={form.groups}
                        emptyHint="هنوز گروهی تعریف نشده است؛ با دکمه‌ی «افزودن گروه جدید» اولین گروه را بسازید."
                        onPatch={patchGroup}
                        onAdd={addGroup}
                        onDelete={removeGroup}
                        onArchive={archiveGroup}
                        onRestore={restoreGroup}
                        onLearners={(row) => {
                          if (!row.id || !editing) return;
                          // باز کردن لیست فراگیران همین گروه — فرم بسته می‌شود
                          setDialogOpen(false);
                          setLearnersFocusGroupId(row.id);
                          setLearnersCourse(editing);
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* اعداد */}
              <div className="grid grid-cols-2 gap-4 sm:col-span-2 sm:grid-cols-3">
                <Field label="ساعت" htmlFor="course-hours">
                  <Input
                    id="course-hours"
                    type="number"
                    min={0}
                    value={form.hours}
                    onChange={(e) => set("hours", e.target.value)}
                  />
                </Field>
                <Field label="جلسات" htmlFor="course-sessions">
                  <Input
                    id="course-sessions"
                    type="number"
                    min={0}
                    value={form.sessions}
                    onChange={(e) => set("sessions", e.target.value)}
                  />
                </Field>
                <Field
                  label="ظرفیت دوره (نفر)"
                  htmlFor="course-capacity"
                >
                  {form.type !== "online" && activeGroups.length > 0 ? (
                    <div className="flex h-9 items-center justify-between rounded-md border border-foreground/[0.08] bg-foreground/[0.02] px-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
                      <span className="text-sm font-black tabular-nums text-foreground">
                        {faDigits(groupsCapacitySum)}
                      </span>
                      <span className="text-[0.6rem] font-bold text-muted-foreground">
                        مجموع {faDigits(activeGroups.length)} گروه فعال
                      </span>
                    </div>
                  ) : (
                    <Input
                      id="course-capacity"
                      type="number"
                      min={0}
                      value={form.capacity}
                      onChange={(e) => set("capacity", e.target.value)}
                    />
                  )}
                </Field>
                <Field
                  label="تعداد سیستم‌های موجود (نفر)"
                  htmlFor="course-systemCapacity"
                >
                  <Input
                    id="course-systemCapacity"
                    type="number"
                    min={0}
                    value={form.systemCapacity}
                    onChange={(e) => set("systemCapacity", e.target.value)}
                  />
                </Field>
                <Field label="ترتیب نمایش" htmlFor="course-sortOrder">
                  <Input
                    id="course-sortOrder"
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => set("sortOrder", e.target.value)}
                  />
                </Field>
              </div>

              {/* شهریه‌ی اختصاصی دوره — مبالغ پرداخت پیش‌ثبت‌نام */}
              <div className="space-y-3 rounded-xl border border-teal-500/25 bg-teal-500/[0.05] p-4 sm:col-span-2 dark:border-teal-400/20 dark:bg-teal-400/[0.05]">
                <div className="flex items-center gap-2">
                  <Banknote className="size-4 text-teal-600 dark:text-teal-300" />
                  <p className="text-xs font-black text-foreground">
                    شهریه‌ی پرداخت پیش‌ثبت‌نام این دوره
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field
                    label="شهریه نقدی (تومان)"
                    htmlFor="course-cashTuition"

                  >
                    <Input
                      id="course-cashTuition"
                      type="number"
                      min={0}
                      value={form.cashTuition}
                      onChange={(e) => set("cashTuition", e.target.value)}
                      placeholder="10000000"
                    />
                  </Field>
                  <Field
                    label="شهریه کل اقساطی (تومان)"
                    htmlFor="course-installmentTuition"

                  >
                    <Input
                      id="course-installmentTuition"
                      type="number"
                      min={0}
                      value={form.installmentTuition}
                      onChange={(e) => set("installmentTuition", e.target.value)}
                      placeholder="12000000"
                    />
                  </Field>
                </div>
              </div>

              {/* — طرح اقساطی دوره: تعداد و فاصله‌ی روزانه از روز ثبت‌نام — */}
              {form.installmentTuition.trim() !== "" &&
              toInt(form.installmentTuition) > 0 ? (
                <div className="space-y-4 rounded-xl border border-violet-500/25 bg-violet-500/[0.04] p-4 sm:col-span-2 dark:border-violet-400/20 dark:bg-violet-400/[0.04]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="size-4 text-violet-600 dark:text-violet-300" />
                      <p className="text-xs font-black text-foreground">
                        طرح اقساطی این دوره — فاصله‌ی اقساط از روز ثبت‌نام
                      </p>
                    </div>
                  </div>

                  {/* تعداد اقساط + فاصله‌ی روزانه */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="course-inst-count"
                        className="text-[0.65rem] font-black text-muted-foreground"
                      >
                        تعداد اقساط
                      </Label>
                      <Input
                        id="course-inst-count"
                        type="number"
                        min={1}
                        max={INSTALLMENT_COUNT_MAX}
                        value={form.installmentCount}
                        onChange={(e) =>
                          set("installmentCount", e.target.value)
                        }
                        dir="ltr"
                        className="h-10 rounded-lg bg-foreground/[0.03] text-center text-sm font-black dark:bg-white/[0.04]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="course-inst-interval"
                        className="text-[0.65rem] font-black text-muted-foreground"
                      >
                        فاصله‌ی هر قسط از قسط قبل (روز)
                      </Label>
                      <Input
                        id="course-inst-interval"
                        type="number"
                        min={1}
                        max={INSTALLMENT_INTERVAL_MAX}
                        value={form.installmentIntervalDays}
                        onChange={(e) =>
                          set("installmentIntervalDays", e.target.value)
                        }
                        dir="ltr"
                        className="h-10 rounded-lg bg-foreground/[0.03] text-center text-sm font-black dark:bg-white/[0.04]"
                      />
                    </div>
                  </div>

                  {/* پیش‌نمایش طرح: سررسید هر قسط نسبت به روز ثبت‌نام + سهم مبلغ */}
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {Array.from(
                      { length: Math.min(INSTALLMENT_COUNT_MAX, Math.max(1, toInt(form.installmentCount) || 1)) },
                      (_, i) => {
                        const count = Math.max(1, toInt(form.installmentCount) || 1);
                        const shares = installmentShares(
                          toInt(form.installmentTuition),
                          count
                        );
                        const amount = shares[i] ?? 0;
                        const gap = Math.max(1, toInt(form.installmentIntervalDays) || 1);
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-3 rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-3 dark:border-white/[0.08] dark:bg-white/[0.02]"
                          >
                            <span
                              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-xs font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300"
                              aria-hidden
                            >
                              {faDigits(i + 1)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[0.7rem] font-black leading-5 text-foreground">
                                {i === 0
                                  ? "لحظه‌ی ثبت‌نام (پرداخت در فرم)"
                                  : `${faDigits(i * gap)} روز بعد از ثبت‌نام`}
                              </p>
                              <p className="mt-1 text-[0.6rem] font-bold leading-4 text-muted-foreground">
                                سهم:{" "}
                                <span className="tabular-nums text-foreground">
                                  {faAmount(amount)} تومان
                                </span>
                              </p>
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              ) : null}

              {/* آیکون و تم */}
              <Field label="آیکون دوره" htmlFor="course-icon">
                <div className="flex items-center gap-3">
                  <Select
                    value={form.icon}
                    onValueChange={(v) => set("icon", v)}
                  >
                    <SelectTrigger id="course-icon" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      {COURSE_ICON_OPTIONS.map((option) => {
                        const OptionIcon = getCourseIcon(option.value);
                        return (
                          <SelectItem key={option.value} value={option.value}>
                            <OptionIcon className="size-4" />
                            {option.label}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${formTheme.tile}`}
                    aria-hidden
                  >
                    <FormIcon className="size-5 text-white" strokeWidth={1.9} />
                  </span>
                </div>
              </Field>
              <Field label="تم رنگی" htmlFor="course-theme">
                <div className="flex items-center gap-3">
                  <Select
                    value={form.theme}
                    onValueChange={(v) => set("theme", v)}
                  >
                    <SelectTrigger id="course-theme" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COURSE_THEME_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          <span
                            className={`size-3.5 rounded-full bg-gradient-to-br ${option.tile}`}
                            aria-hidden
                          />
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span
                    className={`size-10 shrink-0 rounded-xl bg-gradient-to-br shadow-md ${formTheme.tile}`}
                    aria-hidden
                  />
                </div>
              </Field>

              <div className="sm:col-span-2">
                <Field
                  label="برچسب ویژه"
                  htmlFor="course-tag"
                >
                  <Input
                    id="course-tag"
                    value={form.tag}
                    onChange={(e) => set("tag", e.target.value)}
                    placeholder="مثلاً: پرمخاطب — خالی = بدون برچسب"
                    maxLength={40}
                  />
                </Field>
              </div>

              {/* وضعیت انتشار: منتشر شده (در سایت) / پیش‌نویس (فقط پنل مدیر) /
                  پایان یافته (دوره تمام‌شده — از سایت حذف و در پنل دانشجویان نمایش) */}
              <div className="sm:col-span-2">
                <Field label="وضعیت انتشار" htmlFor="course-status-published">
                  <PublishStatusSelect
                    id="course-status"
                    value={form.status}
                    onChange={(v) => set("status", v)}
                    allowFinished
                  />
                </Field>
              </div>
            </div>
          ) : null}

          <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <Button
              onClick={handleSave}
              disabled={saving}
              className={`rounded-xl ${btnGradient}`}
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              {editing ? "ذخیره تغییرات" : "ایجاد دوره"}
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

      {/* دیالوگ تأیید حذف — از آیتم «حذف» منوی عملیات باز می‌شود */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}
      >
        <AlertDialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-base">حذف دوره</AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              {deleteTarget
                ? `دوره‌ی «${deleteTarget.title}» برای همیشه حذف می‌شود. مطمئن هستید؟`
                : "این دوره برای همیشه حذف می‌شود. مطمئن هستید؟"}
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

      {/* دیالوگ «مدیریت گروه ها» — یکپارچه‌سازی گروه‌های فعال و بایگانی‌شده */}
      <CourseGroupsDialog
        course={groupsCourse}
        onOpenChange={(o) => !o && setGroupsCourse(null)}
        onChanged={load}
        onManageLearners={(groupId) => {
          setGroupsCourse(null);
          setLearnersFocusGroupId(groupId);
          if (groupsCourse) setLearnersCourse(groupsCourse);
        }}
      />

      {/* دیالوگ «تکالیف دوره» — ارسال تکلیف به کل دوره یا گروه‌های انتخابی */}
      <CourseAssignmentsDialog
        course={
          assignmentsCourse
            ? {
                id: assignmentsCourse.id,
                title: assignmentsCourse.title,
                groups: (assignmentsCourse.groups ?? [])
                  .filter((g) => !g.archived)
                  .map((g) => ({ id: g.id, title: g.title })),
              }
            : null
        }
        onOpenChange={(o) => !o && setAssignmentsCourse(null)}
      />
    </div>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? (
        <p className="text-[0.7rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* ————————————————— منوی وضعیت دوره (ردیف جدول/کارت موبایل) ————————————————— */

/**
 * نشان و منوی تغییر وضعیت انتشار دوره — سه حالت:
 * منتشر شده / پیش‌نویس / پایان یافته.
 * «پایان یافته» = دوره تمام‌شده؛ از سایت حذف و در پنل دانشجویانِ
 * همان دوره با نشان «پایان یافته» نمایش داده می‌شود.
 */
function CourseStatusMenu({
  course,
  onPick,
}: {
  course: { published: boolean; finished: boolean };
  onPick: (next: CoursePublishStatus) => void;
}) {
  const current = coursePublishStatusOf(course);
  const meta = COURSE_PUBLISH_STATUSES[current];
  const StatusIcon = meta.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-haspopup="menu"
          aria-label={`وضعیت دوره: ${meta.label} — برای تغییر کلیک کنید`}
          title="تغییر وضعیت دوره"
          className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.65rem] font-black outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring ${meta.badge}`}
        >
          <StatusIcon className="size-3" aria-hidden />
          {meta.label}
          <ChevronDown className="size-3 opacity-70" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {(Object.keys(COURSE_PUBLISH_STATUSES) as CoursePublishStatus[]).map(
          (key) => {
            const option = COURSE_PUBLISH_STATUSES[key];
            const OptionIcon = option.icon;
            const active = key === current;
            return (
              <DropdownMenuItem
                key={key}
                onClick={() => onPick(key)}
                className="gap-2 py-2.5 text-xs"
                aria-label={`اعلام ${option.label}`}
              >
                <OptionIcon className="size-3.5 shrink-0" aria-hidden />
                <span className="font-bold">{option.label}</span>
                {active ? (
                  <Check className="ms-auto size-3.5 shrink-0" aria-hidden />
                ) : null}
              </DropdownMenuItem>
            );
          }
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ————————————————— منوی عملیات هر دوره (ردیف جدول/کارت موبایل) ————————————————— */

/**
 * منوی کشویی عملیات هر دوره — یک دکمه (آیکون «⋯» در جدول، دکمه‌ی «عملیات»
 * در کارت موبایل) که با کلیک همه‌ی عملیات دوره را نشان می‌دهد:
 * لیست فراگیران · حضور و غیاب · کپی · ویرایش · گروه‌های بایگانی‌شده (فقط
 * دوره‌های حضوری/ترکیبی) · حذف. آیتم «گروه‌های بایگانی‌شده» فقط در این منو
 * است و در پنجره‌ی ویرایش دوره نشان داده نمی‌شود.
 */
function CourseActionsMenu({
  course,
  mobile = false,
  onLearners,
  onAttendance,
  onAssignments,
  onDuplicate,
  onEdit,
  onDelete,
}: {
  course: CourseWithUsage;
  /** در کارت موبایل دکمه با متن «عملیات» نمایش داده می‌شود */
  mobile?: boolean;
  onLearners: () => void;
  onAttendance: () => void;
  onAssignments: () => void;
  onDuplicate: () => void;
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
            aria-label={`عملیات دوره ${course.title}`}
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
            aria-label={`عملیات دوره ${course.title}`}
            aria-haspopup="menu"
            title="عملیات دوره"
            className="text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <EllipsisVertical className="size-4" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={onLearners} className="gap-2 py-2.5 text-xs">
          <Users className="size-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden />
          <span className="font-bold">لیست فراگیران</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAttendance} className="gap-2 py-2.5 text-xs">
          <ClipboardCheck className="size-4 shrink-0 text-teal-600 dark:text-teal-300" aria-hidden />
          <span className="font-bold">حضور و غیاب</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAssignments} className="gap-2 py-2.5 text-xs">
          <ClipboardList className="size-4 shrink-0 text-cyan-600 dark:text-cyan-300" aria-hidden />
          <span className="font-bold">ارسال تکلیف</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onDuplicate} className="gap-2 py-2.5 text-xs">
          <Copy className="size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
          <span className="font-bold">کپی دوره</span>
        </DropdownMenuItem>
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
