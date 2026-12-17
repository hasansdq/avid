import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { FileQuestion } from "lucide-react";
import { db } from "@/lib/db";
import { CourseSubPageShell } from "@/components/panel/course/course-subpage-shell";
import { CourseSamplesPage } from "@/components/panel/course/course-samples-page";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";

/**
 * صفحه‌ی «نمونه سوالات»ی یک دوره در پنل کاربر — /panel/course/[id]/samples
 *
 * فقط دسته‌های منتشرشده‌ای که مدیر (در ماژول نمونه سوالات) به همین دوره
 * اختصاص داده، همراه نمونه سوال‌های منتشرشده‌ی هر دسته؛ کاربر فقط
 * دسته‌های همین دوره را می‌بیند.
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
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const course = await getCourse(id);
  return {
    title: course ? `نمونه سوالات ${course.title}` : "نمونه سوالات",
    robots: { index: false, follow: false },
  };
}

export default async function CourseSamplesRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const course = await getCourse(id);
  if (!course) notFound();

  const categories = await db.sampleQuestionCategory.findMany({
    where: {
      published: true,
      courseLinks: { some: { courseId: id } },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      title: true,
      description: true,
      icon: true,
      items: {
        where: { published: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        select: {
          id: true,
          title: true,
          description: true,
          fileUrl: true,
          ext: true,
          size: true,
        },
      },
    },
  });

  return (
    <>
      <CourseSubPageShell
        courseId={course.id}
        courseTitle={course.title}
        title="نمونه سوالات دوره"
        description={`نمونه سوالات اختصاص‌یافته به دوره‌ی «${course.title}» — روی هر دسته بزنید تا نمونه سوال‌های آن را ببینید و دانلود کنید.`}
        icon={FileQuestion}
        accent="orange"
      >
        <CourseSamplesPage courseId={course.id} categories={categories} />
      </CourseSubPageShell>
      <ChatWidgetLoader />
    </>
  );
}
