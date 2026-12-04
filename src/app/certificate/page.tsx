import type { Metadata } from "next";
import { SiteTextsProvider } from "@/components/site/editable-texts";
import { getSiteTextsServerContext } from "@/lib/site-texts-server";
import { CertificateVerifyPage } from "@/components/site/certificate-verify-page";
import { ChatWidgetLoader } from "@/components/chat/chat-widget-loader";

export const metadata: Metadata = {
  title: "استعلام گواهی‌نامه | آوید",
  description:
    "استعلام آنلاین و عمومی گواهی‌نامه‌های آکادمی آوید با کد ملی — بدون نیاز به ورود به حساب، همراه با دانلود فایل گواهی‌نامه.",
};

export default async function Certificate() {
  // تنظیمات + زمینه‌ی ویرایشگر مدادی (مداد فقط برای مدیرِ وارد‌شده)
  const textsCtx = await getSiteTextsServerContext();

  return (
    <>
      <SiteTextsProvider
        enabled={textsCtx.settings.pencilEditorEnabled}
        isAdmin={textsCtx.isAdmin}
        rows={textsCtx.rows}
        fonts={textsCtx.fonts}
        defaults={textsCtx.defaults}
      >
        <CertificateVerifyPage settings={textsCtx.settings} />
      </SiteTextsProvider>
      {/* ویجت چت پشتیبانی — دکمه‌ی ثابت پایین-چپ در همه‌ی صفحات */}
      <ChatWidgetLoader />
    </>
  );
}
