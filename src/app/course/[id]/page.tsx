import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getPublicAvailability } from "@/lib/course-availability";
import { toPublicAvailability } from "@/lib/availability";
import { getSiteTextsServerContext } from "@/lib/site-texts-server";
import { richTextPreview } from "@/lib/rich/rich-html";
import { getPublishedLinks } from "@/lib/nav-links";
import { resolveFontFamilies } from "@/lib/fonts";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { CourseDetail } from "@/components/site/course-detail";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";
import { PromoBannerMount } from "@/components/site/promo-banner-mount";
import { SiteTextsProvider } from "@/components/site/editable-texts";

/**
 * صفحه‌ی تکی دوره — /course/[id]
 *
 * با کلیک روی کارت هر دوره در صفحه‌ی اول باز می‌شود؛ تصویر، توضیحات کامل،
 * پیش‌نیازها، اطلاعات و شهریه‌ی دوره را به‌صورت اختصاصی نمایش می‌دهد و
 * دکمه‌ی ثبت‌نام به فرم ثبت‌نام با پیش‌انتخاب همین دوره لینک می‌شود.
 *
 * فقط دوره‌های «منتشرشده» و «غیرپایان‌یافته» قابل مشاهده‌اند؛ بقیه ۴۰۴.
 */

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const course = await db.course
    .findFirst({
      where: { id, published: true, finished: false },
      select: { title: true, description: true, instructor: true },
    })
    .catch(() => null);
  if (!course) return { title: "دوره پیدا نشد | آوید" };

  const settings = await db.siteSettings
    .findUnique({ where: { id: "main" } })
    .catch(() => null);
  const siteName = settings?.siteName ?? "آوید";

  return {
    title: `${course.title} | ${siteName}`,
    description:
      richTextPreview(course.description).slice(0, 160) +
      (course.instructor ? ` — مدرس: ${course.instructor}` : ""),
  };
}

export default async function CoursePageRoute({ params }: PageProps) {
  const { id } = await params;

  const course = await db.course.findFirst({
    where: { id, published: true, finished: false },
  });
  if (!course) notFound();

  const [textsCtx, headerLinks, footerLinks, availabilityMap, fontRows, footerCourses] =
    await Promise.all([
      getSiteTextsServerContext(),
      getPublishedLinks("header"),
      getPublishedLinks("footer"),
      getPublicAvailability().catch(() => ({})),
      db.installedFont.findMany().catch(() => []),
      db.course.findMany({
        where: { published: true, finished: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        take: 5,
      }),
    ]);

  const fontFamilies = resolveFontFamilies(fontRows, textsCtx.settings);
  const availability = toPublicAvailability(availabilityMap)[course.title] ?? null;

  return (
    <>
      <PromoBannerMount page="course" />
      <SiteTextsProvider
        enabled={textsCtx.settings.pencilEditorEnabled}
        isAdmin={textsCtx.isAdmin}
        rows={textsCtx.rows}
        fonts={textsCtx.fonts}
        defaults={textsCtx.defaults}
      >
        <div className="relative flex min-h-screen flex-col bg-background">
          <Navbar
            settings={textsCtx.settings}
            links={headerLinks}
            fontFamily={fontFamilies.header}
          />
          <main className="flex-1 pb-10 lg:pb-16">
            <CourseDetail
              course={course}
              installmentCount={
                course.installmentCount > 0 ? course.installmentCount : 0
              }
              availability={availability}
            />
          </main>
          {/* فوترِ فشرده‌ی صفحه‌ی دوره — فقط نمادهای اعتماد (اینماد/زرین‌پال)
              و آدرس؛ بقیه‌ی بخش‌های فوتر در این صفحات مخفی است */}
          <Footer
            settings={textsCtx.settings}
            courses={footerCourses}
            links={footerLinks}
            fontFamily={fontFamilies.footer}
            minimal
          />
        </div>
      </SiteTextsProvider>
      {/* ویجت چت پشتیبانی — دکمه‌ی ثابت پایین-چپ */}
      <ChatWidgetLoader />
    </>
  );
}
