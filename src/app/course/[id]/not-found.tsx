import Link from "next/link";
import { ArrowLeft, ArrowRight, GraduationCap, Inbox } from "lucide-react";

/**
 * 404 صفحه‌ی تکی دوره — /course/[id]
 *
 * دوره‌ی حذف‌شده/پایان‌یافته/ناموجود یا لینک نادرست — با راهنمای بازگشت
 * به فهرست دوره‌ها و فرم ثبت‌نام. (Navbar/Footer در layout رندر نمی‌شوند
 * چون notFound از داخل page صدا زده می‌شود؛ این صفحه مستقل کامل است.)
 */
export default function CourseNotFound() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-background px-4 py-16">
      {/* پس‌زمینه‌ی تزئینی نرم */}
      <div className="pointer-events-none absolute inset-0 -z-[1]">
        <div className="absolute -top-32 right-1/4 size-[26rem] rounded-full bg-teal-500/[0.08] blur-[130px] dark:bg-teal-400/[0.06]" />
        <div className="absolute -bottom-40 left-1/4 size-[26rem] rounded-full bg-violet-500/[0.07] blur-[130px] dark:bg-violet-400/[0.05]" />
      </div>

      <div className="w-full max-w-md rounded-[1.75rem] border border-foreground/[0.08] bg-card/85 p-8 text-center shadow-2xl shadow-black/[0.06] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#08110e]/80 dark:shadow-black/30">
        <span className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-teal-400 to-emerald-600 text-white shadow-lg shadow-teal-500/30">
          <Inbox className="size-8" strokeWidth={2.2} />
        </span>
        <h1 className="mt-6 text-2xl font-black leading-[1.4] tracking-tight text-foreground">
          دوره پیدا نشد
        </h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">
          این دوره حذف شده، پایان یافته یا لینک آن نادرست است. فهرست دوره‌های
          فعال سایت را ببینید یا مستقیماً ثبت‌نام کنید.
        </p>
        <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link
            href="/#courses"
            className="inline-flex h-12 select-none items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-teal-400 to-emerald-500 px-5 text-sm font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:shadow-xl hover:shadow-teal-500/35 hover:brightness-110 active:scale-[0.98]"
          >
            <ArrowRight className="size-4" />
            فهرست دوره‌ها
          </Link>
          <Link
            href="/register"
            className="inline-flex h-12 select-none items-center justify-center gap-2 rounded-2xl border border-foreground/[0.12] bg-foreground/[0.04] px-5 text-sm font-bold text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:text-teal-200"
          >
            <GraduationCap className="size-4" />
            ثبت‌نام در دوره‌ها
          </Link>
        </div>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-teal-600 dark:hover:text-teal-300"
        >
          <ArrowLeft className="size-3.5" />
          بازگشت به صفحه‌ی اصلی
        </Link>
      </div>
    </div>
  );
}
