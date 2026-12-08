import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { SiteTextsProvider } from "@/components/site/editable-texts";
import { getSiteTextsServerContext } from "@/lib/site-texts-server";
import { EnrollPage } from "@/components/site/enroll-page";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";

/**
 * صفحه‌ی «ثبت‌نام و پرداخت» دوره — /enroll?course=عنوان
 *
 * مقصد دکمه‌ی «ثبت‌نام» صفحه‌ی تکی دوره (و دکمه‌ی ثبت‌نام کارت‌های دوره).
 * دوره از پارامتر آدرس انتخاب می‌شود؛ کاربر واردنشده ابتدا شماره خود را تایید
 * (و در صورت شماره‌ی جدید ثبت‌نام می‌کند) و سپس به صفحه‌ی پرداخت همان دوره
 * می‌رود؛ کاربر واردشده مستقیم به پرداخت می‌رود.
 *
 * دوره‌ی ناموجود/غیرمنتشرشده یا قفلِ صفحه‌ی ثبت‌نام توسط مدیر → /register.
 */

export const metadata: Metadata = {
  title: "ثبت‌نام و پرداخت دوره | آکادمی آوید",
  description:
    "تایید شماره موبایل و پرداخت شهریه‌ی دوره‌ی انتخاب‌شده — ثبت‌نام در دوره‌های آکادمی آوید.",
};

type PageProps = { searchParams: Promise<{ course?: string }> };

export default async function EnrollRoute({ searchParams }: PageProps) {
  const { course: courseTitle } = await searchParams;

  const [courses, textsCtx] = await Promise.all([
    db.course.findMany({
      where: { published: true, finished: false },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      include: { installmentTemplate: { orderBy: { index: "asc" } } },
    }),
    getSiteTextsServerContext(),
  ]);

  const course = courseTitle
    ? courses.find((c) => c.title === courseTitle)
    : undefined;

  // دوره‌ی ناموجود یا ثبت‌نامِ قفل‌شده توسط مدیر → فهرست دوره‌ها
  if (!course || textsCtx.settings.registerLocked === true) {
    redirect("/register");
  }

  return (
    <>
      <SiteTextsProvider
        enabled={textsCtx.settings.pencilEditorEnabled}
        isAdmin={textsCtx.isAdmin}
        rows={textsCtx.rows}
        fonts={textsCtx.fonts}
        defaults={textsCtx.defaults}
      >
        <EnrollPage courses={courses} course={course} settings={textsCtx.settings} />
      </SiteTextsProvider>
      {/* ویجت چت پشتیبانی — دکمه‌ی ثابت پایین-چپ */}
      <ChatWidgetLoader />
    </>
  );
}
