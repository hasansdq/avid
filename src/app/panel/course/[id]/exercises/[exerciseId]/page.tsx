import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import {
  ArrowRight,
  BookOpen,
  Download,
  Dumbbell,
  ExternalLink,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Link2,
  Paperclip,
  Presentation,
} from "lucide-react";
import { db } from "@/lib/db";
import {
  parseExerciseFiles,
  exerciseFileSizeLabel,
  EXERCISE_FILE_KIND_LABELS,
  type ExerciseFileKind,
  type ExerciseFileMeta,
} from "@/lib/exercises";
import { exerciseCourseAllowed } from "@/lib/exercise-access";
import { getPanelUserServer } from "@/lib/panel-user-server";
import { ExerciseDoneToggle } from "@/components/panel/course/exercise-done-toggle";
import { CourseSubPageShell } from "@/components/panel/course/course-subpage-shell";
import { ExerciseAudioPlayer } from "@/components/panel/course/exercise-audio-player";
import { VideoSourcePlayer } from "@/components/site/video-source-player";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";
import { RichContent } from "@/components/rich/rich-content";

/**
 * صفحه‌ی اختصاصی هر تمرین — /panel/course/[id]/exercises/[exerciseId]
 *
 * کاربر عنوان، توضیحات و فایل‌های تمرین را می‌بیند و دانلود می‌کند؛
 * تصویر/ویدئو/صدا درون سایت نمایش/پخش می‌شوند (ویدئو با پلیر اختصاصی
 * سایت — VideoSourcePlayer). فقط تمرینِ «منتشر شده» از دسته‌ی منتشرشده‌ی
 * همین دوره در دسترس است.
 */
export const dynamic = "force-dynamic";

const getCourse = cache(async (id: string) =>
  db.course
    .findUnique({ where: { id }, select: { id: true, title: true } })
    .catch(() => null)
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; exerciseId: string }>;
}): Promise<Metadata> {
  const { id, exerciseId } = await params;
  const [course, exercise] = await Promise.all([
    getCourse(id),
    db.exercise.findUnique({ where: { id: exerciseId }, select: { title: true, status: true } }).catch(() => null),
  ]);
  return {
    title: exercise?.status === "published" ? `${exercise.title} | ${course?.title ?? "تمرین"}` : "تمرین",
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

/** دکمه/کارت دانلود یک پیوست */
function DownloadCard({ file }: { file: ExerciseFileMeta }) {
  const Icon = KIND_ICONS[file.kind] ?? File;
  const isExternal = /^https?:\/\//i.test(file.url);
  return (
    <a
      href={file.url}
      target="_blank"
      rel="noopener noreferrer"
      download={isExternal ? undefined : true}
      className="group flex items-center gap-3 rounded-2xl border border-border bg-background/70 p-3 transition-all hover:-translate-y-0.5 hover:border-teal-500/35 hover:shadow-lg hover:shadow-teal-500/[0.06] dark:border-white/[0.08] dark:bg-black/20 sm:p-4"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500/[0.12] to-emerald-500/[0.06] text-teal-700 transition-colors group-hover:from-teal-500 group-hover:to-emerald-600 group-hover:text-white dark:from-teal-400/[0.12] dark:to-emerald-400/[0.06] dark:text-teal-300">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-black text-foreground">{file.name}</span>
        <span className="mt-0.5 block text-[0.65rem] font-bold text-muted-foreground">
          {EXERCISE_FILE_KIND_LABELS[file.kind] ?? "فایل"}
          {file.size > 0 ? ` · ${exerciseFileSizeLabel(file.size)}` : ""}
        </span>
      </span>
      {isExternal && file.kind === "link" ? (
        <ExternalLink className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-teal-600 dark:group-hover:text-teal-300" />
      ) : (
        <Download className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-teal-600 dark:group-hover:text-teal-300" />
      )}
    </a>
  );
}

/** پیوست تصویری — نمایش درون سایت + دانلود */
function ImageAttachment({ file, index }: { file: ExerciseFileMeta; index: number }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-border bg-background/60 dark:border-white/[0.08]">
      <a href={file.url} target="_blank" rel="noopener noreferrer" title="بزرگ‌نمایی تصویر">
        <Image
          unoptimized
          src={file.url}
          alt={file.name}
          width={1200}
          height={800}
          sizes="(max-width: 768px) 100vw, 720px"
          className="max-h-[26rem] w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
        />
      </a>
      <figcaption className="flex items-center gap-2 border-t border-border/60 px-3 py-2 dark:border-white/[0.06]">
        <FileImage className="size-4 text-teal-600 dark:text-teal-300" />
        <span className="min-w-0 flex-1 truncate text-xs font-bold text-muted-foreground">
          {file.name}
        </span>
        <a
          href={file.url}
          download
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[0.65rem] font-black text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:hover:text-teal-300"
        >
          <Download className="size-3" />
          دانلود تصویر {index > 0 ? String(index) : ""}
        </a>
      </figcaption>
    </figure>
  );
}

export default async function ExerciseDetailRoute({
  params,
}: {
  params: Promise<{ id: string; exerciseId: string }>;
}) {
  const { id, exerciseId } = await params;
  const course = await getCourse(id);
  if (!course) notFound();
  const viewer = await getPanelUserServer();
  if (!viewer || !(await exerciseCourseAllowed(viewer.id, id))) notFound();

  const exercise = await db.exercise.findUnique({
    where: { id: exerciseId },
    include: {
      category: {
        include: {
          courseLinks: { where: { courseId: id }, select: { courseId: true } },
        },
      },
    },
  });

  // فقط تمرینِ «منتشر شده» از دسته‌ی منتشرشده‌ی همین دوره قابل مشاهده است
  if (
    !exercise ||
    exercise.status !== "published" ||
    !exercise.category.published ||
    exercise.category.courseLinks.length === 0
  ) {
    notFound();
  }

  const files = parseExerciseFiles(exercise.filesJson);

  // — وضعیت «انجام شد/انجام نشده»ی این تمرین برای کاربر واردشده —
  //   پیش‌فرض «انجام نشده» (نبودِ رکورد) —

  const doneRow = viewer
    ? await db.exerciseProgress.findUnique({
        where: { userId_exerciseId: { userId: viewer.id, exerciseId: exercise.id } },
        select: { done: true },
      })
    : null;
  const images = files.filter((f) => f.kind === "image");
  const videos = files.filter((f) => f.kind === "video" && f.url.startsWith("/uploads/"));
  const audios = files.filter((f) => f.kind === "audio" && f.url.startsWith("/uploads/"));
  const downloadable = files.filter(
    (f) =>
      f.kind !== "image" &&
      !videos.includes(f) &&
      !audios.includes(f)
  );

  return (
    <>
      <CourseSubPageShell
        courseId={course.id}
        courseTitle={course.title}
        title={exercise.title}
        description={`تمرین از دسته‌ی «${exercise.category.title}»`}
        icon={Dumbbell}
        accent="teal"
        backLabel="بازگشت به فهرست تمرین‌ها"
        backHref={`/panel/course/${course.id}/exercises`}
      >
        <div className="grid gap-5 lg:grid-cols-12">
          {/* ————— ستون اصلی: توضیحات و پیش‌نمایش‌ها ————— */}
          <div className="space-y-5 lg:col-span-8">
            {/* —وضعیت انجام برای کاربر واردشده — */}
            {viewer ? (
              <section
                aria-label="وضعیت انجام این تمرین"
                className="flex flex-wrap items-center gap-3 rounded-3xl border border-teal-500/20 bg-gradient-to-l from-teal-500/[0.06] to-transparent p-4 dark:border-teal-400/20 sm:px-5"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                  <Dumbbell className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-foreground">
                    وضعیت این تمرین برای شما
                  </p>
                  <p className="mt-0.5 text-[0.7rem] leading-5 text-muted-foreground">
                    پیش‌فرض «انجام نشده» — بعد از انجام تمرین آن را علامت بزنید.
                  </p>
                </div>
                <ExerciseDoneToggle
                  courseId={course.id}
                  exerciseId={exercise.id}
                  initialDone={doneRow?.done ?? false}
                  size="large"
                />
              </section>
            ) : null}

            {/* —توضیحات — */}
            <section className="glass rounded-3xl border border-border/60 p-5 sm:p-6 dark:border-white/[0.08]">
              <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
                <BookOpen className="size-4 text-teal-600 dark:text-teal-300" />
                صورت تمرین
              </h2>
              {exercise.description ? (
                <RichContent value={exercise.description} className="mt-3 text-sm leading-8 text-foreground/90" />
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  توضیحی برای این تمرین ثبت نشده است.
                </p>
              )}
            </section>

            {/* — تصاویر (نمایش درون سایت) — */}
            {images.map((f, i) => (
              <ImageAttachment key={`${f.url}-${i}`} file={f} index={i + 1} />
            ))}

            {/* — ویدئوها (پلیر اختصاصی سایت) — */}
            {videos.map((f, i) => (
              <section key={`${f.url}-v${i}`} className="overflow-hidden rounded-3xl border border-border/60 dark:border-white/[0.08]">
                <VideoSourcePlayer url={f.url} title={f.name} className="w-full" />
              </section>
            ))}

            {/* — فایل‌های صوتی (پلیر درون سایت) — */}
            {audios.map((f, i) => (
              <section key={`${f.url}-a${i}`} className="rounded-3xl border border-border/60 p-4 dark:border-white/[0.08] sm:p-5">
                <h2 className="mb-3 flex items-center gap-2 text-xs font-black text-muted-foreground">
                  <FileAudio className="size-4 text-teal-600 dark:text-teal-300" />
                  پخش فایل صوتی
                </h2>
                <ExerciseAudioPlayer src={f.url} title={f.name} />
              </section>
            ))}
          </div>

          {/* ————— ستون کناری: فایل‌های دانلودی ————— */}
          <aside className="lg:col-span-4">
            <section className="glass rounded-3xl border border-border/60 p-5 dark:border-white/[0.08]">
              <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
                <Paperclip className="size-4 text-teal-600 dark:text-teal-300" />
                فایل‌های تمرین
                <span className="rounded-full border border-border bg-foreground/[0.03] px-2 py-0.5 text-[0.6rem] font-bold text-muted-foreground dark:bg-white/[0.05]">
                  {files.length.toLocaleString("fa-IR")}
                </span>
              </h2>

              {files.length === 0 ? (
                <p className="mt-4 text-xs leading-6 text-muted-foreground">
                  فایلی برای این تمرین ثبت نشده است.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {/* دانلود تصاویر/ویدئو/صدا هم ممکن است — به‌صورت کارت دانلود */}
                  {downloadable.map((f, i) => (
                    <DownloadCard key={`${f.url}-d${i}`} file={f} />
                  ))}
                  {[
                    ...videos.map((f) => ({ f, label: "دانلود ویدئو" })),
                    ...audios.map((f) => ({ f, label: "دانلود صدا" })),
                  ].map(({ f, label }, i) => (
                    <a
                      key={`${f.url}-dl${i}`}
                      href={f.url}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-[0.7rem] font-black text-muted-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:hover:text-teal-300"
                    >
                      <Download className="size-3.5" />
                      {label}
                      <span className="truncate opacity-70">({f.name})</span>
                    </a>
                  ))}
                </div>
              )}

              {/* لینک بازگشت به دسته‌ها */}
              <Link
                href={`/panel/course/${course.id}/exercises`}
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl border border-border bg-foreground/[0.02] py-2.5 text-xs font-black text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:bg-white/[0.03] dark:hover:text-teal-300"
              >
                <ArrowRight className="size-3.5" />
                همه‌ی تمرین‌های این دوره
              </Link>
            </section>
          </aside>
        </div>

        {/* — فایل‌های بدون پیش‌نمایش که لینک‌اند و کارت دانلود ندارند — */}
        {files.filter((f) => f.kind === "link").length > 0 ? (
          <p className="mt-4 text-center text-[0.65rem] text-muted-foreground">
            لینک‌های خارجی در تب جدید باز می‌شوند.
          </p>
        ) : null}
      </CourseSubPageShell>
      <ChatWidgetLoader />
    </>
  );
}
