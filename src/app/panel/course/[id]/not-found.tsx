import Link from "next/link";
import { GraduationCap, Inbox } from "lucide-react";

/**
 * 404 صفحه‌ی مستقل دوره — /panel/course/[id]
 *
 * دوره‌ی حذف‌شده/ناموجود یا لینک نادرست — با راهنمای بازگشت به پنل
 * کاربران و فرم ثبت‌نام دوره‌ها.
 */
export default function CourseNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-foreground/[0.08] bg-card/85 p-7 text-center shadow-xl shadow-black/[0.04] backdrop-blur-xl sm:p-9 dark:border-white/[0.08] dark:bg-[#08110e]/70 dark:shadow-black/20">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-foreground/[0.05] dark:bg-white/[0.05]">
          <Inbox className="size-7 text-muted-foreground" />
        </span>
        <h1 className="mt-4 text-xl font-black leading-8 text-foreground">
          دوره پیدا نشد
        </h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          این دوره حذف شده یا لینک نادرست است. فهرست دوره‌های خود را از پنل
          کاربران یا فرم ثبت‌نام سایت ببینید.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/panel"
            className="inline-flex h-11 select-none items-center gap-2 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 px-5 text-sm font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:scale-[1.01]"
          >
            <GraduationCap className="size-4" />
            پنل کاربران
          </Link>
          <Link
            href="/register"
            className="inline-flex h-11 select-none items-center gap-2 rounded-xl border border-foreground/[0.12] bg-foreground/[0.04] px-5 text-sm font-bold text-foreground transition-colors hover:border-teal-500/40 dark:border-white/15 dark:bg-white/[0.04]"
          >
            ثبت‌نام در دوره‌ها
          </Link>
        </div>
      </div>
    </div>
  );
}
