"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Layers,
  Lock,
  Mail,
  Phone,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { SiteSettings } from "@prisma/client";
import {
  COURSE_FILTERS,
  CourseCard,
  CourseListCard,
  type CourseFilter,
} from "@/components/site/course-card";
import { MinimalHeader } from "@/components/site/minimal-header";
import type { PublicCourse } from "@/components/site/enroll-form";
import { Reveal } from "@/components/reveal";
import { EditableText, renderGradientText } from "@/components/site/editable-texts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { faDigits } from "@/lib/fa";
import type { PublicAvailabilityMap } from "@/lib/availability";
import { cn } from "@/lib/utils";

/**
 * RegisterPage — صفحه‌ی «ثبت‌نام در دوره‌ها» (/register)
 *
 * دیگر فرم مرحله‌به‌مرحله نیست؛ فهرست دوره‌ها به‌صورت کارت نمایش داده می‌شود:
 *  • دسکتاپ و تبلت: دقیقاً همان کارت‌های دوره‌ی صفحه‌ی اول (شبکه‌ی ۲ تا ۳ ستونه)
 *  • موبایل: لیست تک‌ستونی از کارت‌های افقی (تصویر/آیکون راست، عنوان درشت و
 *    ظرفیت/گروه سنی کوچک در سمت چپ)
 * کلیک روی هر کارت → صفحه‌ی تکی همان دوره؛ دکمه‌ی «ثبت‌نام» کارت شبکه‌ای و
 * دکمه‌ی ثبت‌نام صفحه‌ی تکی دوره → صفحه‌ی «ثبت‌نام و پرداخت» (/enroll).
 *
 * آدرس قدیمی /register?course=عنوان (نشانک‌ها) به /enroll?course=عنوان هدایت می‌شود.
 * اگر مدیر صفحه را قفل کرده باشد، به‌جای کارت‌ها پیام قفل نمایش داده می‌شود.
 */
export function RegisterPage({
  courses,
  settings,
}: {
  courses: PublicCourse[];
  settings: SiteSettings;
}) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<CourseFilter>("all");
  const [query, setQuery] = React.useState("");
  const [availability, setAvailability] =
    React.useState<PublicAvailabilityMap | null>(null);

  // قفل مدیر — پیام قفل یا پیش‌فرض
  const locked = settings.registerLocked === true;
  const lockMessage =
    settings.registerLockMessage?.trim() ||
    "فعلا دوره جدیدی برای ثبت نام وجود ندارد";

  // آدرس قدیمی ?course=عنوان → صفحه‌ی «ثبت‌نام و پرداخت» همان دوره
  React.useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("course");
    if (param) {
      router.replace(`/enroll?course=${encodeURIComponent(param)}`);
    }
  }, [router]);

  // وضعیت ظرفیت دوره‌ها — برای قفل‌کردن دوره‌های تکمیل‌شده روی کارت‌ها
  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/enroll/availability")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data)
          setAvailability(data as PublicAvailabilityMap);
      })
      .catch(() => {
        // اطلاعات نمایشی است؛ اعمال نهایی با سرور انجام می‌شود
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = React.useMemo(
    () => ({
      all: courses.length,
      online: courses.filter((c) => c.type === "online").length,
      inperson: courses.filter((c) => c.type === "inperson").length,
      hybrid: courses.filter((c) => c.type === "hybrid").length,
    }),
    [courses]
  );

  // جستجوی دوره‌ها (موبایل) — روی عنوان/توضیحات + فیلتر دسته‌بندی
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = (filter === "all" ? courses : courses.filter((c) => c.type === filter)).filter(
    (c) =>
      !normalizedQuery ||
      c.title.toLowerCase().includes(normalizedQuery) ||
      c.description.toLowerCase().includes(normalizedQuery)
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background">
      {/* پس‌زمینه‌ی تزئینی نرم */}
      <div className="pointer-events-none absolute inset-0 -z-[1]">
        <div className="absolute -top-32 right-1/4 size-[26rem] rounded-full bg-teal-500/[0.08] blur-[130px] dark:bg-teal-400/[0.06]" />
        <div className="absolute -bottom-40 left-1/4 size-[26rem] rounded-full bg-violet-500/[0.07] blur-[130px] dark:bg-violet-400/[0.05]" />
      </div>

      <MinimalHeader settings={settings} sticky />

      <main className="flex-1 px-4 pb-36 pt-10 md:pb-24 md:pt-12">
        <div className="mx-auto w-full max-w-6xl">
          {locked ? (
            /* ————————————————— حالت قفل ————————————————— */
            <div className="flex min-h-[50vh] items-center justify-center">
              <div
                role="status"
                className="gradient-border w-full max-w-xl rounded-[1.75rem] bg-card/85 p-8 text-center shadow-2xl shadow-black/10 backdrop-blur-xl md:p-10 dark:bg-[#08110e]/80 dark:shadow-black/30"
              >
                <span className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/30">
                  <Lock className="size-8" strokeWidth={2.2} />
                </span>
                <p className="mt-6 text-2xl font-black leading-[1.5] tracking-tight text-foreground md:text-[1.7rem]">
                  {lockMessage}
                </p>
                <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-muted-foreground">
                  برای اطلاع از شروع ثبت‌نام دوره‌های جدید، می‌توانید از طریق
                  شماره تماس یا ایمیل با ما در ارتباط باشید.
                </p>
                <Button
                  asChild
                  className="mt-7 h-12 rounded-2xl border-0 bg-gradient-to-l from-teal-400 to-emerald-600 px-6 text-sm font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:shadow-xl hover:shadow-teal-500/35 hover:brightness-110"
                >
                  <a href="/">
                    <ArrowRight className="size-4" />
                    بازگشت به صفحه اصلی
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* تیتر صفحه */}
              <div className="mb-8 text-center md:mb-10">
                <span className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                  <Layers className="size-3.5" />
                  <EditableText k="registerPage.badge">
                    ثبت‌نام در دوره‌ها
                  </EditableText>
                </span>
                <h1 className="mt-4 text-3xl font-black leading-[1.3] tracking-tight text-foreground md:text-4xl">
                  <EditableText k="registerPage.title" renderText={renderGradientText}>
                    <>
                      دوره‌ی مورد نظر خود را <span className="text-gradient">انتخاب کنید</span>
                    </>
                  </EditableText>
                </h1>
                <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base md:leading-8">
                  <EditableText k="registerPage.description">
                    روی هر دوره کلیک کنید تا توضیحات کامل، پیش‌نیازها، اطلاعات و
                    دکمه‌ی ثبت‌نام همان دوره را ببینید؛ ثبت‌نام نهایی پس از تأیید
                    شماره موبایل و پرداخت شهریه انجام می‌شود.
                  </EditableText>
                </p>
              </div>

              {/* ————— موبایل: باکس چسبان «دسته‌بندی کشویی + جستجو» —————
                  زیر هدر چسبان می‌ماند و هنگام اسکرول ثابت است */}
              {courses.length > 0 ? (
                <div
                  className="sticky z-30 -mx-1 mb-5 md:hidden"
                  style={{
                    top: "calc(var(--promo-h, 0px) + 5.25rem)",
                    scrollMarginTop: "6rem",
                  }}
                >
                  <div className="glass flex items-center gap-2 rounded-2xl border border-foreground/[0.06] bg-background/85 p-2 shadow-lg shadow-black/[0.06] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#08110e]/85">
                    <Select
                      value={filter}
                      onValueChange={(v) => {
                        if (v === "all" || v === "online" || v === "inperson" || v === "hybrid") {
                          setFilter(v as CourseFilter);
                        }
                      }}
                    >
                      <SelectTrigger
                        className="h-11 w-[8.5rem] shrink-0 rounded-xl border-foreground/[0.1] bg-foreground/[0.03] text-xs font-black"
                        aria-label="دسته‌بندی دوره‌ها"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COURSE_FILTERS.map(({ key, label }) => (
                          <SelectItem key={key} value={key}>
                            {label} ({faDigits(counts[key])})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <span className="h-6 w-px shrink-0 bg-foreground/10 dark:bg-white/10" />
                    <div className="relative min-w-0 flex-1" dir="rtl">
                      <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="جستجوی دوره…"
                        aria-label="جستجوی دوره‌ها"
                        className="h-11 rounded-xl border-transparent bg-transparent pr-9 text-xs placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-teal-500/40"
                      />
                      {query ? (
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          aria-label="پاک کردن جستجو"
                          className="absolute left-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* فیلتر نوع دوره — دسکتاپ و تبلت */}
              {courses.length > 0 ? (
                <Reveal className="mb-8 hidden flex-wrap items-center justify-center gap-2 md:flex">
                  {COURSE_FILTERS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      aria-pressed={filter === key}
                      className={cn(
                        "rounded-full px-5 py-2.5 text-xs font-bold transition-all duration-300",
                        filter === key
                          ? "bg-gradient-to-l from-teal-400 to-emerald-500 text-teal-950 shadow-lg shadow-teal-500/25"
                          : "glass text-muted-foreground hover:text-teal-600 dark:hover:text-teal-300"
                      )}
                    >
                      {label} ({faDigits(counts[key])})
                    </button>
                  ))}
                </Reveal>
              ) : null}

              {filtered.length === 0 ? (
                <div className="glass mx-auto flex max-w-xl flex-col items-center gap-4 rounded-3xl px-6 py-16 text-center">
                  <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/25">
                    <Sparkles className="size-8 text-teal-950" />
                  </span>
                  <p className="text-sm font-black text-foreground">
                    {normalizedQuery
                      ? "دوره‌ای مطابق جستجو پیدا نشد."
                      : "در این دسته فعلا دوره‌ای وجود ندارد."}
                  </p>
                  <p className="text-xs leading-6 text-muted-foreground">
                    {normalizedQuery
                      ? "عبارت دیگری جستجو کنید یا دسته‌بندی را تغییر دهید."
                      : "فیلتر را تغییر دهید یا بعداً دوباره بررسی کنید."}
                  </p>
                </div>
              ) : (
                <>
                  {/* دسکتاپ و تبلت — همان کارت‌های صفحه‌ی اول */}
                  <div className="hidden grid-cols-2 gap-5 md:grid xl:grid-cols-3">
                    {filtered.map((course, i) => (
                      <Reveal key={course.id} delay={(i % 3) * 0.08} className="h-full">
                        <CourseCard course={course} availability={availability ?? undefined} />
                      </Reveal>
                    ))}
                  </div>

                  {/* موبایل — لیست تک‌ستونی از کارت‌های افقی */}
                  <div className="space-y-3 md:hidden">
                    {filtered.map((course, i) => (
                      <Reveal key={course.id} delay={(i % 4) * 0.06}>
                        <CourseListCard course={course} availability={availability ?? undefined} />
                      </Reveal>
                    ))}
                  </div>
                </>
              )}

              {/* اطلاعات تماس */}
              <div className="mt-10 flex flex-col items-center justify-center gap-2 border-t border-foreground/[0.07] pt-6 text-xs text-muted-foreground sm:flex-row sm:gap-6 dark:border-white/[0.07]">
                {settings.contactPhone ? (
                  <a
                    href={`tel:${settings.contactPhone}`}
                    className="flex items-center gap-1.5 transition-colors hover:text-teal-600 dark:hover:text-teal-300"
                  >
                    <Phone className="size-3.5" />
                    {faDigits(settings.contactPhone)}
                  </a>
                ) : null}
                {settings.contactPhone && settings.contactEmail ? (
                  <span className="hidden h-3 w-px bg-foreground/10 sm:block dark:bg-white/10" />
                ) : null}
                {settings.contactEmail ? (
                  <a
                    href={`mailto:${settings.contactEmail}`}
                    className="flex items-center gap-1.5 transition-colors hover:text-teal-600 dark:hover:text-teal-300"
                  >
                    <Mail className="size-3.5" />
                    {settings.contactEmail}
                  </a>
                ) : null}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
