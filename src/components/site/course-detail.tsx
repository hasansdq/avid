import {
  ArrowLeft,
  ArrowRight,
  Armchair,
  BookOpen,
  Cake,
  CalendarClock,
  CalendarDays,
  Clock,
  CreditCard,
  Gauge,
  Info,
  Layers,
  ScrollText,
  Sparkles,
  User,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { Course } from "@prisma/client";
import { COURSE_TYPES, isCourseType } from "@/lib/course-theme";
import type { PublicCourseAvailability } from "@/lib/availability";
import {
  courseCapacityLabel,
  courseGenderLabel,
  coursePrereqList,
  courseTypeLabel,
  isSingleGenderCourse,
} from "@/lib/course-public";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CourseCover } from "@/components/site/course-cover";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";

/**
 * CourseDetail — صفحه‌ی تکی دوره (/course/[id])
 *
 * دسکتاپ (lg و بالاتر): سایدبار سمت راست (چسبان هنگام اسکرول) با دو باکس —
 * «شهریه و ثبت‌نام» و «اطلاعات دوره» — و ستون اصلی سمت چپ با عرض بیشتر:
 * تصویر دوره، عنوان، توضیحات راست‌چین‌شده (justify) و فهرست پیش‌نیازها.
 *
 * موبایل: از بالا به پایین تصویر، عنوان، باکس فشرده‌ی «اطلاعات دوره» با
 * فونت کوچک‌تر و آیکون، توضیحات و پیش‌نیازها؛ و نوار ثابتِ پایین صفحه
 * (مقاوم در برابر اسکرول) با شهریه‌ی همان دوره و دکمه‌ی ثبت‌نام.
 *
 * دکمه‌ی ثبت‌نام → /enroll?course=عنوان (صفحه‌ی «ثبت‌نام و پرداخت»).
 */

type Tone = "teal" | "amber" | "violet" | "emerald";

const TONE: Record<Tone, string> = {
  teal: "bg-teal-500/10 text-teal-600 dark:bg-teal-400/10 dark:text-teal-300",
  amber:
    "bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300",
  violet:
    "bg-violet-500/10 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300",
  emerald:
    "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300",
};

interface InfoItem {
  icon: LucideIcon;
  label: string;
  value: string;
  tone: Tone;
  /** مقدار بلند (مثل زمان‌بندی) — در موبایل دو ستون را می‌گیرد و در دسکتاپ زیر هم می‌نشیند */
  wide?: boolean;
}

const BOX_CLASS =
  "rounded-[1.75rem] border border-foreground/[0.08] bg-card/85 shadow-xl shadow-black/[0.05] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#08110e]/80 dark:shadow-black/20";

const REGISTER_BUTTON_CLASS =
  "h-12 w-full rounded-2xl border-0 bg-gradient-to-l from-teal-400 to-emerald-600 text-sm font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:shadow-xl hover:shadow-teal-500/35 hover:brightness-110 active:scale-[0.98] dark:from-teal-300 dark:to-emerald-400";

export function CourseDetail({
  course,
  installmentCount,
  availability,
}: {
  course: Course;
  /** تعداد اقساط این دوره (صفر = طرح پیش‌فرض) */
  installmentCount: number;
  availability: PublicCourseAvailability | null;
}) {
  const typeMeta = isCourseType(course.type)
    ? COURSE_TYPES[course.type]
    : COURSE_TYPES.online;
  const TypeIcon = typeMeta.icon;

  const full = availability?.full ?? false;
  const singleGender = isSingleGenderCourse(course.gender);
  const prerequisites = coursePrereqList(course.prerequisites);

  // دکمه‌ی ثبت‌نام → صفحه‌ی «ثبت‌نام و پرداخت» همین دوره (تایید شماره/ورود و سپس پرداخت)
  const registerHref = `/enroll?course=${encodeURIComponent(course.title)}`;

  // ————— فهرست «اطلاعات دوره» — مشترک بین باکس دسکتاپ و باکس فشرده‌ی موبایل —————
  const items: InfoItem[] = [
    {
      icon: TypeIcon,
      label: "نوع دوره",
      value: courseTypeLabel(course.type),
      tone:
        course.type === "inperson"
          ? "amber"
          : course.type === "hybrid"
            ? "violet"
            : "teal",
    },
    { icon: Gauge, label: "سطح دوره", value: course.level || "مقدماتی", tone: "teal" },
    ...(course.instructor
      ? [
          {
            icon: User,
            label: "مدرس",
            value: course.instructor,
            tone: "violet" as Tone,
          },
        ]
      : []),
    {
      icon: Armchair,
      label: "ظرفیت",
      value: courseCapacityLabel(course.capacity, faDigits),
      tone: full ? ("amber" as Tone) : ("teal" as Tone),
    },
    ...(course.ageGroup
      ? [{ icon: Cake, label: "گروه سنی", value: course.ageGroup, tone: "amber" as Tone }]
      : []),
    {
      icon: Users,
      label: "جنسیت",
      value: `${courseGenderLabel(course.gender)}${singleGender ? " (تک‌جنس)" : ""}`,
      tone: singleGender ? "violet" : "teal",
    },
    ...(course.startDate
      ? [
          {
            icon: CalendarClock,
            label: "تاریخ شروع",
            value: course.startDate,
            tone: "emerald" as Tone,
            wide: true,
          },
        ]
      : []),
    ...(course.hours > 0
      ? [
          {
            icon: Clock,
            label: "مدت دوره",
            value: `${faDigits(course.hours)} ساعت`,
            tone: "teal" as Tone,
          },
        ]
      : []),
    ...(course.sessions > 0
      ? [
          {
            icon: Layers,
            label: "تعداد جلسات",
            value: `${faDigits(course.sessions)} جلسه`,
            tone: "teal" as Tone,
          },
        ]
      : []),
    ...(course.type !== "online" && course.schedule
      ? [
          {
            icon: CalendarDays,
            label: "زمان‌بندی",
            value: course.schedule,
            tone: "amber" as Tone,
            wide: true,
          },
        ]
      : []),
  ];

  const priceLabel =
    course.cashTuition === 0
      ? "رایگان"
      : faDigits(course.cashTuition.toLocaleString("en-US"));

  /** دکمه‌ی ثبت‌نام — قفل ظرفیت / لینک ثبت‌نام */
  function RegisterButton({ size = "lg" }: { size?: "lg" | "sm" }) {
    const large = size === "lg";
    if (full) {
      return (
        <Button
          disabled
          aria-disabled
          className={cn(
            large ? "h-12 w-full text-sm" : "h-11 shrink-0 px-5 text-sm",
            "cursor-not-allowed rounded-2xl bg-red-500/10 font-black text-red-600 hover:bg-red-500/10 dark:bg-red-400/10 dark:text-red-300 dark:hover:bg-red-400/10"
          )}
        >
          <XCircle className="size-4" />
          ظرفیت تکمیل شده
        </Button>
      );
    }
    return (
      <Button
        asChild
        className={large ? REGISTER_BUTTON_CLASS : cn(REGISTER_BUTTON_CLASS, "h-11 w-auto shrink-0 rounded-xl px-5")}
      >
        <Link href={registerHref} aria-label={`ثبت‌نام در دوره ${course.title}`}>
          {large ? "ثبت‌نام در دوره" : "ثبت‌نام"}
          <ArrowLeft className="size-4" />
        </Link>
      </Button>
    );
  }

  return (
    <>
      <div className="mx-auto w-full max-w-7xl px-0 pt-24 lg:px-4 lg:pt-28">
        {/* بازگشت به فهرست دوره‌ها — دسکتاپ (بالای تصویر) */}
        <Link
          href="/#courses"
          className="mb-5 hidden items-center gap-2 text-xs font-bold text-muted-foreground transition-colors hover:text-teal-600 lg:inline-flex dark:hover:text-teal-300"
        >
          <ArrowRight className="size-4" />
          بازگشت به فهرست دوره‌ها
        </Link>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start xl:gap-10">
          {/* ————————— ستون اصلی (دسکتاپ: سمت چپ با عرض بیشتر) ————————— */}
          <div className="min-w-0 lg:order-2 lg:col-span-8">
            {/* تصویر دوره */}
            <div
              className={cn(
                "relative aspect-[16/9] w-full overflow-hidden rounded-b-[1.75rem] bg-foreground/[0.03] shadow-lg shadow-black/[0.08]",
                "lg:rounded-[1.75rem] lg:border lg:border-foreground/[0.08] lg:shadow-2xl lg:shadow-black/[0.08] dark:border-white/[0.08]"
              )}
            >
              <CourseCover
                icon={course.icon}
                imageUrl={course.imageUrl}
                theme={course.theme}
                alt={`تصویر دوره ${course.title}`}
                sizes="(max-width: 1024px) 100vw, 66vw"
                priority
              />
              {/* گرادیان خوانایی روی لبه‌های تصویر */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(to top, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.05) 30%, rgba(0,0,0,0) 60%, rgba(0,0,0,0.18) 100%)",
                }}
              />
              {/* نشان نوع + برچسب ویژه — روی تصویر */}
              <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3 py-1.5 text-[0.7rem] font-black text-white shadow-lg backdrop-blur-md">
                  <TypeIcon className="size-3.5" />
                  {courseTypeLabel(course.type)}
                </span>
                {course.tag ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-l from-violet-400 to-fuchsia-500 px-3 py-1.5 text-[0.68rem] font-black text-violet-950 shadow-lg shadow-violet-500/40">
                    <Sparkles className="size-3" />
                    {course.tag}
                  </span>
                ) : null}
              </div>
              {/* چیپ جلسه — پایین تصویر */}
              {course.sessions > 0 ? (
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3 py-1.5 text-[0.68rem] font-bold text-white shadow-lg backdrop-blur-md sm:bottom-4 sm:right-4">
                  <Layers className="size-3.5" />
                  {faDigits(course.sessions)} جلسه
                </span>
              ) : null}
            </div>

            <div className="px-4 pt-4 sm:px-6 lg:px-0 lg:pt-8">
              {/* بازگشت — موبایل (زیر تصویر) */}
              <Link
                href="/#courses"
                className="inline-flex items-center gap-1.5 text-[0.72rem] font-bold text-muted-foreground transition-colors hover:text-teal-600 lg:hidden dark:hover:text-teal-300"
              >
                <ArrowRight className="size-3.5" />
                همه دوره‌ها
              </Link>

              {/* عنوان و نشان‌ها */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="rounded-full border-teal-600/25 bg-teal-500/10 px-3 py-1 text-[0.7rem] font-bold text-teal-700 hover:bg-teal-500/10 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300 dark:hover:bg-teal-400/10"
                >
                  {course.level || "مقدماتی"}
                </Badge>
                {course.category && course.category !== "عمومی" ? (
                  <Badge
                    variant="outline"
                    className="rounded-full border-foreground/15 bg-foreground/[0.04] px-3 py-1 text-[0.7rem] font-bold text-muted-foreground hover:bg-foreground/[0.04]"
                  >
                    {course.category}
                  </Badge>
                ) : null}
                {singleGender ? (
                  <Badge className="rounded-full border border-violet-500/25 bg-violet-500/15 px-3 py-1 text-[0.7rem] font-black text-violet-700 hover:bg-violet-500/15 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300 dark:hover:bg-violet-400/15">
                    <Users className="size-3" />
                    ویژه‌ی {courseGenderLabel(course.gender)}
                  </Badge>
                ) : null}
                {full ? (
                  <Badge className="rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-[0.7rem] font-black text-red-700 hover:bg-red-500/10 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300 dark:hover:bg-red-400/10">
                    <XCircle className="size-3" />
                    ظرفیت تکمیل
                  </Badge>
                ) : null}
              </div>

              <h1 className="mt-3 text-2xl font-black leading-[1.4] tracking-tight text-foreground sm:text-3xl lg:mt-4 lg:text-4xl lg:leading-[1.35]">
                {course.title}
              </h1>

              {/* ————— باکس فشرده‌ی «اطلاعات دوره» — فقط موبایل ————— */}
              <div className={cn("mt-5 p-4 lg:hidden", BOX_CLASS)}>
                <div className="mb-3 flex items-center gap-2 text-xs font-black text-foreground">
                  <Info className="size-3.5 text-teal-600 dark:text-teal-300" />
                  اطلاعات دوره
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                  {items.map((it) => {
                    const Icon = it.icon;
                    return (
                      <div
                        key={it.label}
                        className={cn("flex min-w-0 items-start gap-2", it.wide && "col-span-2")}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
                            TONE[it.tone]
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <dt className="text-[0.65rem] font-medium text-muted-foreground">
                            {it.label}
                          </dt>
                          <dd className="mt-0.5 break-words text-[0.78rem] font-bold leading-5 text-foreground">
                            {it.value}
                          </dd>
                        </div>
                      </div>
                    );
                  })}
                </dl>
              </div>

              {/* ————— توضیحات دوره — متن راست‌چین‌شده (justify) ————— */}
              <section className="mt-8 lg:mt-10">
                <div>
                  <h2 className="flex items-center gap-2.5 text-base font-black text-foreground lg:text-lg">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-500 text-teal-950 shadow-md shadow-teal-500/25 dark:from-teal-300 dark:to-emerald-400">
                      <BookOpen className="size-4.5" />
                    </span>
                    درباره‌ی این دوره
                  </h2>
                  <div className="mt-4 rounded-3xl border border-foreground/[0.07] bg-foreground/[0.025] p-5 dark:border-white/[0.07] dark:bg-white/[0.03] sm:p-6">
                    <RichContent
                      value={course.description}
                      className="text-justify text-[0.95rem] leading-8 text-foreground/85 lg:text-base lg:leading-9"
                    />
                  </div>
                </div>
              </section>

              {/* ————— پیش‌نیازها ————— */}
              <section className="mt-8 lg:mt-10">
                <div>
                  <h2 className="flex items-center gap-2.5 text-base font-black text-foreground lg:text-lg">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400 to-fuchsia-500 text-white shadow-md shadow-violet-500/25 dark:from-violet-300 dark:to-fuchsia-400 dark:text-violet-950">
                      <ScrollText className="size-4.5" />
                    </span>
                    پیش‌نیازهای دوره
                  </h2>
                  {prerequisites.length > 0 ? (
                    <ol className="mt-4 grid gap-3 sm:grid-cols-2">
                      {prerequisites.map((p, i) => (
                        <li
                          key={`${i}-${p}`}
                          className="flex items-start gap-3 rounded-2xl border border-foreground/[0.07] bg-foreground/[0.025] p-4 transition-colors hover:border-teal-500/30 hover:bg-teal-500/[0.05] dark:border-white/[0.07] dark:bg-white/[0.03] dark:hover:border-teal-400/30 dark:hover:bg-teal-400/[0.06]"
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-l from-teal-400 to-emerald-500 text-[0.7rem] font-black text-teal-950 shadow-sm shadow-teal-500/25 dark:from-teal-300 dark:to-emerald-400">
                            {faDigits(i + 1)}
                          </span>
                          <span className="min-w-0 pt-0.5 text-sm font-semibold leading-6 text-foreground">
                            {p}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4 text-sm font-semibold text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/[0.06] dark:text-emerald-200">
                      <Sparkles className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                      این دوره پیش‌نیاز خاصی ندارد و از پایه شروع می‌شود.
                    </div>
                  )}
                </div>
              </section>

              {/* دکمه‌ی ثابت پایین صفحه (موبایل) روی فوتر نمی‌افتد؛ فقط انتهای ستون فاصله می‌گیرد */}
              <div aria-hidden className="h-4" />
            </div>
          </div>

          {/* ————————— سایدبار (فقط دسکتاپ — سمت راست) ————————— */}
          <aside className="hidden lg:order-1 lg:col-span-4 lg:block">
            <div className="sticky top-28 space-y-5">
              {/* باکس ۱ — شهریه و دکمه‌ی ثبت‌نام */}
              <div>
                <div className={cn("relative overflow-hidden p-6", BOX_CLASS)}>
                  {/* نوار گرادیانی بالای باکس */}
                  <span
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-teal-400 via-emerald-500 to-violet-500"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-muted-foreground">
                      شهریه‌ی دوره
                    </span>
                    {course.cashTuition === 0 ? (
                      <Badge className="rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1 text-xs font-black text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300 dark:hover:bg-emerald-400/10">
                        رایگان
                      </Badge>
                    ) : null}
                  </div>

                  {course.cashTuition > 0 ? (
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-[1.9rem] font-black tabular-nums tracking-tight text-foreground">
                        {priceLabel}
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">
                        تومان
                      </span>
                    </div>
                  ) : null}

                  {course.installmentTuition > 0 ? (
                    <div className="mt-3 flex items-start gap-2 rounded-xl bg-foreground/[0.035] px-3 py-2.5 text-xs leading-5 text-muted-foreground dark:bg-white/[0.04]">
                      <CreditCard className="mt-0.5 size-3.5 shrink-0 text-violet-500 dark:text-violet-300" />
                      <span>
                        امکان پرداخت اقساطی
                        {installmentCount > 0
                          ? ` در ${faDigits(installmentCount)} قسط`
                          : ""}
                        :{" "}
                        <span className="font-black text-foreground">
                          {faDigits(course.installmentTuition.toLocaleString("en-US"))}
                        </span>{" "}
                        تومان
                      </span>
                    </div>
                  ) : null}

                  {singleGender ? (
                    <p className="mt-3 flex items-start gap-2 rounded-xl bg-violet-500/[0.08] px-3 py-2.5 text-xs leading-5 text-violet-800 dark:bg-violet-400/[0.1] dark:text-violet-200">
                      <Users className="mt-0.5 size-3.5 shrink-0" />
                      این دوره ویژه‌ی {courseGenderLabel(course.gender)} است و ثبت‌نام
                      فقط برای {courseGenderLabel(course.gender)} امکان‌پذیر است.
                    </p>
                  ) : null}

                  {full ? (
                    <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-500/[0.08] px-3 py-2.5 text-xs leading-5 text-red-700 dark:bg-red-400/[0.1] dark:text-red-300">
                      <XCircle className="mt-0.5 size-3.5 shrink-0" />
                      ظرفیت این دوره تکمیل شده است؛ فعلا ثبت‌نام جدید ممکن نیست.
                    </p>
                  ) : null}

                  <div className="mt-5">
                    <RegisterButton />
                  </div>
                  <p className="mt-3 text-center text-[0.7rem] leading-5 text-muted-foreground">
                    با ثبت‌نام، شماره موبایل خود را تأیید می‌کنید و جای خود را در
                    دوره رزرو می‌کنید.
                  </p>
                </div>
              </div>

              {/* باکس ۲ — اطلاعات دوره */}
              <div>
                <div className={cn("p-6", BOX_CLASS)}>
                  <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-teal-500/10 text-teal-600 dark:bg-teal-400/10 dark:text-teal-300">
                      <Info className="size-4" />
                    </span>
                    اطلاعات دوره
                  </h2>
                  {/* چیدمان دوستونی فشرده — برای هر مورد: آیکون + برچسب و مقدار زیر هم؛
                      موارد بلند (تاریخ شروع، زمان‌بندی) هر دو ستون را می‌گیرند تا نشکنند */}
                  <dl className="mt-4 grid grid-cols-2 gap-3">
                    {items.map((it) => {
                      const Icon = it.icon;
                      return (
                        <div
                          key={it.label}
                          className={cn(
                            "min-w-0 rounded-2xl bg-foreground/[0.03] p-3 dark:bg-white/[0.04]",
                            it.wide && "col-span-2"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-lg",
                                TONE[it.tone]
                              )}
                            >
                              <Icon className="size-3.5" />
                            </span>
                            <dt className="truncate text-[0.68rem] font-medium text-muted-foreground">
                              {it.label}
                            </dt>
                          </div>
                          <dd className="mt-1.5 break-words text-[0.85rem] font-bold leading-6 text-foreground">
                            {it.value}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* ————— نوار ثابت پایین صفحه (موبایل): شهریه + دکمه‌ی ثبت‌نام ————— */}
      <div className="fixed inset-x-0 bottom-0 z-[46] lg:hidden">
        <div className="mx-auto max-w-md px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.65rem)]">
          <div
            className={cn(
              "flex items-center justify-between gap-3 px-3 py-2.5",
              "rounded-2xl border border-foreground/[0.08] bg-background/95 shadow-2xl shadow-black/15 backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#050b09]/95 dark:shadow-black/40"
            )}
          >
            <div className="min-w-0">
              <span className="block text-[0.65rem] font-medium leading-4 text-muted-foreground">
                شهریه‌ی دوره
              </span>
              <span className="block truncate text-base font-black leading-6 tabular-nums text-foreground">
                {priceLabel}
                {course.cashTuition > 0 ? (
                  <span className="ms-1 text-[0.65rem] font-medium text-muted-foreground">
                    تومان
                  </span>
                ) : null}
              </span>
            </div>
            <RegisterButton size="sm" />
          </div>
        </div>
      </div>
    </>
  );
}
