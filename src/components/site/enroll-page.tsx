"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CreditCard,
  ShieldCheck,
} from "lucide-react";
import type { SiteSettings } from "@prisma/client";
import type { PublicCourse } from "@/components/site/enroll-form";
import { EnrollForm } from "@/components/site/enroll-form";
import { EditableText } from "@/components/site/editable-texts";
import { MinimalHeader } from "@/components/site/minimal-header";
import { CourseCover } from "@/components/site/course-cover";
import { Badge } from "@/components/ui/badge";
import {
  courseCapacityLabel,
  courseGenderLabel,
  courseTypeLabel,
  isSingleGenderCourse,
} from "@/lib/course-public";
import { ENROLL_TITLE_COURSE_TOKEN } from "@/lib/site-texts";
import { faDigits } from "@/lib/fa";

/**
 * EnrollPage — صفحه‌ی «ثبت‌نام و پرداخت» (/enroll?course=عنوان)
 *
 * مقصد دکمه‌ی «ثبت‌نام» صفحه‌ی تکی دوره:
 *  • کاربر واردنشده → تایید شماره موبایل (و ثبت‌نام برای شماره‌های جدید) و سپس
 *    تایید ثبت‌نام (گروه زمانی، چه کسی ثبت‌نام می‌شود، لپ‌تاپ)، تایید قوانین و
 *    در پایان پرداخت همان دوره (روش پرداخت، کد تخفیف، مبلغ و ثبت نهایی)
 *  • کاربر واردشده → مستقیم مرحله‌ی تایید ثبت‌نام
 * کنار فرم، خلاصه‌ی دوره‌ی انتخاب‌شده (تصویر، عنوان، اطلاعات و شهریه) نمایش
 * داده می‌شود تا کاربر همیشه بداند برای کدام دوره پرداخت می‌کند.
 *
 * تیتر و توضیح زیر تیتر با «ویرایشگر ظاهری مدادی» قابل ویرایش‌اند
 * (جایگاه‌های enrollPage.title / enrollPage.description) — در تیتر، توکن
 * {course} با نام دوره‌ی انتخاب‌شده (با افکت گرادیان) جایگزین می‌شود؛
 * همین دو متن از ماژول «صفحه ثبت نام در دوره‌ها» پنل مدیر هم قابل
 * ویرایش‌اند و هر دو مسیر در همان رکوردهای SiteText ذخیره می‌شوند.
 */

/**
 * رندر تیتر سفارشی صفحه‌ی پرداخت — توکن {course} با نام دوره‌ی انتخاب‌شده
 * جایگزین می‌شود؛ فقط نام دوره افکت گرادیان می‌گیرد و بقیه‌ی متن عادی
 * رندر می‌شود. بدون توکن، متن همان‌طور که هست نمایش داده می‌شود.
 */
function renderEnrollTitleCustom(
  text: string,
  courseTitle: string
): React.ReactNode {
  const parts = text.split(ENROLL_TITLE_COURSE_TOKEN);
  if (parts.length === 1) return text;
  const nodes: React.ReactNode[] = [];
  parts.forEach((part, index) => {
    if (index > 0) {
      nodes.push(
        <span key={`course-${index}`} className="text-gradient">
          {courseTitle}
        </span>
      );
    }
    if (part) {
      nodes.push(<React.Fragment key={`part-${index}`}>{part}</React.Fragment>);
    }
  });
  return nodes;
}
export function EnrollPage({
  courses,
  course,
  settings,
}: {
  courses: PublicCourse[];
  course: PublicCourse;
  settings: SiteSettings;
}) {
  const singleGender = isSingleGenderCourse(course.gender);
  const instCount = course.installmentCount ?? 0;
  const info: { label: string; value: string }[] = [
    { label: "نوع دوره", value: courseTypeLabel(course.type) },
    { label: "سطح", value: course.level || "مقدماتی" },
    ...(course.instructor ? [{ label: "مدرس", value: course.instructor }] : []),
    { label: "ظرفیت", value: courseCapacityLabel(course.capacity, faDigits) },
    ...(course.ageGroup ? [{ label: "گروه سنی", value: course.ageGroup }] : []),
    {
      label: "جنسیت",
      value: singleGender
        ? `ویژه‌ی ${courseGenderLabel(course.gender)}`
        : "مختلط",
    },
    ...(course.startDate
      ? [{ label: "تاریخ شروع", value: course.startDate }]
      : []),
    ...(course.type !== "online" && course.schedule
      ? [{ label: "زمان‌بندی", value: course.schedule }]
      : []),
    ...(course.hours > 0
      ? [{ label: "مدت", value: `${faDigits(course.hours)} ساعت` }]
      : []),
    ...(course.sessions > 0
      ? [{ label: "جلسات", value: `${faDigits(course.sessions)} جلسه` }]
      : []),
  ];

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background">
      {/* پس‌زمینه‌ی تزئینی نرم */}
      <div className="pointer-events-none absolute inset-0 -z-[1]">
        <div className="absolute -top-32 right-1/4 size-[26rem] rounded-full bg-teal-500/[0.08] blur-[130px] dark:bg-teal-400/[0.06]" />
        <div className="absolute -bottom-40 left-1/4 size-[26rem] rounded-full bg-violet-500/[0.07] blur-[130px] dark:bg-violet-400/[0.05]" />
      </div>

      <MinimalHeader settings={settings} />

      <main className="flex-1 px-4 pb-36 pt-8 md:pb-24 md:pt-10">
        <div className="mx-auto w-full max-w-6xl">
          {/* تیتر */}
          <div className="mb-6 md:mb-8">
            <Link
              href={`/course/${course.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-teal-600 dark:hover:text-teal-300"
            >
              <ArrowRight className="size-3.5" />
              بازگشت به صفحه‌ی دوره
            </Link>
            <h1 className="mt-2 text-2xl font-black leading-[1.35] tracking-tight text-foreground md:text-3xl">
              {/* تیتر — ویرایشگر مدادی + توکن {course} = نام دوره */}
              <EditableText
                k="enrollPage.title"
                renderText={(t) => renderEnrollTitleCustom(t, course.title)}
              >
                ثبت‌نام و پرداخت
                <span className="text-gradient"> دوره‌ی {course.title}</span>
              </EditableText>
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">
              {/* توضیح زیر تیتر — ویرایشگر مدادی */}
              <EditableText k="enrollPage.description">
                برای رزرو جای خود، شماره موبایل خود را تایید کنید، مشخصات
                نام‌نویسی (خودم / شخص دیگر و لپ‌تاپ) و قوانین را تایید کنید و
                سپس شهریه‌ی دوره را پرداخت کنید. اگر از قبل وارد شده‌اید،
                مستقیم به مرحله‌ی تایید ثبت‌نام می‌روید.
              </EditableText>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
            {/* فرم ثبت‌نام / پرداخت — ستون اصلی (راست) */}
            <div className="min-w-0 lg:col-span-7 xl:col-span-8">
              <EnrollForm courses={courses} preselectFromUrl mode="direct" />
            </div>

            {/* خلاصه‌ی دوره‌ی انتخاب‌شده — چسبان (چپ) */}
            <aside className="order-first lg:order-none lg:col-span-5 xl:col-span-4">
              {/* موبایل: خلاصه‌ی فشرده بالای فرم (تصویر کوچک + عنوان + شهریه) */}
              <Link
                href={`/course/${course.id}`}
                className="flex items-center gap-3 rounded-2xl border border-foreground/[0.08] bg-card/85 p-3 shadow-lg shadow-black/[0.05] backdrop-blur-xl transition-colors hover:border-teal-500/35 lg:hidden dark:border-white/[0.08] dark:bg-[#08110e]/80 dark:hover:border-teal-400/35"
              >
                <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-foreground/[0.03]">
                  <CourseCover
                    icon={course.icon}
                    imageUrl={course.imageUrl}
                    theme={course.theme}
                    alt={`تصویر دوره ${course.title}`}
                    sizes="64px"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black leading-6 text-foreground">
                    {course.title}
                  </span>
                  <span className="mt-0.5 block text-[0.7rem] font-semibold text-muted-foreground">
                    {courseTypeLabel(course.type)} · {course.level || "مقدماتی"}
                    {course.cashTuition > 0
                      ? ` · شهریه ${faDigits(course.cashTuition.toLocaleString("en-US"))} تومان`
                      : " · رایگان"}
                  </span>
                </span>
                <ArrowLeft className="size-4 shrink-0 text-muted-foreground" />
              </Link>

              <div className="hidden lg:block sticky top-24 overflow-hidden rounded-[1.75rem] border border-foreground/[0.08] bg-card/85 shadow-xl shadow-black/[0.05] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#08110e]/80 dark:shadow-black/20">
                {/* تصویر دوره */}
                <Link
                  href={`/course/${course.id}`}
                  className="relative block aspect-[16/9] w-full overflow-hidden bg-foreground/[0.03]"
                  aria-label={`مشاهده‌ی جزئیات دوره ${course.title}`}
                >
                  <CourseCover
                    icon={course.icon}
                    imageUrl={course.imageUrl}
                    theme={course.theme}
                    alt={`تصویر دوره ${course.title}`}
                    sizes="(max-width: 1024px) 100vw, 33vw"
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(to top, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 45%)",
                    }}
                  />
                  <span className="absolute bottom-3 right-3 rounded-full border border-white/25 bg-black/45 px-3 py-1 text-[0.68rem] font-black text-white backdrop-blur-md">
                    {courseTypeLabel(course.type)}
                  </span>
                </Link>

                <div className="p-5 md:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className="rounded-full border-teal-600/25 bg-teal-500/10 px-2.5 py-1 text-[0.65rem] font-bold text-teal-700 hover:bg-teal-500/10 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300 dark:hover:bg-teal-400/10"
                    >
                      {course.level || "مقدماتی"}
                    </Badge>
                    {singleGender ? (
                      <Badge className="rounded-full border border-violet-500/25 bg-violet-500/15 px-2.5 py-1 text-[0.65rem] font-black text-violet-700 hover:bg-violet-500/15 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300 dark:hover:bg-violet-400/15">
                        ویژه‌ی {courseGenderLabel(course.gender)}
                      </Badge>
                    ) : null}
                    {course.tag ? (
                      <Badge className="rounded-full bg-gradient-to-l from-violet-400 to-fuchsia-500 px-2.5 py-1 text-[0.65rem] font-black text-violet-950 hover:bg-violet-500/15">
                        {course.tag}
                      </Badge>
                    ) : null}
                  </div>
                  <h2 className="mt-3 text-lg font-black leading-8 text-foreground">
                    <Link
                      href={`/course/${course.id}`}
                      className="transition-colors hover:text-teal-700 dark:hover:text-teal-300"
                    >
                      {course.title}
                    </Link>
                  </h2>

                  {/* اطلاعات دوره */}
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
                    {info.map((it) => (
                      <div key={it.label} className="min-w-0">
                        <dt className="text-[0.65rem] font-medium text-muted-foreground">
                          {it.label}
                        </dt>
                        <dd className="mt-0.5 break-words text-xs font-bold leading-5 text-foreground">
                          {it.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {/* شهریه */}
                  <div className="mt-4 space-y-2 rounded-2xl border border-teal-500/20 bg-gradient-to-l from-teal-500/[0.08] to-emerald-500/[0.06] p-4 dark:border-teal-400/20 dark:from-teal-400/[0.07] dark:to-emerald-400/[0.05]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <CreditCard className="size-3.5 text-teal-600 dark:text-teal-300" />
                        شهریه‌ی نقدی
                      </span>
                      {course.cashTuition === 0 ? (
                        <Badge className="rounded-full border border-emerald-600/25 bg-emerald-500/10 text-[0.7rem] font-black text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300 dark:hover:bg-emerald-400/10">
                          رایگان
                        </Badge>
                      ) : (
                        <span className="text-base font-black tabular-nums text-foreground">
                          {faDigits(course.cashTuition.toLocaleString("en-US"))}
                          <span className="ms-1 text-[0.65rem] font-medium text-muted-foreground">
                            تومان
                          </span>
                        </span>
                      )}
                    </div>
                    {course.installmentTuition > 0 ? (
                      <p className="text-[0.7rem] font-semibold leading-5 text-muted-foreground">
                        یا پرداخت اقساطی
                        {instCount > 0 ? ` در ${faDigits(instCount)} قسط` : ""} — مجموع{" "}
                        <span className="font-black text-foreground">
                          {faDigits(course.installmentTuition.toLocaleString("en-US"))}
                        </span>{" "}
                        تومان
                      </p>
                    ) : null}
                  </div>

                  <Link
                    href={`/course/${course.id}`}
                    className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-foreground/[0.12] bg-foreground/[0.03] px-4 py-2.5 text-xs font-bold text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:text-teal-200"
                  >
                    <BookOpen className="size-3.5" />
                    مشاهده‌ی توضیحات و پیش‌نیازهای دوره
                  </Link>

                  <p className="mt-4 flex items-start gap-2 text-[0.65rem] font-medium leading-5 text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
                    پرداخت از طریق درگاه امن؛ جای شما پس از پرداخت موفق در دوره رزرو می‌شود.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
