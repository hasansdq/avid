"use client";

import * as React from "react";
import Link from "next/link";
import {
  Award,
  Banknote,
  BookOpen,
  CalendarClock,
  Check,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FilePlus2,
  Flag,
  GraduationCap,
  Hourglass,
  IdCard,
  Inbox,
  Loader2,
  Phone,
  Radio,
  School,
  ShieldCheck,
  UserRound,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { SiteSettings } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { faDate, faDigits } from "@/lib/fa";
import {
  isValidNationalId,
  NATIONAL_ID_INVALID_MESSAGE,
  normalizeNationalId,
  toEnDigits,
} from "@/lib/national-id";
import {
  ENROLLMENT_STATUSES,
  isEnrollmentStatus,
} from "@/lib/course-theme";
import type {
  PanelAttendance,
  PanelEnrollment,
  PanelMe,
} from "@/components/panel/types";
import { ExamsSection } from "@/components/panel/panel-exams";
import { CertificatesSection } from "@/components/panel/panel-certificates";
import { PanelAssignmentsSection } from "@/components/panel/panel-assignments";
import { StreamInviteBox } from "@/components/panel/panel-stream-invites";
import { PanelAccountSheet } from "@/components/panel/panel-account-sheet";
import { CourseCover } from "@/components/site/course-cover";
import { TeacherCoursesSection } from "@/components/panel/teacher/teacher-courses";
import { TeacherClassesSection } from "@/components/panel/teacher/teacher-classes";
import { TeacherStreamsSection } from "@/components/panel/teacher/teacher-streams";
import { TeacherFinanceSection } from "@/components/panel/teacher/teacher-finance";
import { TeacherExamsSection } from "@/components/panel/teacher/teacher-exams";

/**
 * PanelDashboard — داشبورد پنل کاربران.
 *
 * چیدمان (از بالا به پایین):
 *  ۱. کارت اطلاعات حساب — نام، وضعیت تأیید شماره و تاریخ عضویت؛ با لمس، جزئیات
 *     حساب (تلفن، عضویت، کد ملی، خروج) در شیت موبایل/دیالوگ دسکتاپ باز می‌شود
 *  ۲. دعوت به کلاس آنلاین (فقط با دعوت فعال)
 *  ۳. سوییچ نقش استاد/دانشجو (فقط حساب استاد)
 *  ۴. پنج کارت ناوبری هم‌اندازه — آیکون رنگی هر بخش، عنوان و شمارنده‌ی درشت
 *  ۵. محتوای بخش فعال — فقط با انتخاب کاربر و فقط اگر خارج از دید باشد، اسکرول نرم
 *
 * ظاهر کارت‌ها با توکن‌های تم پنل (globals.css → body:has(.panel-scope)) هماهنگ است:
 * حاشیه‌ی ۱ پیکسل، گوشه‌ی ۲۰ پیکسل، بدون سایه‌ی سنگین.
 */

/** ظاهر مشترک کارت‌های پنل — حاشیه‌ی ۱px، گوشه‌ی ۲۰px، بدون سایه‌ی سنگین */
const CARD = "rounded-[20px] border border-border bg-card p-4 sm:p-6";

/** دکمه‌ی اصلی پنل — #36DCC6 با متن تیره */
const PRIMARY_BTN =
  "rounded-xl bg-panel-btn font-black text-panel-btn-fg transition-opacity hover:opacity-90 disabled:opacity-60";

/** مبلغ تومانی با جداکننده‌ی هزارگان فارسی */
function faAmount(n: number): string {
  return faDigits(n.toLocaleString("en-US"));
}

/* ————————————————— نگاشت وضعیت‌ها ————————————————— */

/** وضعیت پرداخت ثبت‌نام (پیش‌ثبت‌نام) */
const PAYMENT_STATUSES: Record<
  string,
  { label: string; badge: string }
> = {
  pending: {
    label: "در انتظار پرداخت",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
  paid: {
    label: "پرداخت‌شده",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  failed: {
    label: "ناموفق",
    badge:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300",
  },
};

/** روش پرداخت */
const PAYMENT_METHODS: Record<string, string> = {
  cash: "نقدی",
  installment: "اقساطی",
};

/** وضعیت قسط */
const INSTALLMENT_BADGES: Record<string, { label: string; badge: string }> = {
  paid: {
    label: "پرداخت‌شده",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  overdue: {
    label: "معوق",
    badge:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300",
  },
  pending: {
    label: "در انتظار پرداخت",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
};

/** نشان کوچک با حاشیه‌ی ملایم */
function Chip({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.65rem] font-black",
        className
      )}
    >
      {children}
    </span>
  );
}

/** نشان «شماره تاییدشده» — مشترک بین کارت حساب و پنجره‌ی جزئیات */
const VERIFIED_CHIP =
  "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300";

/* ————————————————— بخش‌های داشبورد ————————————————— */

type SectionKey =
  | "courses"
  | "assignments"
  | "exams"
  | "certificates"
  | "payments"
  | "teacher-courses"
  | "teacher-classes"
  | "teacher-streams"
  | "teacher-finance"
  | "teacher-exams";

/** حالت پنل — فقط برای حساب استاد معنی دارد؛ دانشجو همیشه «دانشجو» است */
type PanelMode = "teacher" | "student";

/** شمارنده‌ی یک بخش — null: در حال شمارش؛ "error": خطای دریافت (نه «۰») */
type SectionCount = number | null | "error";

/** متن شمارنده برای صفحه‌خوان */
function countAria(count: SectionCount): string {
  if (count === null) return "در حال شمارش";
  if (count === "error") return "خطا در دریافت";
  return `${faDigits(count)} مورد`;
}

/** کلید بخش‌های پایه — نمای دانشجو برای همه‌ی کاربران */
const BASE_SECTION_KEYS: SectionKey[] = [
  "courses",
  "assignments",
  "exams",
  "certificates",
  "payments",
];

/** کلید بخش‌های استاد — نمای استاد؛ فقط با نقش teacher */
const TEACHER_SECTION_KEYS: SectionKey[] = [
  "teacher-courses",
  "teacher-classes",
  "teacher-streams",
  "teacher-finance",
  "teacher-exams",
];

/** همه‌ی کلیدهای معتبر — برای خواندن ?tab= */
const ALL_SECTION_KEYS = new Set<SectionKey>([
  ...BASE_SECTION_KEYS,
  ...TEACHER_SECTION_KEYS,
]);

/** بخش پیش‌فرض هر حالت — هنگام جابه‌جایی حالت پنل */
const MODE_DEFAULT_SECTION: Record<PanelMode, SectionKey> = {
  teacher: "teacher-courses",
  student: "courses",
};

/** کلید ذخیره‌ی آخرین حالت پنل استاد در localStorage */
const MODE_STORAGE_KEY = "avid_panel_mode";

/** آیا کلید بخش، بخشِ استاد است؟ (با پیشوند teacher-) */
function isTeacherSection(key: SectionKey): boolean {
  return key.startsWith("teacher-");
}

/** قالب هر بخش — عنوان، آیکون و رنگ اختصاصی (آیکون همیشه با همین رنگ دیده می‌شود) */
const SECTIONS: Record<
  SectionKey,
  {
    label: string;
    icon: LucideIcon;
    /** رنگ بخش — در کارت فعال برای حاشیه/زمینه/متن و همیشه برای آیکون */
    color: string;
  }
> = {
  courses: { label: "دوره‌ها", icon: GraduationCap, color: "#46E2CE" },
  assignments: { label: "تکالیف", icon: ClipboardList, color: "#71CAFC" },
  exams: { label: "آزمون‌ها", icon: ClipboardCheck, color: "#B69CF9" },
  certificates: { label: "گواهینامه‌ها", icon: Award, color: "#F0C76A" },
  payments: { label: "پرداخت‌ها", icon: Wallet, color: "#FA98AB" },
  // — بخش‌های استاد (فقط با نقش استاد) — همان پنج‌رنگ، به‌ترتیب —
  "teacher-courses": { label: "دوره‌های من", icon: BookOpen, color: "#46E2CE" },
  "teacher-classes": { label: "کلاس‌های من", icon: School, color: "#71CAFC" },
  "teacher-streams": { label: "استریم‌های من", icon: Radio, color: "#B69CF9" },
  "teacher-finance": { label: "مالی و درآمد", icon: Wallet, color: "#F0C76A" },
  "teacher-exams": { label: "ساخت آزمون", icon: FilePlus2, color: "#FA98AB" },
};

/** برچسب نمایشی هر بخش — در حساب استاد، دو کارت «دوره» با پرانتز تفکیک
 *  نقش درج می‌شوند تا معنایشان با کارت‌های دو حالت گمراه‌کننده نباشد:
 *  دوره‌ها(دانشجو) = دوره‌هایی که استاد خودش در آن‌ها ثبت‌نام کرده؛
 *  دوره‌ها(استاد) = دوره‌هایی که مالک/ مدرسشان خود استاد است. */
function sectionLabel(key: SectionKey, isTeacher: boolean): string {
  if (!isTeacher) return SECTIONS[key].label;
  if (key === "courses") return "دوره‌ها(دانشجو)";
  if (key === "teacher-courses") return "دوره‌ها(استاد)";
  return SECTIONS[key].label;
}

/** عنوان بخش محتوا — بدون پرانتز نقش (در تیترِ محتوا، نقش از حالت پنل مشخص است) */
function sectionTitle(key: SectionKey): string {
  switch (key) {
    case "courses":
      return "دوره‌های من";
    case "assignments":
      return "تکالیف من";
    case "exams":
      return "آزمون‌های من";
    case "certificates":
      return "گواهینامه‌های من";
    case "payments":
      return "پرداخت‌های من";
    default:
      return SECTIONS[key].label;
  }
}

/**
 * NavCards — پنج کارت ناوبری هم‌اندازه در یک ردیف.
 *
 *  • موبایل: پنج ستون هم‌عرض بدون اسکرول افقی — ارتفاع ۸۵px، فاصله‌ی ۶px؛
 *    آیکون در بالا، شمارنده در وسط، عنوان در پایین.
 *  • دسکتاپ: ارتفاع ۹۶px، فاصله‌ی ۱۶px — کادر آیکون رنگی سمت راست، عنوان کنار آن،
 *    شمارنده‌ی درشت سمت چپ.
 *
 * کارت غیرفعال: زمینه‌ی خنثی و حاشیه‌ی ظریف؛ کارت فعال: حاشیه/زمینه‌ی کم‌رنگ و متن
 * هم‌رنگ همان بخش. حالت انتخاب برای صفحه‌خوان با role=tab/aria-selected و برای
 * کیبورد با حلقه‌ی فوکوس مشخص است.
 */
function NavCards({
  active,
  onSelect,
  counts,
  keys,
  isTeacher,
}: {
  active: SectionKey;
  onSelect: (key: SectionKey) => void;
  counts: Partial<Record<SectionKey, SectionCount>>;
  /** کلیدهای قابل نمایش — پایه + بخش‌های استاد (فقط نقش استاد) */
  keys: SectionKey[];
  /** برچسب‌های «دوره‌ها(دانشجو/استاد)» فقط در حساب استاد */
  isTeacher: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label="بخش‌های پنل کاربر"
      className="grid grid-cols-5 gap-1.5 md:gap-4"
    >
      {keys.map((key) => {
        const meta = SECTIONS[key];
        const label = sectionLabel(key, isTeacher);
        const count: SectionCount = counts[key] ?? null;
        const isActive = active === key;
        const Icon = meta.icon;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls="panel-section-content"
            aria-label={`${label} — ${countAria(count)}`}
            title={`${label} — نمایش جزئیات`}
            onClick={() => onSelect(key)}
            style={
              {
                "--c": meta.color,
                backgroundColor: isActive
                  ? `color-mix(in srgb, ${meta.color} 10%, transparent)`
                  : undefined,
                borderColor: isActive ? meta.color : undefined,
              } as React.CSSProperties
            }
            className={cn(
              "group relative flex h-[85px] select-none flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-card px-1 text-center transition-colors duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "md:h-24 md:flex-row md:items-center md:gap-3 md:px-4 md:py-3 md:text-start",
              !isActive &&
                "hover:border-[color:color-mix(in_srgb,var(--c)_45%,var(--border))]"
            )}
          >
            {/* کادر آیکون — همیشه با رنگ بخش */}
            <span
              aria-hidden
              className="order-1 flex size-9 shrink-0 items-center justify-center rounded-xl md:size-11 md:rounded-[14px]"
              style={{
                backgroundColor: `color-mix(in srgb, ${meta.color} 12%, transparent)`,
              }}
            >
              <Icon
                className="size-[1.15rem] md:size-6"
                strokeWidth={1.9}
                style={{ color: meta.color }}
              />
            </span>

            {/* شمارنده‌ی درشت — موبایل: وسط؛ دسکتاپ: سمت چپ */}
            <span
              className={cn(
                "order-2 flex h-6 items-center text-lg font-black leading-none tabular-nums md:order-3 md:ms-auto md:h-8 md:text-3xl",
                isActive ? "section-tone" : "text-foreground"
              )}
            >
              {count === null ? (
                <Loader2 className="size-4 animate-spin opacity-60" />
              ) : count === "error" ? (
                <span title="خطا در دریافت اطلاعات">—</span>
              ) : (
                faDigits(count)
              )}
            </span>

            {/* عنوان — موبایل: پایین؛ دسکتاپ: کنار آیکون */}
            <span
              className={cn(
                "order-3 w-full truncate text-[0.6rem] font-bold leading-4 md:order-2 md:w-auto md:text-sm md:font-black",
                isActive ? "section-tone" : "text-foreground"
              )}
            >
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ————————————————— سوییچ دو نما ————————————————— */

/** دو گزینه‌ی سوییچ نما */
const MODE_OPTIONS: {
  value: PanelMode;
  label: string;
  caption: string;
  icon: LucideIcon;
}[] = [
  {
    value: "teacher",
    label: "استاد",
    caption: "ورود به عنوان استاد",
    icon: GraduationCap,
  },
  {
    value: "student",
    label: "دانشجو",
    caption: "ورود به عنوان دانشجو",
    icon: UserRound,
  },
];

/**
 * ModeSwitch — سوییچ دو نما در پنل استاد:
 *  • «ورود به عنوان استاد» → دوره‌ها(استاد)، کلاس‌های من، استریم‌های من،
 *    مالی و درآمد و ساخت آزمون
 *  • «ورود به عنوان دانشجو» → دوره‌ها(دانشجو)، آزمون‌ها، گواهینامه‌ها، پرداخت
 *
 * انتخاب کاربر در localStorage ذخیره می‌شود تا در مراجعات بعدی همان نما
 * باز شود (؟mode=/؟tab= آدرس بر آن اولویت دارد).
 */
function ModeSwitch({
  mode,
  onChange,
}: {
  mode: PanelMode;
  onChange: (next: PanelMode) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="حالت پنل استاد — استاد یا دانشجو"
      className="grid grid-cols-2 gap-1 rounded-[14px] border border-border bg-card p-1"
    >
      {MODE_OPTIONS.map((opt) => {
        const active = mode === opt.value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            title={opt.caption}
            aria-label={opt.caption}
            className={cn(
              "flex select-none flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-2 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-panel-btn/15 text-panel-brand"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <span className="flex items-center gap-1.5">
              <Icon className="size-5" strokeWidth={2} />
              <span
                className={cn(
                  "text-sm font-black",
                  active ? "text-panel-brand" : "text-foreground"
                )}
              >
                {opt.label}
              </span>
            </span>
            <span className="text-[0.62rem] font-bold leading-4 text-muted-foreground">
              {opt.caption}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ————————————————— داشبورد ————————————————— */

export function PanelDashboard({
  data,
  settings,
  refreshing,
  onRefresh,
  onLogout,
}: {
  data: PanelMe | null;
  settings: SiteSettings;
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
  onLogout: () => void | Promise<void>;
}) {
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);

  // بخش فعال داشبورد — با کارت‌های ناوبری بالای صفحه جابه‌جا می‌شود.
  // مقدار اولیه از پارامتر آدرس (?tab=) خوانده می‌شود تا لینک مستقیم بخش‌ها
  // (/panel?tab=courses) و منوی موبایلی بتوانند مستقیم به بخش مورد نظر بروند.
  const [section, setSection] = React.useState<SectionKey>(() => {
    if (typeof window === "undefined") return "courses";
    const tab = new URLSearchParams(window.location.search).get("tab");
    return tab && ALL_SECTION_KEYS.has(tab as SectionKey)
      ? (tab as SectionKey)
      : "courses";
  });

  // ————— اسکرول فقط به انتخاب کاربر —————
  // با کلیک روی هر کارت ناوبری، محتوای همان بخش بلافاصله زیر ردیف کارت‌ها
  // رندر می‌شود. فقط وقتی ابتدای محتوای تازه در دید کاربر نیست، صفحه با
  // اسکرول نرم به آنجا می‌رود؛ در ورود اولیه، بازیابی نشست، رفرش یا دریافت
  // داده‌ها هیچ اسکرول خودکاری انجام نمی‌شود (پرچم فقط با کلیک کاربر ست می‌شود).
  const sectionAnchorRef = React.useRef<HTMLDivElement | null>(null);
  const pendingScrollRef = React.useRef(false);

  React.useEffect(() => {
    if (!pendingScrollRef.current) return;
    pendingScrollRef.current = false;
    requestAnimationFrame(() => {
      const el = sectionAnchorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // «در دید» = لبه‌ی بالای محتوا داخل پنجره و دست‌کم ۹۶px از آن دیده می‌شود
      const inView = rect.top >= 0 && rect.top <= window.innerHeight - 96;
      if (!inView) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }, [section]);

  const handleSelectSection = React.useCallback((key: SectionKey) => {
    pendingScrollRef.current = true;
    setSection(key);
  }, []);

  // ————— حالت پنل استاد (دو نما) —————
  // پنل استاد به دو بخش تقسیم می‌شود: «ورود به عنوان استاد» (پنج بخش
  // دارایی استاد) و «ورود به عنوان دانشجو» (پنج بخش دانشجو). حالت از
  // ?mode= یا ?tab= آدرس و بعد از آخرین انتخاب کاربر خوانده می‌شود؛
  // پیش‌فرضِ استاد = نمای استاد. برای دانشجو همیشه نمای دانشجو است.
  const [mode, setMode] = React.useState<PanelMode>(() => {
    if (typeof window === "undefined") return "teacher";
    const params = new URLSearchParams(window.location.search);
    const m = params.get("mode");
    if (m === "teacher" || m === "student") return m;
    // ?tab= هم حالت را تعیین می‌کند — تب استاد → استاد؛ تب دانشجو/نامعتبر → دانشجو
    const tab = params.get("tab");
    if (tab) return tab.startsWith("teacher-") ? "teacher" : "student";
    try {
      const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === "teacher" || saved === "student") return saved;
    } catch {
      // localStorage غیرقابل‌دسترسی — پیش‌فرض اعمال می‌شود
    }
    return "teacher";
  });

  // ————— همگام‌سازی آدرس (?tab= / ?mode=) با انتخاب کاربر —————
  // انتخاب با replaceState در آدرس ثبت می‌شود تا بعد از رفرش باقی بماند و
  // لینک مستقیم بخش‌ها همیشه معتبر باشد؛ رفتار بازگشت مرورگر تغییر نمی‌کند.
  React.useEffect(() => {
    if (!data) return;
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.get("tab") !== section) {
        url.searchParams.set("tab", section);
        changed = true;
      }
      if (data.user.role === "teacher" && url.searchParams.get("mode") !== mode) {
        url.searchParams.set("mode", mode);
        changed = true;
      }
      if (changed) {
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`
        );
      }
    } catch {
      // آدرس قابل به‌روزرسانی نیست — انتخاب فقط در همین نشست می‌ماند
    }
  }, [section, mode, data]);

  // شمارنده‌های کارت‌ها — دوره/پرداخت از داده‌ی ثبت‌نام‌ها، آزمون/گواهینامه/تکلیف با یک دریافت سبک
  // شمارنده‌ها — null = در حال شمارش؛ "error" = خطای دریافت (به‌جای «۰» نمایش داده نمی‌شود)
  const [examsCount, setExamsCount] = React.useState<SectionCount>(null);
  const [certificatesCount, setCertificatesCount] =
    React.useState<SectionCount>(null);
  const [assignmentsCount, setAssignmentsCount] =
    React.useState<SectionCount>(null);

  // شمارنده‌های بخش‌های استاد — فقط برای حساب استاد با دریافت سبک پر می‌شود
  const [teacherCounts, setTeacherCounts] = React.useState<
    Partial<Record<SectionKey, SectionCount>>
  >({});
  const isTeacher = data?.user.role === "teacher";

  // حالت مؤثر — برای دانشجو همیشه «دانشجو»؛ سوییچ فقط برای استاد است
  const effectiveMode: PanelMode = isTeacher ? mode : "student";

  React.useEffect(() => {
    if (!isTeacher) return;
    let cancelled = false;

    const setCount = (key: SectionKey, n: SectionCount) => {
      if (!cancelled) setTeacherCounts((prev) => ({ ...prev, [key]: n }));
    };

    async function loadListCount(
      url: string,
      key: SectionKey
    ): Promise<void> {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as unknown;
        setCount(key, Array.isArray(json) ? json.length : 0);
      } catch {
        setCount(key, "error");
      }
    }

    // مالی: شمارش فروش (summary.salesCount)
    async function loadFinanceCount(): Promise<void> {
      try {
        const res = await fetch("/api/teacher/finance", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as {
          summary?: { salesCount?: number };
        };
        setCount("teacher-finance", json.summary?.salesCount ?? 0);
      } catch {
        setCount("teacher-finance", "error");
      }
    }

    void loadListCount("/api/teacher/courses", "teacher-courses");
    void loadListCount("/api/teacher/classes", "teacher-classes");
    void loadListCount("/api/teacher/streams", "teacher-streams");
    void loadListCount("/api/teacher/exams", "teacher-exams");
    void loadFinanceCount();

    return () => {
      cancelled = true;
    };
  }, [isTeacher]);

  React.useEffect(() => {
    let cancelled = false;

    async function loadCount(
      url: string,
      listKey: string,
      set: (n: SectionCount) => void
    ): Promise<void> {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as Record<string, unknown>;
        const list = json[listKey];
        set(Array.isArray(list) ? list.length : 0);
      } catch {
        set("error");
      }
    }

    void loadCount("/api/panel/exams", "exams", (n) => {
      if (!cancelled) setExamsCount(n);
    });
    void loadCount("/api/panel/certificates", "certificates", (n) => {
      if (!cancelled) setCertificatesCount(n);
    });

    // تکالیف — جمع تکالیف کلاس‌های عضو
    (async () => {
      try {
        const res = await fetch("/api/panel/assignments", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as {
          classes?: { assignments: unknown[] }[];
        };
        const total = (json.classes ?? []).reduce(
          (s, c) => s + (c.assignments?.length ?? 0),
          0
        );
        if (!cancelled) setAssignmentsCount(total);
      } catch {
        if (!cancelled) setAssignmentsCount("error");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // خروج — دکمه تا پایان عملیات چرخان می‌ماند
  function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    void Promise.resolve(onLogout()).finally(() => setLoggingOut(false));
  }

  /* ————— حالت پنل استاد: جابه‌جایی و سازگاری ————— */

  /** جابه‌جایی بین دو نما — انتخاب کاربر ذخیره و بخش فعال به بخش
   *  پیش‌فرضِ حالت تازه می‌رود (استاد → دوره‌ها(استاد)، دانشجو → دوره‌ها) */
  function switchMode(next: PanelMode) {
    if (!isTeacher || next === mode) return;
    setMode(next);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // ذخیره‌سازی ممکن نیست — فقط همین نشست اعمال می‌شود
    }
    setSection(MODE_DEFAULT_SECTION[next]);
  }

  // یک‌بار پس از رسیدن داده — سازگاری بخش فعال با حالت/نقش:
  //  • دانشجو با تب استادی (آدرس دستی) → دوره‌ها
  //  • استاد در نمای استاد با بخش دانشجو → دوره‌ها(استاد) و بالعکس
  const harmonized = React.useRef(false);
  React.useEffect(() => {
    if (!data || harmonized.current) return;
    harmonized.current = true;
    if (!isTeacher) {
      if (isTeacherSection(section)) setSection("courses");
      return;
    }
    if (effectiveMode === "teacher" && !isTeacherSection(section)) {
      setSection(MODE_DEFAULT_SECTION.teacher);
    } else if (effectiveMode === "student" && isTeacherSection(section)) {
      setSection(MODE_DEFAULT_SECTION.student);
    }
    // اجرای یک‌باره پس از رسیدن داده — سازگاری اولیه بخش/حالت
  }, [data]);

  // — کد ملی (اختیاری): نسخه‌ی محلی برای به‌روزرسانی فوری پس از ذخیره —
  const [nidOverride, setNidOverride] = React.useState<
    string | null | undefined
  >(undefined);
  const [nidOpen, setNidOpen] = React.useState(false);
  const [nidInput, setNidInput] = React.useState("");
  // — لیست زیر مجموعه‌ها — باز/بسته بودن پاپ‌اور دکمه‌ی زیرمجموعه‌ها —
  const [subsOpen, setSubsOpen] = React.useState(false);
  const [nidError, setNidError] = React.useState<string | null>(null);
  const [nidSaving, setNidSaving] = React.useState(false);
  const nationalId =
    nidOverride !== undefined ? nidOverride : (data?.user.nationalId ?? null);

  function openNidEdit() {
    setNidInput(nationalId ?? "");
    setNidError(null);
    setNidOpen(true);
  }

  /** ذخیره‌ی کد ملی — PUT /api/panel/me (خالی = حذف) */
  async function saveNid() {
    if (nidSaving) return;
    const clean = normalizeNationalId(nidInput);
    if (clean !== "" && !isValidNationalId(clean)) {
      setNidError(NATIONAL_ID_INVALID_MESSAGE);
      return;
    }
    setNidSaving(true);
    setNidError(null);
    try {
      const res = await fetch("/api/panel/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nationalId: clean }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "خطا در ذخیره‌ی کد ملی.");
      setNidOverride(clean === "" ? null : clean);
      setNidOpen(false);
      toast.success(
        clean === "" ? "کد ملی شما حذف شد." : "کد ملی شما ذخیره شد.",
        {
          description:
            "گواهی‌نامه‌های شما با استعلام همین کد ملی در صفحه‌ی استعلام قابل بررسی است.",
        }
      );
    } catch (err) {
      setNidError(
        err instanceof Error ? err.message : "خطا در ذخیره‌ی کد ملی."
      );
    } finally {
      setNidSaving(false);
    }
  }

  /* — اسکلت بارگذاری (ورود موفق؛ داده‌ها هنوز نرسیده‌اند) — */
  if (!data) return <DashboardSkeleton />;

  const { user, enrollments } = data;
  const fullName = `${user.firstName} ${user.lastName}`.trim() || "کاربر";

  // شمارنده‌ی پرداخت‌ها — ثبت‌نام‌های دارای اطلاعات پرداخت/اقساط
  const paymentsCount = enrollments.filter(
    (e) => e.paymentMethod !== null || e.installments.length > 0
  ).length;

  // «دوره‌های من» — فقط دوره‌هایی که کاربر «فراگیر» آنهاست: پرداخت انجام
  // شده (نقدی/اقساطی) یا مدیر او را به لیست فراگیران افزوده است. پیش‌ثبت‌نامِ
  // پرداخت‌نشده اینجا دیده نمی‌شود و از ظرفیت هم نکاسته است — اما در بخش
  // «پرداخت‌های من» می‌ماند تا بتواند از همان‌جا پرداخت را تکمیل کند.
  const myCourses = enrollments.filter(
    (e) => e.learnerList && e.status !== "archived"
  );

  // — زیرمجموعه‌ها — حساب‌های واقعیِ ثبت‌نام‌شده به‌عنوان «شخص دیگر»؛ هر یک
  // با همان شماره‌ی ثبت‌شده وارد سایت می‌شود. دکمه‌ی «لیست زیر مجموعه‌ها»
  // فقط برای کاربری که حداقل یک زیرمجموعه دارد نمایش داده می‌شود.
  const subordinates = data.subordinates ?? [];
  const subordinatesButton = subordinates.length > 0 ? (
    <Popover open={subsOpen} onOpenChange={setSubsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={subsOpen}
          title="مشاهده‌ی لیست زیر مجموعه‌ها"
          className="inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-2.5 py-0.5 text-[0.65rem] font-black text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UsersRound className="size-3 text-panel-brand" />
          لیست زیر مجموعه‌ها
        </button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        side="bottom"
        align="end"
        className="w-80 max-w-[calc(100vw-2rem)] rounded-2xl border-border bg-popover p-0"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-panel-btn/15 text-panel-brand">
            <UsersRound className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-foreground">
              لیست زیر مجموعه‌ها
            </p>
            <p className="text-[0.65rem] font-bold leading-5 text-muted-foreground">
              {faDigits(subordinates.length)} نفر — به‌عنوان «شخص دیگر» ثبت‌نام شده؛ هر یک با همان شماره‌ی ثبت‌شده وارد سایت می‌شود.
            </p>
          </div>
        </div>
        <ul className="max-h-96 overflow-y-auto p-2">
          {subordinates.map((s) => (
            <li
              key={s.id}
              className="rounded-xl transition-colors hover:bg-muted"
            >
              <div className="flex items-start gap-3 rounded-xl p-2.5">
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel-btn/15 text-sm font-black text-panel-brand"
                >
                  {(s.firstName || "؟").trim().charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-foreground">
                    {s.firstName} {s.lastName}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.65rem] font-bold text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Phone className="size-3 shrink-0" />
                      <span dir="ltr" className="tabular-nums">
                        {faDigits(s.phone)}
                      </span>
                    </span>
                    {s.nationalId ? (
                      <span className="flex items-center gap-1">
                        <IdCard className="size-3 shrink-0" />
                        <span dir="ltr" className="tabular-nums">
                          {faDigits(s.nationalId)}
                        </span>
                      </span>
                    ) : null}
                    <span className="flex items-center gap-1">
                      <CalendarClock className="size-3 shrink-0" />
                      عضو از {faDate(s.createdAt)}
                    </span>
                  </div>
                  {s.registrations.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {s.registrations.map((r, i) => (
                        <span
                          key={i}
                          title={`${r.course}${r.relation ? ` — نسبت: ${r.relation}` : ""}`}
                          className="max-w-full truncate rounded-full border border-border bg-background px-2 py-0.5 text-[0.6rem] font-bold text-muted-foreground"
                        >
                          {r.course}
                          {r.relation ? (
                            <span className="ms-1 font-semibold text-muted-foreground/80">
                              ({r.relation})
                            </span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  ) : null;

  const activeMeta = SECTIONS[section];
  // شمارنده‌ی سربرگ بخش فعال — از همان داده‌ی کارت‌های ناوبری
  const activeCount: SectionCount =
    section === "courses"
      ? myCourses.length
      : section === "payments"
        ? paymentsCount
        : section === "exams"
          ? examsCount
          : section === "certificates"
            ? certificatesCount
            : section === "assignments"
              ? assignmentsCount
              : (teacherCounts[section] ?? null);

  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:gap-6",
        refreshing && "opacity-70 transition-opacity"
      )}
    >
      {/* ————— کارت اطلاعات حساب — با لمس، جزئیات حساب باز می‌شود ————— */}
      <button
        type="button"
        onClick={() => setAccountOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={accountOpen}
        aria-label={`جزئیات حساب ${fullName}`}
        className="group flex w-full items-center justify-between gap-3 rounded-[20px] border border-border bg-card px-4 py-3.5 text-start transition-colors hover:border-panel-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[117px] md:gap-4 md:px-[26px] md:py-[22px]"
      >
        <div className="min-w-0 flex-1">
          {/* ردیف اول — نام کامل؛ در موبایل نام‌های طولانی به خط بعد می‌روند */}
          <h2 className="break-words text-base font-black leading-6 text-foreground md:truncate md:text-xl md:leading-8">
            {fullName}
          </h2>
          {/* ردیف دوم — وضعیت تأیید شماره + تاریخ عضویت — فقط دسکتاپ؛
              در موبایل حذف شده تا کارت جمع‌وجور و بدون فضای خالی بماند */}
          <div className="mt-2.5 hidden min-h-6 flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-muted-foreground md:flex">
            <Chip className={VERIFIED_CHIP}>
              <ShieldCheck className="size-3" />
              شماره تاییدشده
            </Chip>
            <span className="flex items-center gap-1.5">
              <CalendarClock className="size-3.5 shrink-0" />
              عضو از {faDate(user.createdAt)}
            </span>
          </div>
        </div>
        <ChevronLeft
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-x-0.5"
        />
      </button>

      {/* ————— پنجره‌ی جزئیات حساب — شیت موبایل / دیالوگ دسکتاپ ————— */}
      <PanelAccountSheet
        open={accountOpen}
        onOpenChange={setAccountOpen}
        user={user}
        nationalId={nationalId}
        onEditNationalId={openNidEdit}
        onLogout={handleLogout}
        loggingOut={loggingOut}
        subordinatesButton={subordinatesButton}
      />

      {/* ————— باکس دعوت به کلاس آنلاین — فقط با دعوت فعال نمایان می‌شود ————— */}
      <StreamInviteBox />

      {/* ————— ویرایش کد ملی (اختیاری) ————— */}
      <Dialog open={nidOpen} onOpenChange={setNidOpen}>
        <DialogContent dir="rtl" className="max-w-sm gap-4 rounded-[20px] border-border bg-dialog p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black text-foreground">
              <IdCard className="size-4 text-panel-brand" />
              ویرایش کد ملی
            </DialogTitle>
            <DialogDescription className="text-xs leading-6">
              کد ملی برای استعلام گواهی‌نامه‌های شما استفاده می‌شود و کاملاً
              اختیاری است — خالی گذاشتن آن، مقدار فعلی را حذف می‌کند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={nidInput}
              onChange={(e) => {
                setNidInput(
                  toEnDigits(e.target.value).replace(/\D/g, "").slice(0, 10)
                );
                if (nidError) setNidError(null);
              }}
              placeholder="1234567891"
              aria-invalid={!!nidError}
              className="h-12 rounded-xl border-border bg-background text-center font-black tabular-nums placeholder:text-muted-foreground/50 focus-visible:ring-ring"
            />
            {nidError ? (
              <p className="text-xs font-bold leading-5 text-red-600 dark:text-red-300" role="alert">
                {nidError}
              </p>
            ) : (
              <p className="text-[0.65rem] font-semibold leading-5 text-muted-foreground">
                کد ملی ۱۰ رقمی — طبق الگوی رسمی کد ملی ایران اعتبارسنجی می‌شود.
              </p>
            )}
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              variant="outline"
              onClick={() => setNidOpen(false)}
              disabled={nidSaving}
              className="h-10 rounded-xl border-border bg-card px-4 text-xs font-bold hover:bg-muted"
            >
              انصراف
            </Button>
            <Button
              type="button"
              onClick={() => void saveNid()}
              disabled={nidSaving}
              className={cn(PRIMARY_BTN, "h-10 px-6 text-xs")}
            >
              {nidSaving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
              ذخیره
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ————— سوییچ دو نما — فقط برای استاد ————— */}
      {isTeacher ? <ModeSwitch mode={mode} onChange={switchMode} /> : null}

      {/* ————— پنج کارت ناوبری — استاد: بخش‌های استاد؛ دانشجو: بخش‌های دانشجو ————— */}
      <NavCards
        active={section}
        onSelect={handleSelectSection}
        keys={
          effectiveMode === "teacher"
            ? TEACHER_SECTION_KEYS
            : BASE_SECTION_KEYS
        }
        isTeacher={isTeacher}
        counts={{
          courses: myCourses.length,
          assignments: assignmentsCount,
          exams: examsCount,
          certificates: certificatesCount,
          payments: paymentsCount,
          ...(isTeacher ? teacherCounts : {}),
        }}
      />

      {/* ————— محتوای بخش فعال — لنگر اسکرولِ فقط با انتخاب کاربر —————
          scroll-mt فاصله‌ی امن بالای محتوا را هنگام اسکرول حفظ می‌کند. */}
      <div
        ref={sectionAnchorRef}
        id="panel-section-content"
        role="tabpanel"
        aria-label={sectionTitle(section)}
        className="flex scroll-mt-4 flex-col gap-4 sm:gap-6"
      >
        {/* سربرگ بخش — عنوان با رنگ بخش + شمارنده */}
        <SectionHeader
          icon={activeMeta.icon}
          color={activeMeta.color}
          title={sectionTitle(section)}
          count={activeCount}
          unit={
            section === "courses"
              ? "دوره"
              : section === "payments"
                ? "پرداخت"
                : section === "assignments"
                  ? "تکلیف"
                  : section === "exams"
                    ? "آزمون"
                    : section === "certificates"
                      ? "گواهینامه"
                      : "مورد"
          }
        />

        {/* دوره‌ها — کارت‌های عمودی دوره‌های فراگیری‌شده (تصویر ۱۶:۹، عنوان،
            تاریخ ثبت‌نام، وضعیت پرداخت و دکمه‌ی ورود به صفحه‌ی دوره) */}
        {section === "courses" ? (
          <section aria-label="دوره‌های من">
            {myCourses.length === 0 ? (
              <EmptyEnrollments />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {myCourses.map((e) => (
                  <CourseCard key={e.id} enrollment={e} />
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* تکالیف — تکالیف کلاس‌های عضو با ارسال و وضعیت بررسی */}
        {section === "assignments" ? <PanelAssignmentsSection /> : null}

        {/* آزمون‌ها — لیست آزمون‌های قابل مشاهده و نتایج */}
        {section === "exams" ? <ExamsSection /> : null}

        {/* گواهینامه‌ها — گواهینامه‌های دریافت‌شده با دانلود */}
        {section === "certificates" ? (
          <CertificatesSection
            settings={settings}
            userName={fullName}
            onCount={setCertificatesCount}
          />
        ) : null}

        {/* پرداخت‌ها — لیست پرداخت‌ها و وضعیت اقساط */}
        {section === "payments" ? (
          <PaymentsSection enrollments={enrollments} />
        ) : null}

        {/* ————— بخش‌های استاد — فقط در نمای استاد فعال (سرویس خودش دسترسی را می‌سنجد) ————— */}

        {/* دوره‌های من (استاد) — ایجاد/ویرایش/حذف دوره‌های خودِ استاد */}
        {section === "teacher-courses" ? <TeacherCoursesSection /> : null}

        {/* کلاس‌های من (استاد) — کلاس‌ها با لینک دعوت یکتا و اعضا */}
        {section === "teacher-classes" ? <TeacherClassesSection /> : null}

        {/* استریم‌های من (استاد) — کلاس‌های آنلاین با لینک یکتا و شروع/پایان */}
        {section === "teacher-streams" ? <TeacherStreamsSection /> : null}

        {/* مالی و درآمد (استاد) — فروش، اقساط و درآمد (فقط خواندنی) */}
        {section === "teacher-finance" ? <TeacherFinanceSection /> : null}

        {/* ساخت آزمون (استاد) — ایجاد/ویرایش آزمون، ادیتور سوالات و تصحیح */}
        {section === "teacher-exams" ? <TeacherExamsSection /> : null}
      </div>
    </div>
  );
}

/* ————————————————— سربرگ بخش ————————————————— */

/** عنوان بخش با رنگ اختصاصی + شمارنده‌ی همان بخش در یک ردیف */
function SectionHeader({
  icon: Icon,
  color,
  title,
  count,
  unit,
}: {
  icon: LucideIcon;
  color: string;
  title: string;
  count: SectionCount | undefined;
  unit: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="flex min-w-0 items-center gap-2 text-base font-black text-foreground sm:text-lg">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-lg sm:size-9"
          style={{
            backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
          }}
        >
          <Icon className="size-4 sm:size-5" strokeWidth={2} style={{ color }} />
        </span>
        <span className="truncate">{title}</span>
      </h3>
      <span
        className="shrink-0 select-none rounded-full border border-border bg-card px-3 py-1 text-[0.65rem] font-black tabular-nums text-muted-foreground"
        aria-label={count === "error" ? "خطا در دریافت اطلاعات" : undefined}
      >
        {count === null || count === undefined ? (
          <Loader2 className="size-3 animate-spin" />
        ) : count === "error" ? (
          "—"
        ) : (
          `${faDigits(count)} ${unit}`
        )}
      </span>
    </div>
  );
}

/* ————————————————— کارت عمودی دوره ————————————————— */

/**
 * CourseCard — کارت عمودی «دوره‌های من»: تصویر ۱۶:۹، عنوان و نشان‌ها،
 * تاریخ ثبت‌نام و وضعیت پرداخت، و دکمه‌ی تمام‌عرض «ورود به صفحه دوره»
 * (حداقل ۴۴px). ثبت‌نامِ دوره‌ی حذف‌شده (بدون courseId) بدون لینک رندر می‌شود.
 */
function CourseCard({ enrollment: e }: { enrollment: PanelEnrollment }) {
  const status = isEnrollmentStatus(e.status)
    ? ENROLLMENT_STATUSES[e.status]
    : null;
  const payStatus = PAYMENT_STATUSES[e.paymentStatus] ?? null;
  const paidInstallments = e.installments.filter((i) => i.status === "paid").length;
  const totalInstallments = e.installments.length;
  const attendee =
    e.registrantType === "other"
      ? `${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim()
      : "";

  const paymentText =
    e.paymentMethod === "installment" && totalInstallments > 0
      ? `اقساط: ${faDigits(paidInstallments)} از ${faDigits(totalInstallments)} قسط`
      : e.paymentMethod === "cash"
        ? `نقدی${e.paymentAmount != null ? ` · ${faAmount(e.paymentAmount)} تومان` : ""}`
        : "هنوز پرداختی ثبت نشده است";

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-[20px] border border-border bg-card">
      {/* تصویر ۱۶:۹ دوره — با جایگزین دفاعی در نبود تصویر */}
      <div className="relative aspect-video w-full bg-muted">
        <CourseCover
          icon=""
          imageUrl={e.courseImageUrl ?? ""}
          theme=""
          alt={e.course}
          sizes="(min-width: 1024px) 376px, (min-width: 640px) 50vw, 100vw"
        />
        {e.courseFinished ? (
          <Chip className="absolute right-3 top-3 border-transparent bg-foreground/85 text-white dark:border-white/10 dark:bg-white/90 dark:text-black">
            <Flag className="size-3" aria-hidden />
            پایان یافته
          </Chip>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* عنوان + نشان‌ها */}
        <div className="flex flex-col gap-1.5">
          <h4 className="line-clamp-2 text-base font-black leading-7 text-foreground">
            {e.course}
          </h4>
          <div className="flex flex-wrap items-center gap-1.5">
            {attendee ? (
              <span
                title={`این دوره توسط شما برای ${attendee}${e.attendeeRelation ? ` (${e.attendeeRelation})` : ""} ثبت‌نام شده است`}
              >
                <Chip className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                  <UsersRound className="size-3" aria-hidden />
                  ثبت‌نام برای: {attendee}
                </Chip>
              </span>
            ) : null}
            {status ? <Chip className={status.badge}>{status.label}</Chip> : null}
          </div>
        </div>

        {/* تاریخ ثبت‌نام + وضعیت پرداخت */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.7rem] font-bold text-muted-foreground">
          <span className="flex items-center gap-1">
            <CalendarClock className="size-3.5 shrink-0" />
            ثبت‌نام: {faDate(e.createdAt)}
          </span>
          <span className="flex flex-wrap items-center gap-1">
            <Wallet className="size-3.5 shrink-0" />
            {paymentText}
            {payStatus && e.paymentMethod === "cash" ? (
              <Chip className={cn("py-0 text-[0.6rem]", payStatus.badge)}>
                {payStatus.label}
              </Chip>
            ) : null}
          </span>
        </div>

        {/* دکمه‌ی تمام‌عرض ورود به صفحه‌ی دوره */}
        {e.courseId ? (
          <Button
            asChild
            className={cn(PRIMARY_BTN, "mt-auto h-11 w-full text-sm")}
          >
            <Link
              href={`/panel/course/${e.courseId}`}
              aria-label={`ورود به صفحه دوره ${e.course}`}
            >
              ورود به صفحه دوره
              <ChevronLeft className="size-4" />
            </Link>
          </Button>
        ) : (
          <span className="mt-auto flex h-11 w-full items-center justify-center rounded-xl border border-dashed border-border text-xs font-bold text-muted-foreground">
            دوره حذف شده
          </span>
        )}
      </div>
    </article>
  );
}

/* ————————————————— بخش پرداخت‌ها ————————————————— */

/**
 * PaymentsSection — لیست پرداخت‌های کاربر:
 * هر ثبت‌نام دارای اطلاعات پرداخت (نقدی/اقساطی) یک کارت با روش، مبلغ،
 * وضعیت، کد پیگیری و اقساط خود است. جمع‌بندی کلی بالای لیست می‌نشیند.
 */
function PaymentsSection({ enrollments }: { enrollments: PanelEnrollment[] }) {
  // فقط ثبت‌نام‌های دارای اطلاعات پرداخت
  const items = enrollments.filter(
    (e) => e.paymentMethod !== null || e.installments.length > 0
  );

  // جمع‌بندی — پرداخت‌شده و مانده (نقدی + اقساط)
  let paidTotal = 0;
  let pendingTotal = 0;
  for (const e of items) {
    if (e.paymentMethod === "cash") {
      if (e.paymentStatus === "paid") paidTotal += e.paymentAmount ?? 0;
      else pendingTotal += e.paymentAmount ?? 0;
    }
    for (const i of e.installments) {
      if (i.status === "paid") paidTotal += i.amount;
      else pendingTotal += i.amount;
    }
  }

  return (
    <section aria-label="پرداخت‌های من" className="space-y-4">
      {items.length === 0 ? (
        <div
          className={cn(
            CARD,
            "flex flex-col items-center gap-4 px-6 py-12 text-center"
          )}
        >
          <span className="flex size-14 items-center justify-center rounded-2xl bg-panel-btn/15 text-panel-brand">
            <Wallet className="size-7 text-muted-foreground" />
          </span>
          <div>
            <p className="text-base font-black text-foreground">
              هنوز پرداختی ثبت نشده است
            </p>
            <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
              با ثبت‌نام در دوره‌ها، پرداخت‌های نقدی و اقساطی شما همین‌جا نمایش
              داده می‌شود.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* جمع‌بندی کلی */}
          <div className={cn(CARD, "flex flex-wrap items-center gap-x-6 gap-y-2")}>
            <p className="text-xs font-bold text-muted-foreground">
              جمع پرداخت‌شده: {" "}
              <span className="tabular-nums font-black text-emerald-600 dark:text-emerald-300">
                {faAmount(paidTotal)} تومان
              </span>
            </p>
            <p className="text-xs font-bold text-muted-foreground">
              جمع مانده: {" "}
              <span className="tabular-nums font-black text-amber-600 dark:text-amber-300">
                {faAmount(pendingTotal)} تومان
              </span>
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:gap-6">
            {items.map((e) => (
              <PaymentCard key={e.id} enrollment={e} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** کارت یک پرداخت — روش، مبلغ، وضعیت، کد پیگیری و اقساط */
function PaymentCard({ enrollment: e }: { enrollment: PanelEnrollment }) {
  const payStatus = PAYMENT_STATUSES[e.paymentStatus] ?? null;

  return (
    <article className={CARD}>
      {/* عنوان دوره (+ لینک صفحه‌ی مستقل دوره) + وضعیت پرداخت */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-black leading-7 text-foreground sm:text-lg">
          {e.course}
          {e.courseId ? (
            <Link
              href={`/panel/course/${e.courseId}`}
              className="inline-flex select-none items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-[0.6rem] font-black text-teal-700 transition-colors hover:bg-teal-500/[0.16] dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300"
              aria-label={`مشاهده‌ی صفحه‌ی دوره ${e.course}`}
              title="مشاهده‌ی صفحه‌ی مستقل این دوره"
            >
              صفحه‌ی دوره
              <ChevronLeft className="size-3" />
            </Link>
          ) : null}
        </h3>
        {payStatus ? <Chip className={payStatus.badge}>{payStatus.label}</Chip> : null}
      </div>

      {/* فراداده */}
      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {e.paymentMethod ? (
          <MetaRow label="روش پرداخت">
            {PAYMENT_METHODS[e.paymentMethod] ?? "—"}
          </MetaRow>
        ) : null}
        {e.paymentAmount !== null && e.paymentAmount !== undefined ? (
          <MetaRow label="مبلغ">
            <span className="tabular-nums">{faAmount(e.paymentAmount)} تومان</span>
          </MetaRow>
        ) : null}
        {e.paymentStatus === "paid" && e.paymentRefId ? (
          <MetaRow label="کد پیگیری">
            <span dir="ltr" className="tabular-nums">
              {faDigits(e.paymentRefId)}
            </span>
          </MetaRow>
        ) : null}
        {e.paymentStatus === "paid" && e.paidAt ? (
          <MetaRow label="تاریخ پرداخت">{faDate(e.paidAt)}</MetaRow>
        ) : null}
        {e.discountCode ? (
          <MetaRow label="کد تخفیف">
            <span className="flex items-center gap-1.5">
              <span dir="ltr" className="font-black tracking-wide">
                {e.discountCode}
              </span>
              {e.discountAmount ? (
                <Chip className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                  −{faAmount(e.discountAmount)} تومان
                </Chip>
              ) : null}
            </span>
          </MetaRow>
        ) : null}
        <MetaRow label="تاریخ ثبت">{faDate(e.createdAt)}</MetaRow>
      </dl>

      {/* ————— اقساط و پرداخت آنلاین ————— */}
      {e.paymentMethod === "installment" && e.installments.length > 0 ? (
        <InstallmentsBlock enrollment={e} />
      ) : null}
    </article>
  );
}

/* ————————————————— حالت خالی ————————————————— */

function EmptyEnrollments() {
  return (
    <div
      className={cn(
        CARD,
        "flex flex-col items-center gap-4 px-6 py-12 text-center"
      )}
    >
      <span className="flex size-14 items-center justify-center rounded-2xl bg-panel-btn/15 text-panel-brand">
        <Inbox className="size-7 text-muted-foreground" />
      </span>
      <div>
        <p className="text-base font-black text-foreground">
          هنوز در دوره‌ای ثبت‌نام نکرده‌اید
        </p>
        <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
          از میان دوره‌های فعال، دوره‌ی مورد نظر خود را انتخاب و در چند دقیقه
          ثبت‌نام کنید.
        </p>
      </div>
      <Button
        asChild
        className="h-11 rounded-xl bg-panel-btn px-5 text-sm font-black text-panel-btn-fg transition-all"
      >
        <Link href="/register">
          <GraduationCap className="size-4" />
          مشاهده‌ی دوره‌ها و ثبت‌نام
        </Link>
      </Button>
    </div>
  );
}

/* ————————————————— کارت ثبت‌نام ————————————————— */

/** ردیف فراداده — برچسب کم‌رنگ + مقدار پررنگ */
function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-2.5">
      <dt className="shrink-0 select-none text-[0.7rem] font-bold text-muted-foreground">
        {label}
      </dt>
      <dd className="min-w-0 text-left text-sm font-bold text-foreground">
        {children}
      </dd>
    </div>
  );
}

export function EnrollmentCard({
  enrollment: e,
}: {
  enrollment: PanelEnrollment;
}) {
  const status = isEnrollmentStatus(e.status)
    ? ENROLLMENT_STATUSES[e.status]
    : null;
  const payStatus = PAYMENT_STATUSES[e.paymentStatus] ?? null;

  return (
    <article className={CARD}>
      {/* عنوان دوره + وضعیت پایان دوره + وضعیت ثبت‌نام */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="min-w-0">
          <h3 className="text-base font-black leading-7 text-foreground sm:text-lg">
            {e.course}
          </h3>
          {e.registrantType === "other" &&
          `${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim() ? (
            <p
              className="mt-1 text-[0.65rem] font-bold leading-5 text-violet-700 dark:text-violet-300"
              title={`این دوره توسط شما برای ${`${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim()} ثبت‌نام شده است`}
            >
              <UsersRound className="me-1 inline size-3.5" aria-hidden />
              ثبت‌نام برای:{" "}
              {`${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim()}
              {e.attendeeRelation ? (
                <span className="font-semibold text-muted-foreground">
                  {" "}
                  ({e.attendeeRelation})
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {e.courseFinished ? (
            <Chip className="border-transparent bg-foreground/[0.85] text-white dark:border-white/10 dark:bg-white/[0.9] dark:text-black">
              <Flag className="size-3" aria-hidden />
              دوره پایان یافته
            </Chip>
          ) : null}
          {status ? <Chip className={status.badge}>{status.label}</Chip> : null}
        </div>
      </div>

      {/* ————— اقساط و پرداختی‌ها — بالاتر از حضور و غیاب و برجسته — */}
      <CoursePaymentsBlock enrollment={e} />

      {/* فراداده */}
      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {e.groupTitle ? (
          <MetaRow label="گروه">{e.groupTitle}</MetaRow>
        ) : null}
        {e.paymentMethod ? (
          <MetaRow label="روش پرداخت">
            {PAYMENT_METHODS[e.paymentMethod] ?? "—"}
          </MetaRow>
        ) : null}
        {payStatus ? (
          <MetaRow label="وضعیت پرداخت">
            <Chip className={payStatus.badge}>{payStatus.label}</Chip>
          </MetaRow>
        ) : null}
        {e.paymentStatus === "paid" && e.paymentRefId ? (
          <MetaRow label="کد پیگیری">
            <span dir="ltr" className="tabular-nums">
              {faDigits(e.paymentRefId)}
            </span>
          </MetaRow>
        ) : null}
        {e.discountCode ? (
          <MetaRow label="کد تخفیف">
            <span className="flex items-center gap-1.5">
              <span dir="ltr" className="font-black tracking-wide">
                {e.discountCode}
              </span>
              {e.discountAmount ? (
                <Chip className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                  −{faDigits(e.discountAmount.toLocaleString("en-US"))} تومان
                </Chip>
              ) : null}
            </span>
          </MetaRow>
        ) : null}
        <MetaRow label="تاریخ ثبت‌نام">{faDate(e.createdAt)}</MetaRow>
        {e.grade !== null && e.grade !== undefined ? (
          <MetaRow label="معدل">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  "font-black tabular-nums",
                  e.grade >= 17
                    ? "text-emerald-600 dark:text-emerald-300"
                    : e.grade >= 10
                      ? "text-panel-brand"
                      : "text-amber-600 dark:text-amber-300"
                )}
              >
                {faDigits(e.grade)} از {faDigits(20)}
              </span>
              {e.grade >= 10 ? (
                <Chip className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
                  <Check className="size-3" strokeWidth={3} />
                  گذرانده
                </Chip>
              ) : (
                <Chip className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                  در حال گذراندن
                </Chip>
              )}
            </span>
          </MetaRow>
        ) : null}
      </dl>

      {/* ————— حضور و غیاب ————— */}
      {e.attendance && e.attendance.sessions.length > 0 ? (
        <AttendanceBlock attendance={e.attendance} />
      ) : null}
    </article>
  );
}

/* ————————————————— بلوک حضور و غیاب ————————————————— */

/** وضعیت جلسه برای کاربر: حاضر / غایب / در انتظار ثبت */
const ATTENDANCE_STATES: Record<
  "present" | "absent" | "pending",
  { label: string; chip: string }
> = {
  present: {
    label: "حاضر",
    chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  absent: {
    label: "غایب",
    chip: "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300",
  },
  pending: {
    label: "در انتظار",
    chip: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
};

function AttendanceBlock({ attendance }: { attendance: PanelAttendance }) {
  const recorded = attendance.sessions.filter((s) => s.present !== null);
  const presentCount = recorded.filter((s) => s.present === true).length;
  const absentCount = recorded.length - presentCount;
  const pendingCount = attendance.sessions.length - recorded.length;
  const pct =
    recorded.length > 0
      ? Math.round((presentCount / recorded.length) * 100)
      : 0;

  return (
    <div className="mt-4 rounded-2xl border border-border bg-background/60 p-4">
      {/* سربرگ + خلاصه‌ی تعداد */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-black text-foreground">
          <ClipboardCheck className="size-4 text-panel-brand" />
          حضور و غیاب
        </h4>
        <p className="select-none text-[0.7rem] font-bold text-muted-foreground">
          {faDigits(presentCount)} حاضر · {faDigits(absentCount)} غایب
          {pendingCount > 0 ? ` · ${faDigits(pendingCount)} در انتظار` : ""}
        </p>
      </div>

      {/* درصد حضور از جلسات ثبت‌شده */}
      <Progress
        value={pct}
        className="mt-3 h-1.5 bg-muted"
        aria-label={`درصد حضور از ${faDigits(recorded.length)} جلسه‌ی ثبت‌شده: ${faDigits(pct)} درصد`}
      />
      <p className="mt-1.5 select-none text-[0.65rem] font-semibold leading-5 text-muted-foreground">
        {recorded.length > 0
          ? `درصد حضور: ${faDigits(pct)}٪ از ${faDigits(recorded.length)} جلسه‌ی ثبت‌شده`
          : "هنوز حضور و غیابی ثبت نشده است"}
        {" · "}جلسات دوره: {faDigits(attendance.courseSessions)}
      </p>

      {/* ردیف جلسات — تاریخ و وضعیت هر جلسه */}
      <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto pe-1">
        {attendance.sessions.map((s) => {
          const state: "present" | "absent" | "pending" =
            s.present === null ? "pending" : s.present ? "present" : "absent";
          const meta = ATTENDANCE_STATES[state];

          return (
            <li
              key={s.index}
              className="rounded-xl border border-border bg-background/60 px-3.5 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-black text-foreground">
                    جلسه {faDigits(s.index)}
                  </span>
                  <span className="select-none text-[0.65rem] font-semibold text-muted-foreground">
                    {s.heldAt ? faDate(s.heldAt) : "بدون تاریخ"}
                  </span>
                  {s.active ? (
                    <Chip className="border-border bg-card text-panel-brand">
                      در حال برگزاری
                    </Chip>
                  ) : null}
                </div>
                <Chip className={meta.chip}>
                  {state === "present" ? (
                    <Check className="size-3" strokeWidth={3} />
                  ) : state === "absent" ? (
                    <X className="size-3" strokeWidth={3} />
                  ) : (
                    <Hourglass className="size-3" />
                  )}
                  {meta.label}
                </Chip>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ————————————————— بلوک اقساط (با پرداخت آنلاین) ————————————————— */

/**
 * InstallmentsBlock — لیست اقساط یک ثبت‌نام اقساطی با قابلیت پرداخت (صادرات‌شده:
 * در «وضعیت پرداخت شهریه» صفحه‌ی مستقل دوره هم استفاده می‌شود):
 *  • روبروی هر قسطِ پرداخت‌نشده دکمه‌ی «پرداخت» — کاربر می‌تواند قبل از
 *    سررسید، قسط را بپردازد (چرخه‌ی مستقل /api/payment/installment/*)
 *  • دکمه‌ی «پرداخت کل اقساط» — جمع همه‌ی اقساطِ پرداخت‌نشده در یک تلاش
 * پس از بازگشت از درگاه (موفق یا ناموفق) کاربر به /panel برمی‌گردد و
 * وضعیت اقساط تازه‌سازی می‌شود (پاپ‌آپ نتیجه‌ی پرداخت).
 */
export function InstallmentsBlock({
  enrollment,
}: {
  enrollment: PanelEnrollment;
}) {
  const installments = enrollment.installments;
  const now = Date.now();
  const count = installments.length;
  const paidItems = installments.filter((i) => i.status === "paid");
  const paidCount = paidItems.length;
  const totalAmount = installments.reduce((s, i) => s + i.amount, 0);
  const paidAmount = paidItems.reduce((s, i) => s + i.amount, 0);
  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  const pct =
    totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;

  const unpaid = installments.filter((i) => i.status !== "paid");

  // تلاش پرداختِ در جریان: شناسه‌ی قسط، «ALL» یا تهی
  const [paying, setPaying] = React.useState<string | null>(null);

  /** آغاز پرداخت — POST /api/payment/installment/start و انتقال به درگاه */
  async function startInstallmentPayment(ids: string[], tag: string) {
    if (paying) return;
    setPaying(tag);
    try {
      const res = await fetch("/api/payment/installment/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ installmentIds: ids }),
      });
      const data = await res.json();
      if (!res.ok || !data.redirectUrl) {
        throw new Error(data.error || "خطا در آغاز پرداخت قسط");
      }
      // انتقال کامل به درگاه (خروج از SPA — مثل فرم ثبت‌نام)
      window.location.assign(data.redirectUrl as string);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در آغاز پرداخت قسط"
      );
      setPaying(null);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-border bg-background/60 p-4">
      {/* سربرگ + خلاصه‌ی پیشرفت */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-black text-foreground">
          <Wallet className="size-4 text-panel-brand" />
          اقساط و پرداختی‌های دوره
        </h4>
        <p className="select-none text-[0.7rem] font-bold text-muted-foreground">
          {faDigits(paidCount)} از {faDigits(count)} قسط پرداخت شده
        </p>
      </div>

      <Progress
        value={pct}
        className="mt-3 h-2 bg-muted"
        aria-label={`پیشرفت پرداخت اقساط: ${faDigits(pct)} درصد`}
      />

      {/* ردیف اقساط — روبروی هر قسطِ پرداخت‌نشده دکمه‌ی پرداخت */}
      <ul className="mt-3 space-y-2">
        {installments.map((i) => {
          // معوق = وضعیت معوق صریح، یا در انتظارِ سررسیدگذشته
          const isOverdue =
            i.status === "overdue" ||
            (i.status === "pending" &&
              new Date(i.dueDate).getTime() < now);
          const badge = isOverdue
            ? INSTALLMENT_BADGES.overdue
            : INSTALLMENT_BADGES[i.status];
          const unpaidItem = i.status !== "paid";
          const isPayingThis = paying === i.id;

          return (
            <li
              key={i.id}
              className={cn(
                "rounded-xl border px-3.5 py-3 dark:border-white/[0.07]",
                unpaidItem
                  ? "border-amber-500/25 bg-amber-500/[0.05] dark:bg-amber-400/[0.05]"
                  : "border-foreground/[0.07] bg-foreground/[0.02] dark:bg-white/[0.02]"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-black text-foreground">
                    قسط {faDigits(i.index)}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-foreground/90">
                    {faAmount(i.amount)} تومان
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="select-none text-[0.65rem] font-semibold text-muted-foreground">
                    سررسید: {faDate(i.dueDate)}
                  </span>
                  {badge ? (
                    <Chip className={badge.badge}>
                      {i.status === "paid" ? (
                        <Check className="size-3" strokeWidth={3} />
                      ) : null}
                      {badge.label}
                    </Chip>
                  ) : null}
                  {unpaidItem ? (
                    <Button
                      type="button"
                      onClick={() =>
                        void startInstallmentPayment([i.id], i.id)
                      }
                      disabled={paying !== null}
                      aria-label={`پرداخت قسط ${faDigits(i.index)}`}
                      title="پرداخت آنلاین این قسط — قبل از سررسید هم قابل پرداخت است"
                      className="h-8 rounded-lg bg-panel-btn px-4 text-[0.65rem] font-black text-panel-btn-fg transition-all dark:text-panel-btn-fg"
                    >
                      {isPayingThis ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <CreditCard className="size-3.5" />
                      )}
                      پرداخت
                    </Button>
                  ) : null}
                </div>
              </div>

              {i.status === "paid" && i.paidAt ? (
                <p className="mt-1.5 text-[0.65rem] font-semibold text-emerald-600/80 dark:text-emerald-300/80">
                  پرداخت‌شده در تاریخ {faDate(i.paidAt)}
                </p>
              ) : null}
              {i.note ? (
                <p className="mt-1.5 text-[0.65rem] leading-5 text-muted-foreground">
                  {i.note}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* دکمه‌ی پرداخت کل اقساطِ پرداخت‌نشده + جمع‌بندی */}
      {unpaid.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3">
          <p className="select-none text-[0.7rem] font-bold text-muted-foreground">
            مانده‌ی اقساط پرداخت‌نشده:{" "}
            <span className="tabular-nums font-black text-amber-600 dark:text-amber-300">
              {faAmount(remainingAmount)} تومان
            </span>{" "}
            ({faDigits(unpaid.length)} قسط)
          </p>
          <Button
            type="button"
            onClick={() =>
              void startInstallmentPayment(
                unpaid.map((i) => i.id),
                "ALL"
              )
            }
            disabled={paying !== null}
            title="پرداخت جمع همه‌ی اقساط پرداخت‌نشده در یک تراکنش"
            className="h-10 rounded-xl bg-panel-btn px-5 text-xs font-black text-panel-btn-fg transition-all dark:text-panel-btn-fg"
          >
            {paying === "ALL" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Banknote className="size-4" />
            )}
            پرداخت کل اقساط ({faAmount(remainingAmount)} تومان)
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 border-t border-emerald-500/20 pt-3 text-[0.7rem] font-bold dark:border-emerald-400/15">
          <Check
            className="size-3.5 text-emerald-600 dark:text-emerald-300"
            strokeWidth={3}
          />
          <p className="select-none text-emerald-700 dark:text-emerald-300">
            همه‌ی اقساط این دوره پرداخت شده است.
          </p>
        </div>
      )}
    </div>
  );
}

/* ————————————————— بلوک پرداخت نقدی (با دکمه‌ی پرداخت) ————————————————— */

/**
 * CashPaymentBlock — خلاصه‌ی پرداختِ نقدیِ یک دوره با دکمه‌ی پرداخت آنلاین
 * برای وضعیت‌های «در انتظار» و «ناموفق» (تلاش مجدد). صادرات‌شده: در
 * «وضعیت پرداخت شهریه» صفحه‌ی مستقل دوره هم استفاده می‌شود.
 */
export function CashPaymentBlock({ enrollment: e }: { enrollment: PanelEnrollment }) {
  const payStatus = PAYMENT_STATUSES[e.paymentStatus] ?? null;
  const canPay = e.paymentStatus === "pending" || e.paymentStatus === "failed";
  const [paying, setPaying] = React.useState(false);

  async function startCashPayment() {
    if (paying) return;
    setPaying(true);
    try {
      const res = await fetch("/api/payment/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enrollmentId: e.id, method: "cash" }),
      });
      const data = await res.json();
      if (!res.ok || !data.redirectUrl) {
        throw new Error(data.error || "خطا در آغاز پرداخت");
      }
      // انتقال کامل به درگاه (خروج از SPA — مثل فرم ثبت‌نام)
      window.location.assign(data.redirectUrl as string);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در آغاز پرداخت");
      setPaying(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-border bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h4 className="flex items-center gap-2 text-sm font-black text-foreground">
            <Banknote className="size-4 text-panel-brand" />
            پرداختی دوره
          </h4>
          <span className="text-sm font-bold tabular-nums text-foreground/90">
            {e.paymentAmount != null
              ? `${faAmount(e.paymentAmount)} تومان`
              : "—"}
          </span>
          {payStatus ? <Chip className={payStatus.badge}>{payStatus.label}</Chip> : null}
        </div>
        {canPay ? (
          <Button
            type="button"
            onClick={() => void startCashPayment()}
            disabled={paying}
            title="پرداخت آنلاین شهریه‌ی نقدی این دوره"
            className="h-10 rounded-xl bg-panel-btn px-5 text-xs font-black text-panel-btn-fg transition-all dark:text-panel-btn-fg"
          >
            {paying ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CreditCard className="size-4" />
            )}
            {e.paymentStatus === "failed" ? "تلاش مجدد پرداخت" : "پرداخت"}
          </Button>
        ) : null}
      </div>

      {/* جمع‌بندی */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-teal-500/20 pt-3 text-[0.7rem] font-bold dark:border-teal-400/15">
        <p className="select-none text-muted-foreground">
          روش: <span className="text-foreground">نقدی</span>
        </p>
        {e.paymentStatus === "paid" && e.paidAt ? (
          <p className="select-none text-muted-foreground">
            پرداخت‌شده در تاریخ {" "}
            <span className="text-foreground">{faDate(e.paidAt)}</span>
          </p>
        ) : null}
        {e.paymentStatus === "paid" && e.paymentRefId ? (
          <p className="select-none text-muted-foreground">
            کد پیگیری:{" "}
            <span dir="ltr" className="tabular-nums text-foreground">
              {faDigits(e.paymentRefId)}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * CoursePaymentsBlock — بلوک یکپارچه‌ی «اقساط و پرداختی‌ها» برای کارت دوره:
 * اقساطی → لیست اقساط با دکمه‌ی پرداخت؛ نقدی → خلاصه با دکمه‌ی پرداخت.
 * در نبود هر دو، هیچ چیزی رندر نمی‌شود.
 */
function CoursePaymentsBlock({ enrollment: e }: { enrollment: PanelEnrollment }) {
  if (e.paymentMethod === "installment" && e.installments.length > 0) {
    return <InstallmentsBlock enrollment={e} />;
  }
  if (e.paymentMethod === "cash" && e.paymentAmount != null) {
    return <CashPaymentBlock enrollment={e} />;
  }
  return null;
}


/* ————————————————— اسکلت بارگذاری ————————————————— */

/** اسکلت داشبورد — هم‌اندازه با کارت حساب، ردیف پنج کارت ناوبری و کارت‌های بخش */
function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6" aria-hidden="true">
      {/* کارت حساب */}
      <div className="flex min-h-[82px] animate-pulse items-center justify-between rounded-[20px] border border-border bg-card px-4 py-4 md:min-h-[117px] md:px-[26px] md:py-[22px]">
        <div className="space-y-3">
          <div className="h-5 w-40 rounded-md bg-muted" />
          <div className="h-6 w-28 rounded-full bg-muted" />
        </div>
        <div className="size-5 rounded-md bg-muted" />
      </div>

      {/* پنج کارت ناوبری */}
      <div className="grid grid-cols-5 gap-1.5 md:gap-4">
        {[0, 1, 2, 3, 4].map((k) => (
          <div
            key={k}
            className="h-[85px] animate-pulse rounded-2xl border border-border bg-card md:h-24"
          />
        ))}
      </div>

      {/* سربرگ بخش */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="size-9 animate-pulse rounded-lg bg-muted" />
          <div className="h-5 w-32 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-6 w-16 animate-pulse rounded-full bg-muted" />
      </div>

      {/* کارت‌های دوره */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((k) => (
          <div key={k} className="animate-pulse overflow-hidden rounded-[20px] border border-border bg-card">
            <div className="aspect-video w-full bg-muted" />
            <div className="space-y-3 p-4">
              <div className="h-5 w-3/4 rounded-md bg-muted" />
              <div className="h-3 w-1/2 rounded bg-muted" />
              <div className="h-11 rounded-xl bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
