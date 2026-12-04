import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import type { Course, SiteSettings } from "@prisma/client";
import { db } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import { CoursePageApp } from "@/components/panel/course/course-page-app";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";

/**
 * صفحه‌ی مستقل و قابل‌اشتراک هر دوره (پنل کاربران و اساتید) —
 * /panel/course/[id]
 *
 * لینک صفحه قابل اشتراک‌گذاری است: هر بیننده (حتی مهمانِ بدون حساب)
 * اطلاعات عمومی دوره را می‌بیند؛ کاربرِ ثبت‌نام‌کرده وضعیت خود و استادِ
 * مالک، پرداخت‌ها/اقساط همان دوره را یک‌جا می‌بیند.
 *
 * force-dynamic: وضعیت سوییچ «فعال بودن چت» (ChatWidgetLoader) باید در هر
 * درخواست تازه خوانده شود تا خاموش/روشن کردن چت از پنل مدیر بلافاصله
 * روی ویجت چت همین صفحه اعمال شود.
 */
export const dynamic = "force-dynamic";

const getSettings = cache(async (): Promise<SiteSettings> => {
  try {
    const settings = await db.siteSettings.findUnique({
      where: { id: "main" },
    });
    return settings ?? DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
});

const getCourse = cache(async (id: string): Promise<Course | null> => {
  try {
    return await db.course.findUnique({ where: { id } });
  } catch {
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [settings, course] = await Promise.all([getSettings(), getCourse(id)]);

  return {
    // عنوان داینامیک از نام دوره — با جایگزین امن نام سایت
    title: course?.published ? `دوره ${course.title} | ${settings.siteName}` : `دوره | ${settings.siteName}`,
    description: course?.published ? course.description : undefined,
    // داده‌ی شخصی (وضعیت/پرداخت) فقط برای خود کاربر رندر می‌شود؛ ایندکس عمومی لازم نیست
    robots: { index: false, follow: false },
  };
}

export default async function CoursePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [settings, course] = await Promise.all([getSettings(), getCourse(id)]);

  // دوره‌ی ناموجود/حذف‌شده — 404 استاندارد
  if (!course) notFound();

  return (
    <>
      <CoursePageApp settings={settings} courseId={id} />
      {/* ویجت چت پشتیبانی — دکمه‌ی ثابت پایین-چپ در همه‌ی صفحات */}
      <ChatWidgetLoader />
    </>
  );
}
