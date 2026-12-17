"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  Armchair,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  Clock,
  Layers,
  ScrollText,
  Sparkles,
  User,
  Users,
  XCircle,
  Cake,
  type LucideIcon,
} from "lucide-react";
import type { Course } from "@prisma/client";
import {
  COURSE_TYPES,
  getCourseIcon,
  getCourseTheme,
  isCourseType,
  type CourseType,
} from "@/lib/course-theme";
import { faDigits } from "@/lib/fa";
import { MathText } from "@/components/math/math-text";
import { richTextPreview } from "@/lib/rich/rich-html";
import type { PublicAvailabilityMap } from "@/lib/availability";
import {
  courseCapacityLabel,
  courseGenderLabel,
  coursePrereqList,
  courseTypeLabel,
} from "@/lib/course-public";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * کارت‌های دوره — مشترک بین صفحه‌ی اول (بخش «دوره‌های آموزشی») و صفحه‌ی
 * «ثبت‌نام در دوره‌ها» (/register):
 *  • CourseCard     — کارت شبکه‌ای با تصویر جلد (دسکتاپ/تبلت)
 *  • CourseListCard — کارت افقی فشرده‌ی تک‌ستونی (موبایل): تصویر/آیکون در
 *                     سمت راست، عنوان درشت و ظرفیت/گروه سنی کوچک در سمت چپ
 * کلیک روی هر کارت → صفحه‌ی تکی دوره (/course/[id])؛ دکمه‌ی «ثبت‌نام»
 * کارت شبکه‌ای → صفحه‌ی «ثبت‌نام و پرداخت» (/enroll?course=…).
 */

export type CourseFilter = "all" | CourseType;

/** آیکون داینامیک رجیستری را بدون ساخت کامپوننت در رندر نمایش می‌دهد */
function RegistryIcon({
  Comp,
  className,
  strokeWidth,
}: {
  Comp: LucideIcon;
  className?: string;
  strokeWidth?: number;
}) {
  return <Comp className={className} strokeWidth={strokeWidth} />;
}

export const COURSE_FILTERS: { key: CourseFilter; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "online", label: "آنلاین" },
  { key: "inperson", label: "حضوری" },
  { key: "hybrid", label: "حضوری و آنلاین" },
];

export function CourseCard({
  course,
  availability,
}: {
  course: Course;
  availability?: PublicAvailabilityMap;
}) {
  const theme = getCourseTheme(course.theme);
  const typeMeta = isCourseType(course.type)
    ? COURSE_TYPES[course.type]
    : COURSE_TYPES.online;
  const TypeIcon = typeMeta.icon;

  // وضعیت ظرفیت — فقط پرچمِ «تکمیل» برای قفل‌کردن کارت؛ اعداد باقیمانده به کاربر نمایش داده نمی‌شوند
  const avail = availability?.[course.title];
  const full = avail?.full ?? false;

  // تصویر جلد دوره — طرح جدید کارت‌ها بر پایه‌ی تصویر است؛
  // در نبود/خرابی تصویر، هدر گرادیانی با آیکون به عنوان جایگزین امن رندر می‌شود
  const [imageFailed, setImageFailed] = React.useState(false);
  const showImage = Boolean(course.imageUrl?.trim()) && !imageFailed;

  return (
    <article
      className={cn(
        "group glass relative flex h-full flex-col overflow-hidden rounded-3xl transition-all duration-300 hover:-translate-y-2 hover:border-foreground/20 hover:shadow-2xl",
        theme.glow
      )}
    >
      {/* ————— لینک پوششی کل کارت → صفحه‌ی تکی دوره —————
          کل کارت (تصویر، عنوان، توضیحات، اطلاعات) با کلیک به صفحه‌ی اختصاصی
          همان دوره می‌رود؛ دکمه‌ی «ثبت‌نام» با z بالاتر روی این لینک می‌نشیند
          و مستقیماً به فرم ثبت‌نام لینک می‌شود. */}
      <Link
        href={`/course/${course.id}`}
        aria-label={`مشاهده جزئیات دوره ${course.title}`}
        className="absolute inset-0 z-[5] outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 focus-visible:ring-inset"
      />

      {/* ————— سربرگ تصویری دوره ————— */}
      <div className="relative aspect-video w-full shrink-0 overflow-hidden">
        {showImage ? (
          <Image
            src={course.imageUrl}
            alt={`جلد دوره ${course.title}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
            onError={() => setImageFailed(true)}
          />
        ) : (
          /* جایگزین دفاعی — فقط وقتی تصویری ثبت نشده یا بارگذاریش شکست خورده باشد */
          <div
            className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br ${theme.tile}`}
          >
            <RegistryIcon
              Comp={getCourseIcon(course.icon)}
              className="size-16 text-white/90"
              strokeWidth={1.5}
            />
          </div>
        )}

        {/* گرادیان خوانایی — بالا و پایین تصویر */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to top, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.08) 34%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.22) 100%)",
          }}
        />

        {/* نشان نوع (آنلاین/حضوری) + برچسب ویژه — روی تصویر */}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-2.5 py-1 text-[0.65rem] font-black text-white shadow-lg backdrop-blur-md">
            <TypeIcon className="size-3" />
            {typeMeta.label}
          </span>
          {course.tag ? (
            <span className="rounded-full bg-gradient-to-l from-violet-400 to-fuchsia-500 px-2.5 py-1 text-[0.6rem] font-black text-violet-950 shadow-lg shadow-violet-500/40">
              {course.tag}
            </span>
          ) : null}
        </div>

        {/* تعداد جلسه — چیپ شیشه‌ای پایین تصویر */}
        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-2.5 py-1 text-[0.62rem] font-bold text-white shadow-lg backdrop-blur-md">
          <Layers className="size-3" />
          {faDigits(course.sessions)} جلسه {typeMeta.label}
        </span>
      </div>

      {/* ————— بدنه‌ی کارت ————— */}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-base font-black leading-7 text-foreground transition-colors group-hover:text-teal-600 dark:group-hover:text-teal-300">
          {course.title}
        </h3>
        <span className="mt-1 inline-flex items-center gap-1 text-[0.65rem] font-bold text-teal-700/80 transition-colors group-hover:text-teal-700 dark:text-teal-300/80 dark:group-hover:text-teal-300">
          مشاهده‌ی جزئیات دوره
          <ArrowLeft className="size-3 transition-transform group-hover:-translate-x-0.5" />
        </span>
        <p className="mt-2 text-xs leading-6 text-muted-foreground line-clamp-3">
          <MathText as="span" value={richTextPreview(course.description)} />
        </p>

        {/* meta chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.65rem] font-semibold text-muted-foreground">
          <span className="flex items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2.5 py-1">
            <Clock className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />
            {faDigits(course.hours)} ساعت
          </span>
          {/* کارآموزان — عدد نمایشی دوره؛ فقط وقتی مقدار ثبت شده باشد
              (از فرم مدیر حذف شده؛ دوره‌های جدید بدون این چیپ هستند) */}
          {course.students > 0 ? (
            <span className="flex items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2.5 py-1">
              <Users className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />
              {faDigits(course.students)} کارآموز
            </span>
          ) : null}
          <Badge
            variant="outline"
            className="rounded-full border-teal-600/25 bg-teal-500/10 px-2.5 py-1 text-[0.65rem] font-bold text-teal-700 hover:bg-teal-500/10 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300"
          >
            {course.level}
          </Badge>
          {course.instructor ? (
            <span className="flex max-w-full items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2.5 py-1">
              <User className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />
              <span className="truncate">{course.instructor}</span>
            </span>
          ) : null}
          {/* ظرفیت — برای همه‌ی دوره‌ها (حضوری و آنلاین)؛ فقط ظرفیت کل/تکمیل، بدون باقیمانده */}
          {course.capacity > 0 ? (
            full ? (
              <span
                className="flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1 font-black text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300"
                aria-label="ظرفیت این دوره تکمیل شده است"
              >
                <XCircle className="size-3 shrink-0" />
                ظرفیت تکمیل
              </span>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2.5 py-1 font-black text-muted-foreground">
                <Armchair className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />
                ظرفیت: {faDigits(course.capacity)} نفر
              </span>
            )
          ) : null}
          {/* جنسیت مخاطبان — فقط دوره‌های تک‌جنس برچسب دارند (مختلط بدون برچسب) */}
          {course.gender === "female" || course.gender === "male" ? (
            <span className="rounded-full bg-violet-500/15 px-2.5 py-1 font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
              ویژه‌ی {courseGenderLabel(course.gender)}
            </span>
          ) : null}
          {/* تاریخ شروع دوره — متن آزاد مدیر */}
          {course.startDate ? (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 font-black text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300">
              <CalendarClock className="size-3 shrink-0" />
              شروع: {course.startDate}
            </span>
          ) : null}
        </div>

        {/* پیش‌نیازهای دوره — فهرست قابل گسترش مدیر */}
        {coursePrereqList(course.prerequisites).length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-foreground/[0.07] bg-foreground/[0.03] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <span className="inline-flex items-center gap-1 text-[0.62rem] font-black text-muted-foreground">
              <ScrollText className="size-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
              پیش‌نیازها:
            </span>
            {coursePrereqList(course.prerequisites).map((p) => (
              <span
                key={p}
                className="rounded-lg border border-foreground/10 bg-foreground/[0.03] px-2 py-0.5 text-[0.6rem] font-bold text-foreground/80 dark:border-white/10 dark:bg-white/[0.04] dark:text-foreground/85"
              >
                {p}
              </span>
            ))}
          </div>
        ) : null}

        {/* زمان‌بندی (دوره‌های حضوری و ترکیبی) */}
        {course.type !== "online" && course.schedule ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-foreground/[0.07] bg-foreground/[0.03] px-3 py-2 text-[0.65rem] font-semibold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5 shrink-0 text-amber-500 dark:text-amber-300" />
              {course.schedule}
            </span>
          </div>
        ) : null}

        {/* فاصله‌ی انعطاف‌پذیر — فوتر را در کارت‌های هم‌قد به پایین می‌چسباند */}
        <div aria-hidden className="mt-5 flex-1" />

        {/* footer row */}
        <div className="flex items-center justify-between gap-3 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
          <div className="min-w-0">
            <span className="block text-[0.65rem] font-medium text-muted-foreground">
              شهریه‌ی نقدی دوره
            </span>
            {course.cashTuition === 0 ? (
              <Badge className="mt-1 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-1 text-[0.65rem] font-black text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300 dark:hover:bg-emerald-400/10">
                رایگان
              </Badge>
            ) : (
              <span className="mt-1 block text-sm font-black text-foreground">
                {faDigits(course.cashTuition.toLocaleString("en-US"))}{" "}
                <span className="text-[0.6rem] font-medium text-muted-foreground">
                  تومان
                </span>
              </span>
            )}
          </div>
          {/* دکمه‌ی ثبت‌نام — لینک مستقیم به صفحه‌ی «ثبت‌نام و پرداخت» (/enroll)
              با پیش‌انتخاب همین دوره (?course=عنوان)؛ دوره‌ی تکمیل قفل است */}
          {full ? (
            <Button
              disabled
              size="sm"
              aria-disabled
              className={cn(
                "relative z-10 h-10 shrink-0 cursor-not-allowed rounded-xl px-5 text-xs font-black transition-all",
                "bg-red-500/10 text-red-600 hover:bg-red-500/10 dark:bg-red-400/10 dark:text-red-300 dark:hover:bg-red-400/10"
              )}
            >
              <XCircle className="size-3.5" />
              ظرفیت تکمیل
            </Button>
          ) : (
            <Button
              asChild
              size="sm"
              className="relative z-10 h-10 shrink-0 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 px-5 text-xs font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:shadow-teal-400/40 hover:brightness-105 dark:from-teal-300 dark:to-emerald-400"
            >
              <Link
                href={`/enroll?course=${encodeURIComponent(course.title)}`}
                aria-label={`ثبت‌نام در دوره ${course.title}`}
              >
                ثبت‌نام
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * CourseListCard — کارت افقی فشرده‌ی موبایل (لیست تک‌ستونی صفحه‌ی ثبت‌نام):
 * تصویر/آیکون در سمت راست، عنوان درشت و سپس ظرفیت و گروه سنی با فونت
 * کوچک در سمت چپ؛ کل کارت لینک به صفحه‌ی تکی دوره است.
 */
export function CourseListCard({
  course,
  availability,
}: {
  course: Course;
  availability?: PublicAvailabilityMap;
}) {
  const theme = getCourseTheme(course.theme);
  const typeMeta = isCourseType(course.type)
    ? COURSE_TYPES[course.type]
    : COURSE_TYPES.online;
  const TypeIcon = typeMeta.icon;
  const Icon = getCourseIcon(course.icon);
  const prereqs = coursePrereqList(course.prerequisites);
  const full = availability?.[course.title]?.full ?? false;

  const [imageFailed, setImageFailed] = React.useState(false);
  const showImage = Boolean(course.imageUrl?.trim()) && !imageFailed;

  return (
    <Link
      href={`/course/${course.id}`}
      aria-label={`مشاهده جزئیات دوره ${course.title}`}
      className="group flex items-stretch gap-3 rounded-3xl border border-foreground/[0.08] bg-card/85 p-3 shadow-lg shadow-black/[0.05] backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:border-teal-500/35 hover:shadow-xl hover:shadow-teal-500/10 active:scale-[0.99] dark:border-white/[0.08] dark:bg-[#08110e]/80 dark:hover:border-teal-400/35"
    >
      {/* تصویر / آیکون — سمت راست */}
      <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-2xl sm:w-32">
        {showImage ? (
          <Image
            src={course.imageUrl}
            alt={`جلد دوره ${course.title}`}
            fill
            sizes="112px"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div
            className={cn(
              "absolute inset-0 flex items-center justify-center bg-gradient-to-br",
              theme.tile
            )}
          >
            <RegistryIcon Comp={Icon} className="size-9 text-white/90" strokeWidth={1.6} />
          </div>
        )}
        {/* نشان نوع دوره — گوشه‌ی پایین تصویر */}
        <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/50 px-2 py-0.5 text-[0.58rem] font-black text-white backdrop-blur-md">
          <TypeIcon className="size-2.5" />
          {typeMeta.label}
        </span>
        {full ? (
          <span className="absolute inset-x-1.5 top-1.5 rounded-full bg-red-500/90 px-1.5 py-0.5 text-center text-[0.58rem] font-black text-white">
            ظرفیت تکمیل
          </span>
        ) : null}
      </div>

      {/* متن — سمت چپ */}
      <div className="flex min-w-0 flex-1 flex-col justify-center py-0.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 min-w-0 text-[0.95rem] font-black leading-6 text-foreground transition-colors group-hover:text-teal-700 dark:group-hover:text-teal-300">
            {course.title}
          </h3>
          <ChevronLeft className="mt-1 size-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:-translate-x-0.5 group-hover:text-teal-600 dark:group-hover:text-teal-300" />
        </div>

        {course.tag ? (
          <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-gradient-to-l from-violet-400 to-fuchsia-500 px-2 py-0.5 text-[0.58rem] font-black text-violet-950">
            <Sparkles className="size-2.5" />
            {course.tag}
          </span>
        ) : null}

        {/* ظرفیت و گروه سنی — فونت کوچک زیر عنوان */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.65rem] font-bold text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5",
              full
                ? "bg-red-500/10 text-red-700 dark:bg-red-400/10 dark:text-red-300"
                : "bg-foreground/[0.05] dark:bg-white/[0.06]"
            )}
          >
            {full ? <XCircle className="size-3 shrink-0" /> : <Armchair className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />}
            {full ? "ظرفیت تکمیل" : `ظرفیت: ${courseCapacityLabel(course.capacity, faDigits)}`}
          </span>
          {course.ageGroup ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.05] px-2 py-0.5 dark:bg-white/[0.06]">
              <Cake className="size-3 shrink-0 text-amber-600 dark:text-amber-300" />
              {course.ageGroup}
            </span>
          ) : null}
          {course.gender === "female" || course.gender === "male" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
              <Users className="size-3 shrink-0" />
              ویژه‌ی {courseGenderLabel(course.gender)}
            </span>
          ) : null}
          {course.startDate ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-black text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300">
              <CalendarClock className="size-3 shrink-0" />
              شروع: {course.startDate}
            </span>
          ) : null}
          {course.sessions > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.05] px-2 py-0.5 dark:bg-white/[0.06]">
              <Layers className="size-3 shrink-0 text-teal-600 dark:text-teal-300" />
              {faDigits(course.sessions)} جلسه
            </span>
          ) : null}
        </div>

        {/* پیش‌نیازها — فقط تعداد (جزئیات در صفحه‌ی دوره) */}
        {prereqs.length > 0 ? (
          <span className="mt-1.5 inline-flex w-fit items-center gap-1 text-[0.62rem] font-semibold text-muted-foreground/90">
            <ScrollText className="size-3 shrink-0 text-violet-600 dark:text-violet-300" />
            {faDigits(prereqs.length)} پیش‌نیاز
          </span>
        ) : null}

        {/* شهریه + راهنمای اقدام */}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-foreground/[0.06] pt-2 dark:border-white/[0.06]">
          <span className="text-[0.8rem] font-black tabular-nums text-foreground">
            {course.cashTuition === 0 ? (
              "رایگان"
            ) : (
              <>
                {faDigits(course.cashTuition.toLocaleString("en-US"))}
                <span className="ms-1 text-[0.6rem] font-medium text-muted-foreground">تومان</span>
              </>
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-[0.65rem] font-black text-teal-700 dark:text-teal-300">
            جزئیات و ثبت‌نام
            <ArrowLeft className="size-3 transition-transform group-hover:-translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
