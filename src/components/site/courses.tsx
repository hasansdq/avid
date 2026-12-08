"use client";

import * as React from "react";
import { Layers, Sparkles } from "lucide-react";
import type { Course } from "@prisma/client";
import type { CourseType } from "@/lib/course-theme";
import { faDigits } from "@/lib/fa";
import type { PublicAvailabilityMap } from "@/lib/availability";
import { COURSE_FILTERS, CourseCard, type CourseFilter } from "@/components/site/course-card";
import { SectionHeading, Reveal } from "@/components/reveal";
import { EditableText, renderGradientText } from "@/components/site/editable-texts";
import { cn } from "@/lib/utils";

export function Courses({ courses }: { courses: Course[] }) {
  const [filter, setFilter] = React.useState<CourseFilter>("all");

  // وضعیت ظرفیت دوره‌ها — برای قفل‌کردن دوره‌های تکمیل‌شده روی کارت‌ها
  const [availability, setAvailability] =
    React.useState<PublicAvailabilityMap | null>(null);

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

  const filtered =
    filter === "all" ? courses : courses.filter((c) => c.type === filter);

  return (
    <section id="courses" className="relative scroll-mt-28 pt-6 pb-12 md:py-16">
      {/* section glow */}
      <div className="pointer-events-none absolute inset-x-0 top-1/4 -z-[1] mx-auto h-72 max-w-3xl rounded-full bg-teal-500/[0.06] blur-[120px]" />

      <div className="mx-auto max-w-7xl px-4">
        <SectionHeading
          icon={Layers}
          badge="دوره‌های آموزشی"
          title={
            <EditableText k="courses.title" renderText={renderGradientText}>
              <>
                مهارت خود را با دوره‌های{" "}
                <span className="text-gradient">حرفه‌ای</span> ارتقا دهید
              </>
            </EditableText>
          }
          description={
            <EditableText k="courses.description">
              از هوش مصنوعی تا کامپیوتر کودکان؛ هر دوره با پروژه‌های واقعی و
              پشتیبانی مربی طراحی شده است.
            </EditableText>
          }
        />

        {/* filter pills */}
        {courses.length > 0 ? (
          <Reveal className="mb-10 flex flex-wrap items-center justify-center gap-2">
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
          <Reveal>
            <div className="glass mx-auto flex max-w-xl flex-col items-center gap-4 rounded-3xl px-6 py-16 text-center">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/25">
                <Sparkles className="size-8 text-teal-950" />
              </span>
              <p className="text-sm font-black text-foreground">
                به‌زودی دوره‌های جدید اضافه می‌شود.
              </p>
              <p className="text-xs leading-6 text-muted-foreground">
                برای اطلاع از شروع ثبت‌نام دوره‌های بعدی، همین حالا پیش‌ثبت‌نام کنید.
              </p>
            </div>
          </Reveal>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((course, i) => (
              <Reveal key={course.id} delay={(i % 4) * 0.08} className="h-full">
                <CourseCard
                  course={course}
                  availability={availability ?? undefined}
                />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
