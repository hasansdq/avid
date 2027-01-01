"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  Check,
  ClipboardCheck,
  Dumbbell,
  FileQuestion,
  GraduationCap,
  Hourglass,
  Inbox,
  LogIn,
  RotateCw,
  Share2,
  ShieldCheck,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { SiteSettings } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { faDate, faDigits } from "@/lib/fa";
import {
  COURSE_TYPES,
  ENROLLMENT_STATUSES,
  isCourseType,
  isEnrollmentStatus,
} from "@/lib/course-theme";
import {
  CashPaymentBlock,
  EnrollmentCard,
  InstallmentsBlock,
} from "@/components/panel/panel-dashboard";
import { CourseSamplesPage } from "@/components/panel/course/course-samples-page";
import { CourseExercisesList } from "@/components/panel/course/course-exercises-list";
import { PanelStatsSidebar } from "@/components/panel/panel-stats-sidebar";
import type {
  PanelCourseEnrollee,
  PanelCoursePageData,
  PanelCourseTeacherView,
} from "@/components/panel/types";

/**
 * CoursePageApp — صفحه‌ی مستقل و قابل‌اشتراک هر دوره (پنل کاربر و استاد):
 *
 *  • اطلاعات عمومی دوره برای همه (حتی مهمانِ بدون حساب) — تمام‌عرض و بدون
 *    تصویر/آیکون دوره
 *  • چهار کارت تب (نمونه سوالات، تمرین‌ها، شهریه، وضعیت) — هم‌طرح با کارت‌های
 *    پنجگانه‌ی پنل کاربران؛ هر کارت محتوای خودش را زیر همان ردیف باز می‌کند
 *  • «مالی و پرداخت‌های این دوره» — فقط برای استادِ مالک: برنامه‌ی اقساط و
 *    پرداخت‌های نقدی/اقساطیِ همه‌ی ثبت‌نام‌شدگان همان دوره یک‌جا
 *
 * صفحه با کلاس panel-scope از همان تم اختصاصی پنل کاربران استفاده می‌کند.
 */

/** ظاهر مشترک کارت‌های شیشه‌ای — هماهنگ با پنل کاربر */
const CARD =
  "rounded-[20px] border border-border bg-card p-4 sm:p-6";

/** مبلغ تومانی با جداکننده‌ی هزارگان فارسی */
function faAmount(n: number): string {
  return faDigits(n.toLocaleString("en-US"));
}

/** نشان کوچک با border ملایم — هم‌سبک نشان‌های پنل */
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

/** وضعیت پرداخت نقدی (پیش‌ثبت‌نام) */
const PAYMENT_STATUSES: Record<string, { label: string; badge: string }> = {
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

/** سهم مبلغ هر قسط از مبلغ کل طرح (همان توزیع فرم دوره) */
function installmentShares(total: number, count: number): number[] {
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

/* ————————————————— تب‌های چهارگانه‌ی دوره ————————————————— */

type CourseTab = "samples" | "exercises" | "tuition" | "status";

/**
 * قالب هر تب — برچسب کارت، عنوان محتوا، آیکون و رنگ اختصاصی.
 * رنگ‌ها همان پنج‌رنگ بخش‌های پنل کاربران است.
 */
const COURSE_TABS: {
  key: CourseTab;
  label: string;
  title: string;
  unit: string;
  icon: LucideIcon;
  color: string;
}[] = [
  {
    key: "samples",
    label: "نمونه سوالات",
    title: "نمونه سوالات دوره",
    unit: "نمونه سوال",
    icon: FileQuestion,
    color: "#F0C76A",
  },
  {
    key: "exercises",
    label: "تمرین‌ها",
    title: "تمرین‌های دوره",
    unit: "تمرین",
    icon: Dumbbell,
    color: "#71CAFC",
  },
  {
    key: "tuition",
    label: "شهریه",
    title: "وضعیت پرداخت شهریه",
    unit: "پرداخت",
    icon: Wallet,
    color: "#FA98AB",
  },
  {
    key: "status",
    label: "وضعیت",
    title: "وضعیت شما در این دوره",
    unit: "جلسه",
    icon: ClipboardCheck,
    color: "#46E2CE",
  },
];

const COURSE_TAB_MAP = new Map(COURSE_TABS.map((t) => [t.key, t]));

function isCourseTabKey(v: unknown): v is CourseTab {
  return typeof v === "string" && COURSE_TAB_MAP.has(v as CourseTab);
}

/** شمارنده‌ی هر تب از داده‌ی صفحه — نمونه سوال/تمرین/پرداخت/جلسه */
function courseTabCounts(
  data: PanelCoursePageData
): Record<CourseTab, number> {
  const { enrollment, tabs } = data;
  const samples = tabs.samples.categories.reduce(
    (s, c) => s + c.items.length,
    0
  );
  const exercises = tabs.exercises.allowed
    ? tabs.exercises.categories.reduce((s, c) => s + c.items.length, 0)
    : 0;
  const tuition = enrollment
    ? enrollment.paymentMethod === "installment" &&
      enrollment.installments.length > 0
      ? enrollment.installments.length
      : enrollment.paymentMethod === "cash"
        ? 1
        : 0
    : 0;
  const status = enrollment?.attendance?.sessions.length ?? 0;
  return { samples, exercises, tuition, status };
}

/** دکمه‌های دعوت به ورود/ثبت‌نام — مشترک بین تب‌های نیازمند حساب */
const LOGIN_ACTIONS = [
  { label: "ورود به پنل کاربران", href: "/panel", primary: true },
  { label: "ثبت‌نام در دوره‌ها", href: "/register" },
] as const;

const REGISTER_ACTIONS = [
  { label: "مشاهده‌ی دوره‌ها و ثبت‌نام", href: "/register", primary: true },
] as const;

type ViewState = "loading" | "ready" | "notfound" | "error";

export function CoursePageApp({
  settings,
  courseId,
}: {
  settings: SiteSettings;
  courseId: string;
}) {
  const [view, setView] = React.useState<ViewState>("loading");
  const [data, setData] = React.useState<PanelCoursePageData | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [logoFailed, setLogoFailed] = React.useState(false);

  // تب فعال — مقدار اولیه از ?tab= آدرس؛ در نبود آن، پیش‌فرضِ بر اساس داده:
  // ثبت‌نام‌شده → «وضعیت»، در غیر این صورت → «نمونه سوالات»
  const [tab, setTab] = React.useState<CourseTab | null>(() => {
    if (typeof window === "undefined") return null;
    const t = new URLSearchParams(window.location.search).get("tab");
    return isCourseTabKey(t) ? t : null;
  });

  /** دریافت/به‌روزرسانی داده‌ی صفحه */
  const load = React.useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`/api/panel/course/${courseId}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setData(null);
        setView("notfound");
        return;
      }
      if (!res.ok) throw new Error();
      const json = (await res.json()) as PanelCoursePageData;
      setData(json);
      setView("ready");
    } catch {
      setData(null);
      setView("error");
    }
  }, [courseId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** به‌روزرسانی دستی — داده‌ی قبلی حفظ می‌شود */
  const handleRefresh = React.useCallback(async (): Promise<void> => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/panel/course/${courseId}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setData(null);
        setView("notfound");
        return;
      }
      if (!res.ok) throw new Error();
      setData((await res.json()) as PanelCoursePageData);
      setView("ready");
    } catch {
      toast.error("به‌روزرسانی اطلاعات ناموفق بود؛ دوباره تلاش کنید.");
    } finally {
      setRefreshing(false);
    }
  }, [courseId, refreshing]);

  /** اشتراک‌گذاری لینک دوره — Web Share یا کپی در کلیپ‌بورد */
  async function handleShare() {
    if (sharing || !data) return;
    setSharing(true);
    const url = window.location.href;
    const title = data.course.title;
    try {
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title, url });
          return;
        } catch (err) {
          // لغوی کاربر — بدون fallback
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      await navigator.clipboard.writeText(url);
      toast.success("لینک این دوره کپی شد.", {
        description: "می‌توانید آن را برای هر کسی بفرستید؛ صفحه برای همه باز است.",
      });
    } catch {
      toast.error("اشتراک‌گذاری لینک ناموفق بود.");
    } finally {
      setSharing(false);
    }
  }

  // ————— تب فعال: پیش‌فرضِ بر اساس داده + انتخاب کاربر —————
  const activeTab: CourseTab = tab ?? (data?.enrollment ? "status" : "samples");

  // ————— اسکرول فقط به انتخاب کاربر —————
  const tabAnchorRef = React.useRef<HTMLDivElement | null>(null);
  const pendingScrollRef = React.useRef(false);

  React.useEffect(() => {
    if (!pendingScrollRef.current) return;
    pendingScrollRef.current = false;
    requestAnimationFrame(() => {
      const el = tabAnchorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const inView = rect.top >= 0 && rect.top <= window.innerHeight - 96;
      if (!inView) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }, [activeTab]);

  /** انتخاب تب — ثبت در آدرس (?tab=) تا با رفرش بماند */
  const selectTab = React.useCallback((next: CourseTab) => {
    setTab((prev) => {
      if (prev === next) return prev;
      pendingScrollRef.current = true;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`
        );
      } catch {
        // آدرس قابل به‌روزرسانی نیست — انتخاب فقط در همین نشست می‌ماند
      }
      return next;
    });
  }, []);

  /* ————— محتوای هر نمای صفحه ————— */
  let content: React.ReactNode;

  if (view === "loading") {
    content = <CoursePageSkeleton />;
  } else if (view === "notfound") {
    content = (
      <div className="flex flex-1 items-center justify-center">
        <div className={cn(CARD, "max-w-md text-center")} role="alert">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-foreground/[0.05] dark:bg-white/[0.05]">
            <Inbox className="size-7 text-muted-foreground" />
          </span>
          <h1 className="mt-4 text-lg font-black text-foreground">
            دوره پیدا نشد
          </h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            این دوره حذف شده یا لینک نادرست است. فهرست دوره‌های خود را از پنل
            کاربران ببینید.
          </p>
          <Button
            asChild
            className="mt-5 h-11 rounded-xl bg-panel-btn px-5 text-sm font-black text-panel-btn-fg transition-all"
          >
            <Link href="/panel">
              <ArrowRight className="size-4" />
              بازگشت به پنل کاربران
            </Link>
          </Button>
        </div>
      </div>
    );
  } else if (view === "error" || !data) {
    content = (
      <div className="flex flex-1 items-center justify-center">
        <div className={cn(CARD, "max-w-md text-center")} role="alert">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 dark:bg-amber-400/10">
            <ShieldCheck className="size-7 text-amber-600 dark:text-amber-300" />
          </span>
          <h1 className="mt-4 text-lg font-black text-foreground">
            ارتباط با سرور برقرار نشد
          </h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            در دریافت اطلاعات دوره خطایی رخ داد. اتصال اینترنت خود را بررسی
            کنید و دوباره تلاش کنید.
          </p>
          <Button
            type="button"
            onClick={() => void load()}
            className="mt-5 h-11 rounded-xl bg-panel-btn px-5 text-sm font-black text-panel-btn-fg transition-all"
          >
            <RotateCw className="size-4" />
            تلاش مجدد
          </Button>
        </div>
      </div>
    );
  } else {
    const { course, viewer, enrollment, teacher, tabs } = data;
    const typeMeta = isCourseType(course.type)
      ? COURSE_TYPES[course.type]
      : null;
    const counts = courseTabCounts(data);
    const activeMeta = COURSE_TAB_MAP.get(activeTab)!;
    const headerNote = `${faDigits(counts[activeTab])} ${activeMeta.unit}`;

    content = (
      <>
        {/* ————— نوار بالای صفحه ————— */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {settings.logoUrl && !logoFailed ? (
              <Image
                src={settings.logoUrl}
                alt={settings.siteName}
                width={44}
                height={44}
                onError={() => setLogoFailed(true)}
                className="size-11 shrink-0 rounded-2xl border border-foreground/10 bg-background object-cover shadow-lg"
              />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600">
                <GraduationCap className="size-6 text-panel-btn-fg" strokeWidth={2.2} />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                دوره‌های {settings.siteName}
              </p>
              <p className="truncate text-[0.65rem] font-medium text-muted-foreground">
                {settings.tagline}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void handleShare()}
              disabled={sharing}
              aria-label="اشتراک‌گذاری لینک این دوره"
              title="اشتراک‌گذاری لینک این دوره"
              className="size-9 rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground dark:hover:bg-white/[0.06]"
            >
              <Share2 className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              aria-label="به‌روزرسانی اطلاعات دوره"
              title="به‌روزرسانی"
              className="size-9 rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground dark:hover:bg-white/[0.06]"
            >
              <RotateCw className={cn("size-4", refreshing && "animate-spin")} />
            </Button>
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="size-9 rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground dark:hover:bg-white/[0.06]"
            >
              <Link
                href="/panel"
                aria-label="بازگشت به پنل کاربران"
                title="بازگشت به پنل کاربران"
              >
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </header>

        {/* ————— کارت دوره (اطلاعات عمومی — تمام‌عرض، بدون تصویر/آیکون) ————— */}
        <section className={CARD} aria-label="اطلاعات دوره">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black leading-8 text-foreground sm:text-2xl">
                {course.title}
              </h1>
              {course.tag ? (
                <Chip className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                  {course.tag}
                </Chip>
              ) : null}
              {course.finished ? (
                <Chip className="border-transparent bg-foreground/[0.85] text-white dark:border-white/10 dark:bg-white/[0.9] dark:text-black">
                  پایان یافته
                </Chip>
              ) : null}
              {viewer.isOwner ? (
                <Chip
                  className={
                    course.published
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                      : "border-foreground/20 bg-foreground/[0.05] text-muted-foreground dark:border-white/20 dark:bg-white/[0.05]"
                  }
                >
                  {course.published ? "منتشرشده" : "پیش‌نویس"}
                </Chip>
              ) : null}
            </div>

            {/* ویژگی‌ها */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.7rem] font-bold text-muted-foreground">
              {typeMeta ? (
                <span className="flex items-center gap-1.5">
                  <GraduationCap className="size-3.5 shrink-0" />
                  {typeMeta.label}
                </span>
              ) : null}
              <span>سطح: {course.level}</span>
              {course.category ? <span>دسته: {course.category}</span> : null}
              {course.instructor ? (
                <span className="flex items-center gap-1.5">
                  <UsersRound className="size-3.5 shrink-0" />
                  مدرس: {course.instructor}
                </span>
              ) : null}
              {course.hours > 0 ? <span>{faDigits(course.hours)} ساعت</span> : null}
              {course.sessions > 0 ? (
                <span>{faDigits(course.sessions)} جلسه</span>
              ) : null}
              {course.schedule ? (
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="size-3.5 shrink-0" />
                  {course.schedule}
                </span>
              ) : null}
            </div>
          </div>

          {/* شهریه — نقدی و اقساطی */}
          <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl border border-teal-500/25 bg-gradient-to-bl from-teal-500/[0.06] to-emerald-500/[0.03] p-4 sm:grid-cols-2 dark:border-teal-400/20 dark:from-teal-400/[0.06] dark:to-emerald-400/[0.03]">
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <Banknote className="size-4 text-teal-600 dark:text-teal-300" />
              شهریه‌ی نقدی:
              <span className="tabular-nums font-black text-foreground">
                {course.cashTuition > 0 ? `${faAmount(course.cashTuition)} تومان` : "رایگان"}
              </span>
            </p>
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <Wallet className="size-4 text-teal-600 dark:text-teal-300" />
              مبلغ کل اقساطی:
              <span className="tabular-nums font-black text-foreground">
                {course.installmentTuition > 0
                  ? `${faAmount(course.installmentTuition)} تومان`
                  : "بدون گزینه‌ی اقساطی"}
              </span>
            </p>
          </div>
        </section>

        {/* ————— چیدمان: دسکتاپ = سایدبار آماری سمت راست + محتوا؛ موبایل = کارت‌های تب ————— */}
        <div className="flex flex-col gap-4 sm:gap-6 md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:items-start md:gap-6">
          <PanelStatsSidebar
            items={COURSE_TABS.map((meta) => ({
              key: meta.key,
              label: meta.label,
              icon: meta.icon,
              color: meta.color,
              count: counts[meta.key],
            }))}
            active={activeTab}
            onSelect={(key) => selectTab(key as CourseTab)}
            ariaLabel="بخش‌های صفحه‌ی دوره"
            className="hidden md:block"
          />

          <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
            {/* ————— چهار کارت تب (فقط موبایل) ————— */}
            <div className="md:hidden">
              <CourseTabCards
                active={activeTab}
                onSelect={selectTab}
                counts={counts}
              />
            </div>

        {/* ————— محتوای تب فعال ————— */}
        <div
          ref={tabAnchorRef}
          id="course-tab-content"
          role="tabpanel"
          className="flex scroll-mt-4 flex-col gap-4 sm:gap-6"
        >
          <TabHeader tab={activeMeta} note={headerNote} />

          {/* نمونه سوالات — عمومی برای همه */}
          {activeTab === "samples" ? (
            <section aria-label="نمونه سوالات دوره">
              <CourseSamplesPage
                courseId={course.id}
                categories={tabs.samples.categories}
              />
            </section>
          ) : null}

          {/* تمرین‌ها — فقط بیننده‌ی دارای دسترسی */}
          {activeTab === "exercises" ? (
            <section aria-label="تمرین‌های دوره">
              {tabs.exercises.allowed ? (
                <CourseExercisesList
                  courseId={course.id}
                  categories={tabs.exercises.categories}
                />
              ) : viewer.loggedIn ? (
                <AccessPromptBox
                  icon={Dumbbell}
                  title="تمرین‌های این دوره فقط برای فراگیران آن"
                  message="برای دیدن تمرین‌های این دوره، ابتدا در آن ثبت‌نام کنید؛ پس از ثبت‌نام، دسته‌بندی‌ها و فایل‌های تمرین‌ها همین‌جا نمایش داده می‌شود."
                  actions={REGISTER_ACTIONS}
                />
              ) : (
                <AccessPromptBox
                  icon={Dumbbell}
                  title="برای دیدن تمرین‌های این دوره وارد شوید"
                  message="تمرین‌های اختصاصی هر دوره فقط برای فراگیران همان دوره نمایش داده می‌شود؛ با ورود به حساب، تمرین‌ها و پیشرفت خود را در این دوره ببینید."
                  actions={LOGIN_ACTIONS}
                />
              )}
            </section>
          ) : null}

          {/* شهریه — وضعیت پرداخت خودِ بیننده در همین دوره */}
          {activeTab === "tuition" ? (
            <section aria-label="وضعیت پرداخت شهریه">
              {enrollment ? (
                enrollment.paymentMethod === "installment" &&
                enrollment.installments.length > 0 ? (
                  <InstallmentsBlock enrollment={enrollment} />
                ) : enrollment.paymentMethod === "cash" &&
                  enrollment.paymentAmount != null ? (
                  <CashPaymentBlock enrollment={enrollment} />
                ) : (
                  <NoPaymentYetBox />
                )
              ) : viewer.loggedIn ? (
                <AccessPromptBox
                  icon={Wallet}
                  title="شما در این دوره ثبت‌نام نکرده‌اید"
                  message="پس از ثبت‌نام در این دوره، وضعیت پرداخت شهریه، اقساط و پرداخت‌های شما همین‌جا نمایش داده می‌شود."
                  actions={REGISTER_ACTIONS}
                />
              ) : (
                <AccessPromptBox
                  icon={Wallet}
                  title="برای دیدن وضعیت پرداخت خود وارد شوید"
                  message="وضعیت پرداخت شهریه، اقساط و پرداخت‌های شما در همین دوره، پس از ورود به حساب نمایش داده می‌شود."
                  actions={LOGIN_ACTIONS}
                />
              )}
            </section>
          ) : null}

          {/* وضعیت — ثبت‌نام، پرداخت‌ها و حضور و غیاب خودِ بیننده */}
          {activeTab === "status" ? (
            <section aria-label="وضعیت شما در این دوره">
              {enrollment ? (
                <EnrollmentCard enrollment={enrollment} />
              ) : viewer.loggedIn ? (
                <AccessPromptBox
                  icon={ClipboardCheck}
                  title="شما در این دوره ثبت‌نام نکرده‌اید"
                  message="وضعیت ثبت‌نام و حضور و غیاب شما پس از ثبت‌نام در همین دوره نمایش داده می‌شود."
                  actions={REGISTER_ACTIONS}
                />
              ) : (
                <AccessPromptBox
                  icon={ClipboardCheck}
                  title="برای دیدن وضعیت خود در این دوره وارد شوید"
                  message="وضعیت ثبت‌نام و حضور و غیاب شما در همین دوره، پس از ورود به حساب نمایش داده می‌شود."
                  actions={LOGIN_ACTIONS}
                />
              )}
            </section>
          ) : null}
        </div>
          </div>
        </div>

        {/* ————— استاد مالک: مالی و پرداخت‌های این دوره ————— */}
        {viewer.isOwner && teacher ? (
          <TeacherFinanceOfCourse
            teacher={teacher}
            installmentTuition={course.installmentTuition}
          />
        ) : null}
      </>
    );
  }

  return (
    <div className="panel-scope relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      {/* هاله‌ی بسیار ملایم سبز در بالای صفحه — هماهنگ با پنل کاربر */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-[1] h-80 bg-[radial-gradient(58%_75%_at_50%_0%,rgba(70,226,206,0.10),transparent_72%)] dark:bg-[radial-gradient(58%_75%_at_50%_0%,rgba(70,226,206,0.07),transparent_72%)]"
      />

      {/* فاصله‌ی امن تا منوی پایین موبایل را خودِ منو (استایل سراسری body) تامین می‌کند */}
      <main
        className={cn(
          "mx-auto flex w-full max-w-[1216px] flex-1 flex-col gap-4 px-4 pt-4 sm:gap-6 sm:px-6 sm:pt-6 md:pb-12",
          refreshing && "opacity-70 transition-opacity"
        )}
      >
        {content}
      </main>
    </div>
  );
}

/* ————————————————— کارت‌های چهارگانه‌ی تب ————————————————— */

/**
 * CourseTabCards — چهار کارت تب هم‌اندازه، هم‌طرح کارت‌های پنجگانه‌ی پنل:
 *
 *  • موبایل: چهار ستون هم‌عرض بدون اسکرول افقی — ارتفاع ۸۵px؛ آیکون بالا،
 *    شمارنده وسط، عنوان پایین.
 *  • دسکتاپ: ارتفاع ۹۶px — کادر آیکون رنگی راست، عنوان کنار آن، شمارنده‌ی
 *    درشت چپ.
 *
 * کارت فعال: حاشیه/زمینه‌ی کم‌رنگ و متن هم‌رنگ همان بخش (کلاس section-tone).
 */
function CourseTabCards({
  active,
  onSelect,
  counts,
}: {
  active: CourseTab;
  onSelect: (key: CourseTab) => void;
  counts: Record<CourseTab, number>;
}) {
  return (
    <div
      role="tablist"
      aria-label="بخش‌های صفحه‌ی دوره"
      className="grid grid-cols-4 gap-1.5 md:gap-4"
    >
      {COURSE_TABS.map((meta) => {
        const isActive = active === meta.key;
        const count = counts[meta.key];
        const Icon = meta.icon;
        return (
          <button
            key={meta.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls="course-tab-content"
            aria-label={`${meta.label} — ${faDigits(count)} ${meta.unit}`}
            title={`${meta.title} — نمایش جزئیات`}
            onClick={() => onSelect(meta.key)}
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
              {faDigits(count)}
            </span>

            {/* عنوان — موبایل: پایین؛ دسکتاپ: کنار آیکون */}
            <span
              className={cn(
                "order-3 w-full truncate text-[0.6rem] font-bold leading-4 md:order-2 md:w-auto md:text-sm md:font-black",
                isActive ? "section-tone" : "text-foreground"
              )}
            >
              {meta.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ————————————————— سربرگ تب فعال ————————————————— */

/** عنوان بخش فعال با رنگ اختصاصی + شمارنده‌ی همان بخش — هم‌سبک سربرگ پنل */
function TabHeader({
  tab,
  note,
}: {
  tab: (typeof COURSE_TABS)[number];
  note: string;
}) {
  const Icon = tab.icon;
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex min-w-0 items-center gap-2 text-base font-black text-foreground sm:text-lg">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-lg sm:size-9"
          style={{
            backgroundColor: `color-mix(in srgb, ${tab.color} 12%, transparent)`,
          }}
        >
          <Icon
            className="size-4 sm:size-5"
            strokeWidth={2}
            style={{ color: tab.color }}
          />
        </span>
        <span className="truncate">{tab.title}</span>
      </h2>
      <span className="shrink-0 select-none rounded-full border border-border bg-card px-3 py-1 text-[0.65rem] font-black tabular-nums text-muted-foreground">
        {note}
      </span>
    </div>
  );
}

/* ————————————————— جعبه‌های پیام تب‌ها ————————————————— */

/** جعبه‌ی دعوت به ورود/ثبت‌نام — وقتی بیننده به داده‌ی شخصی تب دسترسی ندارد */
function AccessPromptBox({
  icon: Icon,
  title,
  message,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  actions: readonly { label: string; href: string; primary?: boolean }[];
}) {
  return (
    <div
      className={cn(
        CARD,
        "flex flex-col items-center gap-4 px-6 py-10 text-center"
      )}
    >
      <span className="flex size-14 items-center justify-center rounded-2xl bg-panel-btn/15 text-panel-brand">
        <Icon className="size-7" strokeWidth={1.9} />
      </span>
      <div>
        <p className="text-base font-black text-foreground">{title}</p>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-6 text-muted-foreground">
          {message}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {actions.map((a) => (
          <Button
            key={`${a.href}-${a.label}`}
            asChild
            className={
              a.primary
                ? "h-11 rounded-xl bg-panel-btn px-5 text-sm font-black text-panel-btn-fg transition-all"
                : "h-11 rounded-xl border-border bg-card px-5 text-sm font-bold hover:bg-muted"
            }
          >
            <Link href={a.href}>
              {a.primary ? <LogIn className="size-4" /> : null}
              {a.label}
            </Link>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** ثبت‌نام هست ولی هنوز روش پرداختی ثبت نشده */
function NoPaymentYetBox() {
  return (
    <div
      className={cn(
        CARD,
        "flex flex-col items-center gap-4 px-6 py-10 text-center"
      )}
    >
      <span className="flex size-14 items-center justify-center rounded-2xl bg-panel-btn/15 text-panel-brand">
        <Banknote className="size-7" strokeWidth={1.9} />
      </span>
      <div>
        <p className="text-base font-black text-foreground">
          هنوز پرداختی برای این دوره ثبت نشده است
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-6 text-muted-foreground">
          به‌محض ثبت روش پرداخت (نقدی یا اقساطی) برای ثبت‌نام شما، وضعیت
          پرداخت شهریه همین‌جا نمایش داده می‌شود.
        </p>
      </div>
    </div>
  );
}

/* ————————————————— مالی و درآمدِ همین دوره (استاد مالک) ————————————————— */

/**
 * TeacherFinanceOfCourse — «برنامه‌ی اقساط یا پرداخت‌های نقدی همان دوره
 * یک‌جا» برای استادِ مالک:
 *
 *  • جمع‌بندی: پرداخت‌های نقدی و اقساط همه‌ی ثبت‌نام‌شدگان
 *  • برنامه/قالب اقساط خود دوره (سررسید هر قسط)
 *  • لیست هر ثبت‌نام‌شده با پرداخت خودش (نقدی یا اقساط)
 */
function TeacherFinanceOfCourse({
  teacher,
  installmentTuition,
}: {
  teacher: PanelCourseTeacherView;
  /** مبلغ کل طرح اقساطی دوره — برای سهم هر قسط برنامه */
  installmentTuition: number;
}) {
  const { summary, installmentPlan, enrollees } = teacher;

  return (
    <section aria-label="مالی و پرداخت‌های این دوره" className="space-y-4">
      {/* سربرگ */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black text-foreground sm:text-lg">
          <Wallet className="size-5 text-amber-600 dark:text-amber-300" />
          مالی و پرداخت‌های این دوره
        </h2>
        <span className="select-none rounded-full border border-foreground/10 bg-foreground/[0.04] px-2.5 py-1 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
          {faDigits(summary.enrolleesCount)} ثبت‌نام
        </span>
      </div>

      {/* جمع‌بندی نقدی + اقساطی همان دوره — یک‌جا */}
      <div className={cn(CARD, "flex flex-col gap-4")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <SummaryRow
            icon={Banknote}
            label="پرداخت‌های نقدی"
            paid={`${faAmount(summary.cashPaidAmount)} تومان`}
            paidCount={summary.cashPaidCount}
            pending={`${faAmount(summary.cashPendingAmount)} تومان`}
            pendingCount={summary.cashPendingCount}
          />
          <SummaryRow
            icon={CalendarClock}
            label="اقساط"
            paid={`${faAmount(summary.installmentPaidAmount)} تومان`}
            paidCount={summary.installmentPaidCount}
            pending={`${faAmount(summary.installmentPendingAmount)} تومان`}
            pendingCount={summary.installmentPendingCount}
          />
        </div>
        <p className="select-none text-[0.65rem] font-bold leading-5 text-muted-foreground">
          {faDigits(summary.studentsCount)} دانشجوی یکتا در این دوره ثبت‌نام
          کرده است.
        </p>
      </div>

      {/* برنامه/طرح اقساط دوره — تعداد و فاصله‌ی روزانه از روز ثبت‌نام */}
      {installmentPlan.count > 0 && installmentTuition > 0 ? (
        <div className={cn(CARD, "space-y-3")}>
          <h3 className="flex items-center gap-2 text-sm font-black text-foreground">
            <CalendarClock className="size-4 text-violet-600 dark:text-violet-300" />
            برنامه‌ی اقساط این دوره
          </h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Array.from({ length: installmentPlan.count }, (_, i) => {
              const shares = installmentShares(
                installmentTuition,
                installmentPlan.count
              );
              return (
                <li
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-xl border border-foreground/[0.07] bg-foreground/[0.02] px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]"
                >
                  <span className="text-sm font-black text-foreground">
                    قسط {faDigits(i + 1)}
                  </span>
                  <span className="flex items-center gap-2 text-[0.7rem] font-bold text-muted-foreground">
                    {shares[i] ? (
                      <span className="tabular-nums">
                        {faAmount(shares[i])} تومان
                      </span>
                    ) : null}
                    <span>
                      {i === 0
                        ? "روز ثبت‌نام"
                        : `${faDigits(i * installmentPlan.intervalDays)} روز بعد`}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="select-none text-[0.62rem] font-semibold leading-5 text-muted-foreground">
            سررسید اقساط برای هر ثبت‌نام از روز ثبت‌نام خود او و با فاصله‌ی{" "}
            {faDigits(installmentPlan.intervalDays)} روزه محاسبه می‌شود (قسط
            اول در لحظه‌ی ثبت‌نام).
          </p>
        </div>
      ) : null}

      {/* هر ثبت‌نام‌شده با پرداخت خودش */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black text-foreground">
          <UsersRound className="size-4 text-teal-600 dark:text-teal-300" />
          پرداخت هر ثبت‌نام‌شده
        </h3>
        {enrollees.length === 0 ? (
          <div
            className={cn(
              CARD,
              "flex flex-col items-center gap-3 px-6 py-10 text-center"
            )}
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-foreground/[0.04] dark:bg-white/[0.04]">
              <UsersRound className="size-6 text-muted-foreground" />
            </span>
            <p className="text-sm font-black text-foreground">
              هنوز کسی در این دوره ثبت‌نام نکرده است
            </p>
            <p className="max-w-xs text-xs leading-6 text-muted-foreground">
              با انتشار دوره، متقاضیان از فرم «ثبت‌نام در دوره‌ها»‌ی سایت ثبت‌نام
              می‌کنند و پرداخت‌هایشان همین‌جا یک‌جا نمایش داده می‌شود.
            </p>
          </div>
        ) : (
          <div className="max-h-96 space-y-3 overflow-y-auto pe-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/20">
            {enrollees.map((e) => (
              <EnrolleePaymentCard key={e.id} enrollee={e} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** ردیف جمع‌بندی روش پرداخت — پرداخت‌شده/مانده */
function SummaryRow({
  icon: IconCmp,
  label,
  paid,
  paidCount,
  pending,
  pendingCount,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  paid: string;
  paidCount: number;
  pending: string;
  pendingCount: number;
}) {
  return (
    <div className="rounded-xl border border-foreground/[0.07] bg-foreground/[0.02] px-3.5 py-3 dark:border-white/[0.07] dark:bg-white/[0.02]">
      <p className="flex items-center gap-2 text-xs font-black text-foreground">
        <IconCmp className="size-4 text-teal-600 dark:text-teal-300" />
        {label}
      </p>
      <div className="mt-2 space-y-1.5">
        <p className="flex items-center justify-between gap-3 text-[0.7rem] font-bold">
          <span className="text-muted-foreground">
            پرداخت‌شده ({faDigits(paidCount)}):
          </span>
          <span className="tabular-nums font-black text-emerald-600 dark:text-emerald-300">
            {paid}
          </span>
        </p>
        <p className="flex items-center justify-between gap-3 text-[0.7rem] font-bold">
          <span className="text-muted-foreground">
            مانده ({faDigits(pendingCount)}):
          </span>
          <span className="tabular-nums font-black text-amber-600 dark:text-amber-300">
            {pending}
          </span>
        </p>
      </div>
    </div>
  );
}

/** کارت پرداخت یک ثبت‌نام‌شده — نقدی یا اقساط، یک‌جا */
function EnrolleePaymentCard({ enrollee }: { enrollee: PanelCourseEnrollee }) {
  const e = enrollee;
  const status = isEnrollmentStatus(e.status) ? ENROLLMENT_STATUSES[e.status] : null;
  const payStatus = PAYMENT_STATUSES[e.paymentStatus] ?? null;
  const now = Date.now();

  const isInstallment = e.paymentMethod === "installment" && e.installments.length > 0;
  const total = e.installments.reduce((s, i) => s + i.amount, 0);
  const paidSum = e.installments
    .filter((i) => i.status === "paid")
    .reduce((s, i) => s + i.amount, 0);
  const pct = total > 0 ? Math.round((paidSum / total) * 100) : 0;

  return (
    <article className={cn(CARD, "p-4 sm:p-4")}>
      {/* سربرگ: نام + وضعیت ثبت‌نام */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/[0.07] pb-3 dark:border-white/[0.07]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-sm font-black text-panel-btn-fg"
            aria-hidden
          >
            {e.firstName.charAt(0) || "؟"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-foreground">
              {e.firstName} {e.lastName}
            </p>
            <p className="truncate text-[0.65rem] font-semibold text-muted-foreground">
              <span dir="ltr" className="tabular-nums">
                {faDigits(e.phone)}
              </span>
              {e.groupTitle ? ` · ${e.groupTitle}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {status ? <Chip className={status.badge}>{status.label}</Chip> : null}
          {e.paymentMethod ? (
            <Chip className="border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300">
              {PAYMENT_METHODS[e.paymentMethod] ?? "—"}
            </Chip>
          ) : null}
        </div>
      </div>

      {/* پرداخت نقدی */}
      {!isInstallment && e.paymentMethod === "cash" ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <span className="text-sm font-bold tabular-nums text-foreground/90">
              {e.paymentAmount != null ? `${faAmount(e.paymentAmount)} تومان` : "—"}
            </span>
            {payStatus ? (
              <Chip className={payStatus.badge}>{payStatus.label}</Chip>
            ) : null}
          </div>
          <p className="select-none text-[0.62rem] font-semibold text-muted-foreground">
            {e.paymentStatus === "paid" && e.paidAt
              ? `پرداخت‌شده در ${faDate(e.paidAt)}`
              : `تاریخ ثبت‌نام: ${faDate(e.createdAt)}`}
            {e.paymentStatus === "paid" && e.paymentRefId
              ? ` · کد پیگیری: ${faDigits(e.paymentRefId)}`
              : ""}
          </p>
        </div>
      ) : null}

      {/* پرداخت اقساطی — برنامه‌ی اقساط همان کاربر */}
      {isInstallment ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.7rem] font-black text-muted-foreground">
              {faDigits(e.installments.filter((i) => i.status === "paid").length)} از{" "}
              {faDigits(e.installments.length)} قسط پرداخت شده
            </p>
            <p className="text-[0.7rem] font-bold tabular-nums text-muted-foreground">
              مانده:{" "}
              <span className="font-black text-amber-600 dark:text-amber-300">
                {faAmount(Math.max(0, total - paidSum))} تومان
              </span>
            </p>
          </div>
          <Progress
            value={pct}
            className="h-1.5 bg-foreground/10 dark:bg-white/10"
            aria-label={`پیشرفت پرداخت اقساط: ${faDigits(pct)} درصد`}
          />
          <ul className="space-y-1.5">
            {e.installments.map((i) => {
              const isOverdue =
                i.status === "overdue" ||
                (i.status === "pending" && new Date(i.dueDate).getTime() < now);
              const badge = isOverdue
                ? INSTALLMENT_BADGES.overdue
                : INSTALLMENT_BADGES[i.status];
              return (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-foreground/[0.07] bg-foreground/[0.02] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.02]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-foreground">
                      قسط {faDigits(i.index)}
                    </span>
                    <span className="text-xs font-bold tabular-nums text-foreground/90">
                      {faAmount(i.amount)} تومان
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="select-none text-[0.6rem] font-semibold text-muted-foreground">
                      سررسید: {faDate(i.dueDate)}
                    </span>
                    {badge ? (
                      <Chip className={badge.badge}>
                        {i.status === "paid" ? (
                          <Check className="size-3" strokeWidth={3} />
                        ) : isOverdue ? (
                          <X className="size-3" strokeWidth={3} />
                        ) : (
                          <Hourglass className="size-3" />
                        )}
                        {badge.label}
                      </Chip>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {/* بدون پرداخت ثبت‌شده */}
      {!e.paymentMethod ? (
        <p className="mt-3 select-none text-[0.65rem] font-semibold leading-5 text-muted-foreground">
          هنوز روش پرداختی برای این ثبت‌نام ثبت نشده است — تاریخ ثبت‌نام:{" "}
          {faDate(e.createdAt)}
        </p>
      ) : null}
    </article>
  );
}

/* ————————————————— اسکلت بارگذاری ————————————————— */

function CoursePageSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6" aria-hidden="true">
      {/* نوار بالا */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-11 animate-pulse rounded-2xl bg-foreground/10 dark:bg-white/10" />
          <div className="space-y-2">
            <div className="h-4 w-36 animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
            <div className="h-2.5 w-24 animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="size-9 animate-pulse rounded-xl bg-foreground/10 dark:bg-white/10" />
          <div className="size-9 animate-pulse rounded-xl bg-foreground/10 dark:bg-white/10" />
          <div className="size-9 animate-pulse rounded-xl bg-foreground/10 dark:bg-white/10" />
        </div>
      </div>

      {/* کارت دوره — تمام‌عرض */}
      <div className={cn(CARD, "animate-pulse space-y-3")}>
        <div className="h-6 w-2/3 animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
        <div className="h-3 w-full animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
        <div className="h-3 w-4/5 animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
        <div className="mt-4 h-16 animate-pulse rounded-2xl bg-foreground/[0.07] dark:bg-white/[0.07]" />
      </div>

      {/* چهار کارت تب */}
      <div className="grid grid-cols-4 gap-1.5 md:gap-4">
        {[0, 1, 2, 3].map((k) => (
          <div
            key={k}
            className="h-[85px] animate-pulse rounded-2xl border border-border bg-card md:h-24"
          />
        ))}
      </div>

      {/* محتوای تب */}
      <div className={cn(CARD, "animate-pulse space-y-3")}>
        <div className="h-5 w-44 animate-pulse rounded bg-foreground/10 dark:bg-white/10" />
        <div className="h-28 animate-pulse rounded-2xl bg-foreground/[0.07] dark:bg-white/[0.07]" />
      </div>
    </div>
  );
}
