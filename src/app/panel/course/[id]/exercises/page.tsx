import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import {
  ArrowLeft,
  BookOpen,
  Dumbbell,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Paperclip,
  Presentation,
  FileArchive,
  FileSpreadsheet,
  File,
  Link2,
} from "lucide-react";
import { db } from "@/lib/db";
import { parseExerciseFiles, type ExerciseFileKind } from "@/lib/exercises";
import { faDigits } from "@/lib/fa";
import { exerciseCourseAllowed } from "@/lib/exercise-access";
import { getPanelUserServer } from "@/lib/panel-user-server";
import { CourseSubPageShell } from "@/components/panel/course/course-subpage-shell";
import {
  ExerciseDoneToggle,
  ExerciseProgressSummary,
} from "@/components/panel/course/exercise-done-toggle";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";

/**
 * صفحه‌ی «تمرین‌ها»ی یک دوره در پنل کاربر — /panel/course/[id]/exercises
 *
 * فقط دسته‌های منتشرشده‌ای که به همین دوره اختصاص یافته‌اند، همراه
 * تمرین‌های «منتشر شده»ی هر دسته؛ هر تمرین به صفحه‌ی اختصاصی خود لینک است.
 * صفحه برای همه‌ی بینندگان باز است ولی فقط محتوای منتشرشده نشان می‌دهد.
 */
export const dynamic = "force-dynamic";

const getCourse = cache(async (id: string) =>
  db.course.findUnique({
    where: { id },
    select: { id: true, title: true, published: true },
  }).catch(() => null)
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const course = await getCourse(id);
  return {
    title: course ? `تمرین‌های ${course.title}` : "تمرین‌ها",
    robots: { index: false, follow: false },
  };
}

const KIND_ICONS: Record<ExerciseFileKind, typeof File> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  zip: FileArchive,
  word: FileText,
  powerpoint: Presentation,
  excel: FileSpreadsheet,
  link: Link2,
  other: File,
};

export default async function CourseExercisesRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const course = await getCourse(id);
  if (!course) notFound();
  const viewer = await getPanelUserServer();
  if (!viewer || !(await exerciseCourseAllowed(viewer.id, id))) notFound();

  const categories = await db.exerciseCategory.findMany({
    where: {
      published: true,
      courseLinks: { some: { courseId: id } },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      items: {
        where: { status: "published" },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      },
    },
  });

  // — بیننده: کاربر واردشده سوییچ «انجام شد/انجام نشده» می‌بیند؛
  //   پیش‌فرض هر تمرین «انجام نشده» است (نبودِ رکورد = انجام نشده) —

  const visibleExerciseIds = categories.flatMap((c) => c.items.map((i) => i.id));
  const doneSet = new Set(
    viewer && visibleExerciseIds.length > 0
      ? (
          await db.exerciseProgress.findMany({
            where: { userId: viewer.id, exerciseId: { in: visibleExerciseIds }, done: true },
            select: { exerciseId: true },
          })
        ).map((r) => r.exerciseId)
      : []
  );

  return (
    <>
      <CourseSubPageShell
        courseId={course.id}
        courseTitle={course.title}
        title="تمرین‌های دوره"
        description={`تمرین‌های اختصاص‌یافته به دوره‌ی «${course.title}» — روی هر تمرین بزنید تا عنوان، توضیحات و فایل‌هایش را ببینید و دانلود کنید.`}
        icon={Dumbbell}
        accent="teal"
      >
        {categories.length === 0 ? (
          <div className="glass rounded-3xl border border-border/60 p-8 text-center sm:p-12">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
              <Dumbbell className="size-7" strokeWidth={1.9} />
            </span>
            <h2 className="mt-4 text-base font-black text-foreground">
              هنوز تمرینی برای این دوره منتشر نشده است
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted-foreground">
              به‌محض انتشار تمرین‌های این دوره، دسته‌بندی‌ها و فایل‌های آن‌ها همین‌جا
              نمایش داده می‌شوند.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {categories.map((cat, index) => {
              const totalFiles = cat.items.reduce(
                (sum, item) => sum + parseExerciseFiles(item.filesJson).length,
                0
              );
              return (
                <section
                  key={cat.id}
                  aria-labelledby={`ex-cat-${cat.id}`}
                  className="glass overflow-hidden rounded-3xl border border-border/60 shadow-lg shadow-black/[0.04] dark:border-white/[0.08] dark:shadow-black/20"
                >
                  {/* — سربرگ دسته — بندانگشتی دسته در سمت راست (در نبود تصویر، آیکون) — */}
                  <header className="flex flex-wrap items-center gap-3 border-b border-foreground/[0.05] bg-gradient-to-l from-teal-500/[0.05] to-transparent p-4 dark:border-white/[0.05] sm:px-5">
                    {cat.imageUrl ? (
                                            <img
                        src={cat.imageUrl}
                        alt=""
                        aria-hidden
                        className="size-12 shrink-0 rounded-xl border border-border object-cover sm:size-14"
                      />
                    ) : (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-500/20 dark:from-teal-400 dark:to-emerald-500">
                        <BookOpen className="size-5" strokeWidth={2.1} />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <h2
                        id={`ex-cat-${cat.id}`}
                        className="flex items-center gap-2 text-sm font-black text-foreground sm:text-base"
                      >
                        <span className="text-teal-600 dark:text-teal-300">
                          {faDigits(index + 1)}.
                        </span>
                        <MathText as="span" value={cat.title} />
                      </h2>
                      {cat.description ? (
                        <RichContent value={cat.description} className="mt-0.5 text-xs leading-6 text-muted-foreground" />
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 text-[0.65rem] font-bold text-muted-foreground">
                      <span className="rounded-full border border-border bg-background/70 px-2.5 py-1 dark:bg-black/20">
                        {faDigits(cat.items.length)} تمرین
                      </span>
                      <span className="rounded-full border border-border bg-background/70 px-2.5 py-1 dark:bg-black/20">
                        {faDigits(totalFiles)} فایل
                      </span>
                      {viewer ? (
                        <ExerciseProgressSummary
                          exerciseIds={cat.items.map((i) => i.id)}
                          initialDoneIds={cat.items
                            .filter((i) => doneSet.has(i.id))
                            .map((i) => i.id)}
                        />
                      ) : null}
                    </div>
                  </header>

                  {/* — فهرست تمرین‌های دسته — */}
                  {cat.items.length === 0 ? (
                    <p className="p-5 text-center text-xs text-muted-foreground">
                      تمرینی در این دسته منتشر نشده است.
                    </p>
                  ) : (
                    <ul className="divide-y divide-foreground/[0.04] dark:divide-white/[0.05]">
                      {cat.items.map((item) => {
                        const files = parseExerciseFiles(item.filesJson);
                        const kindIcons = [
                          ...new Set(files.map((f) => f.kind)),
                        ].slice(0, 4);
                        return (
                          <li
                            key={item.id}
                            className="group flex items-center gap-2 px-4 py-3.5 transition-colors hover:bg-teal-500/[0.04] dark:hover:bg-teal-400/[0.04] sm:px-5"
                          >
                            <Link
                              href={`/panel/course/${course.id}/exercises/${item.id}`}
                              className="flex min-w-0 flex-1 items-center gap-3"
                            >
                              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.04] text-teal-700 transition-colors group-hover:bg-teal-500 group-hover:text-white dark:bg-white/[0.05] dark:text-teal-300">
                                <Dumbbell className="size-5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-black text-foreground">
                                  <MathText as="span" value={item.title} />
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                                  {files.length > 0 ? (
                                    <span className="flex items-center gap-1">
                                      <Paperclip className="size-3" />
                                      {faDigits(files.length)} پیوست
                                    </span>
                                  ) : (
                                    <span>بدون فایل پیوست</span>
                                  )}
                                  {kindIcons.length > 0 ? (
                                    <span className="flex items-center gap-1.5">
                                      {kindIcons.map((k) => {
                                        const KIcon = KIND_ICONS[k] ?? File;
                                        return (
                                          <KIcon
                                            key={k}
                                            className="size-3 opacity-70"
                                            aria-hidden
                                          />
                                        );
                                      })}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-all group-hover:border-teal-500/40 group-hover:text-teal-600 dark:group-hover:text-teal-300">
                                <ArrowLeft className="size-4" />
                              </span>
                            </Link>
                            {/* — سوییچ «انجام شد/انجام نشده» — فقط کاربر واردشده — */}
                            {viewer ? (
                              <ExerciseDoneToggle
                                courseId={course.id}
                                exerciseId={item.id}
                                initialDone={doneSet.has(item.id)}
                              />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </CourseSubPageShell>
      <ChatWidgetLoader />
    </>
  );
}
