"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  Loader2,
  LogOut,
  Phone,
  RotateCw,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import type { SiteSettings } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";
import { PanelLogin } from "@/components/panel/panel-login";
import { PanelDashboard } from "@/components/panel/panel-dashboard";
import { PaymentResultDialog } from "@/components/panel/payment-result-dialog";
import type { PanelMe } from "@/components/panel/types";

/**
 * PanelApp — کنترل‌کننده‌ی نمای پنل کاربر.
 *
 * نمای اولیه: بررسی نشست با GET /api/panel/me
 *  · 401 → فرم ورود با پیامک (PanelLogin)
 *  · 403 → صفحه‌ی «حساب مسدود»
 *  · 200 → داشبورد (PanelDashboard)
 *  · خطای شبکه → صفحه‌ی تلاش مجدد
 *
 * پس از ورود موفق (PanelLogin → onLoggedIn) پیش از دریافت داده‌های
 * داشبورد، اسکلتِ داشبورد نمایش داده می‌شود.
 *
 * پوسته‌ی صفحه (هدر افقی + ظرف وسط‌چین ۱۱۸۴px) اینجا رندر می‌شود تا در
 * هر دو حالت «اسکلت» و «داشبورد با داده» یکسان بماند. کلاس panel-scope
 * دامنه‌ی تم اختصاصی پنل را فعال می‌کند (فقط در همین صفحه).
 */

type View =
  | "loading" // بررسی نشست اولیه
  | "login" // فرم ورود با پیامک
  | "auth" // ورود موفق؛ در حال دریافت داده‌های داشبورد (اسکلت)
  | "dashboard" // داشبورد با داده
  | "blocked" // حساب مسدود
  | "error"; // خطای شبکه/سرور

/** ظرف محتوای پنل — ۱۱۸۴px محتوا + ۱۶px حاشیه در هر طرف (در ۱۴۴۰ → ۱۲۸px فاصله‌ی طرفین) */
const SHELL_CONTAINER = "mx-auto w-full max-w-[1216px] px-4 sm:px-6";

export function PanelApp({ settings }: { settings: SiteSettings }) {
  const [view, setView] = React.useState<View>("loading");
  const [data, setData] = React.useState<PanelMe | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);

  /** دریافت/به‌روزرسانی داده‌ی پنل — مسیر کامل وضعیت‌ها */
  const load = React.useCallback(async (): Promise<void> => {
    try {
      const res = await fetch("/api/panel/me", { cache: "no-store" });
      if (res.status === 401) {
        setData(null);
        setView("login");
        return;
      }
      if (res.status === 403) {
        setData(null);
        setView("blocked");
        return;
      }
      if (!res.ok) throw new Error("خطا در دریافت اطلاعات پنل.");
      const json = (await res.json()) as PanelMe;
      setData(json);
      setView("dashboard");
    } catch {
      setData(null);
      setView("error");
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** ورود موفق از فرم لاگین → دریافت داده و رفتن به داشبورد */
  const handleLoggedIn = React.useCallback(() => {
    setView("auth");
    void load();
  }, [load]);

  /** به‌روزرسانی دستی داشبورد — داده‌ی قبلی حفظ می‌شود */
  const handleRefresh = React.useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/panel/me", { cache: "no-store" });
      if (res.status === 401) {
        setData(null);
        setView("login");
        return;
      }
      if (res.status === 403) {
        setData(null);
        setView("blocked");
        return;
      }
      if (!res.ok) throw new Error("خطا در دریافت اطلاعات پنل.");
      setData((await res.json()) as PanelMe);
      setView("dashboard");
    } catch {
      toast.error("به‌روزرسانی اطلاعات ناموفق بود؛ دوباره تلاش کنید.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  /** خروج — حذف نشست و بازگشت به فرم ورود */
  const handleLogout = React.useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    try {
      await fetch("/api/user/session", { method: "DELETE" });
    } catch {
      // بی‌خطر: نشست سمت سرور در بهترین حالت منقضی می‌شود
    }
    setData(null);
    setView("login");
    setLoggingOut(false);
    toast.info("از حساب خود خارج شدید.");
  }, []);

  const showChrome = view === "auth" || view === "dashboard";

  return (
    <div className="panel-scope relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      {/* هاله‌ی بسیار ملایم سبز در بالای صفحه — بدون نور شدید */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-[1] h-80 bg-[radial-gradient(58%_75%_at_50%_0%,rgba(70,226,206,0.10),transparent_72%)] dark:bg-[radial-gradient(58%_75%_at_50%_0%,rgba(70,226,206,0.07),transparent_72%)]"
      />

      {/* پاپ‌آپ نتیجه‌ی بازگشت از درگاه (?payment=success|failed|pending) —
          مستقل از نمای جاری؛ فهرست دوره‌ها با رسیدن داده‌ی داشبورد پر می‌شود */}
      <PaymentResultDialog enrollments={data?.enrollments ?? null} />

      {showChrome ? (
        <PanelHeader
          siteName={settings.siteName}
          refreshing={refreshing}
          loggingOut={loggingOut}
          onRefresh={() => void handleRefresh()}
          onLogout={() => void handleLogout()}
        />
      ) : null}

      {/* pb موبایل: فاصله‌ی امن تا منوی پایین ثابت (۶۴px + فضای امن + فاصله‌ی ۲۰px) */}
      <main className={SHELL_CONTAINER + " flex flex-1 flex-col pb-[calc(env(safe-area-inset-bottom,0px)+5.25rem) pt-4 sm:pt-6 md:pb-12"}>
        {view === "loading" ? <LoadingScreen /> : null}
        {view === "login" ? (
          <div className="flex flex-1 items-center justify-center py-6">
            <PanelLogin settings={settings} onLoggedIn={handleLoggedIn} />
          </div>
        ) : null}

        {view === "auth" ? (
          <PanelDashboard
            data={null}
            settings={settings}
            refreshing={false}
            onRefresh={handleRefresh}
            onLogout={handleLogout}
          />
        ) : null}

        {view === "dashboard" && data ? (
          <PanelDashboard
            data={data}
            settings={settings}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onLogout={handleLogout}
          />
        ) : null}

        {view === "blocked" ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <BlockedScreen settings={settings} />
          </div>
        ) : null}

        {view === "error" ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <ErrorScreen onRetry={load} />
          </div>
        ) : null}
      </main>
    </div>
  );
}

/* ————————————————— هدر افقی پنل ————————————————— */

/**
 * نوار بالای پنل — ۶۶px در موبایل و ۸۸px در دسکتاپ با جداکننده‌ی ظریف.
 * سمت راست: نام برند (از تنظیمات سایت، فیروزه‌ای) · جداکننده‌ی عمودی · «پنل کاربران».
 * سمت چپ (دسکتاپ): به‌روزرسانی · بازگشت به سایت · خروج.
 * سمت چپ (موبایل): فقط به‌روزرسانی و بازگشت — خروج از جزئیات پروفایل در دسترس است.
 */
function PanelHeader({
  siteName,
  refreshing,
  loggingOut,
  onRefresh,
  onLogout,
}: {
  siteName: string;
  refreshing: boolean;
  loggingOut: boolean;
  onRefresh: () => void;
  onLogout: () => void;
}) {
  const headerBtn =
    "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-11 md:px-4 md:text-sm";

  return (
    <header className="border-b border-border bg-background/80 backdrop-blur-sm">
      <div
        className={SHELL_CONTAINER + " flex h-[66px] items-center justify-between gap-3 md:h-[88px]"}
      >
        {/* سمت راست: برند + عنوان */}
        <div className="flex min-w-0 items-center gap-3 md:gap-4">
          <Link
            href="/"
            className="select-none truncate text-lg font-black tracking-tight text-panel-brand transition-opacity hover:opacity-85 md:text-2xl"
            aria-label={`${siteName} — صفحه‌ی اصلی سایت`}
          >
            {siteName}
          </Link>
          <span
            aria-hidden
            className="h-6 w-px shrink-0 bg-border md:h-8"
          />
          <h1 className="select-none truncate text-sm font-bold text-foreground md:text-lg md:font-black">
            پنل کاربران
          </h1>
        </div>

        {/* سمت چپ: عملیات */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="به‌روزرسانی اطلاعات پنل"
            title="به‌روزرسانی"
            className={headerBtn}
          >
            <RotateCw className={cn("size-4", refreshing && "animate-spin")} />
            <span className="hidden md:inline">به‌روزرسانی</span>
          </button>
          <Link
            href="/"
            aria-label="بازگشت به سایت"
            title="بازگشت به سایت"
            className={headerBtn}
          >
            <ArrowRight className="size-4" />
            <span className="hidden md:inline">بازگشت به سایت</span>
          </Link>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            aria-label="خروج از حساب"
            title="خروج"
            className={cn(
              headerBtn,
              "hidden hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 md:inline-flex dark:hover:text-red-300"
            )}
          >
            {loggingOut ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <LogOut className="size-4" />
            )}
            <span>خروج</span>
          </button>
        </div>
      </div>
    </header>
  );
}

/* ————————————————— زیرنماهای مستقل ————————————————— */

/** بررسی نشست اولیه */
function LoadingScreen() {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 py-24"
      role="status"
    >
      <Loader2 className="size-8 animate-spin text-panel-brand" />
      <p className="select-none text-sm font-bold text-muted-foreground">
        در حال بررسی حساب کاربری شما...
      </p>
    </div>
  );
}

/** قاب مشترک پیام‌های وضعیت (مسدود/خطا) */
function StatusFrame({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="relative w-full max-w-md rounded-[20px] border border-border bg-card p-7 text-center md:p-9"
      role="alert"
    >
      {children}
    </div>
  );
}

/** حساب مسدود — پیگیری از پشتیبانی */
function BlockedScreen({ settings }: { settings: SiteSettings }) {
  return (
    <StatusFrame>
      <span className="relative mx-auto flex size-16 items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/10">
        <ShieldAlert className="size-8 text-red-600 dark:text-red-300" strokeWidth={2} />
      </span>

      <h2 className="relative mt-5 text-xl font-black leading-8 text-foreground">
        حساب شما مسدود شده است
      </h2>
      <p className="relative mt-3 text-sm leading-7 text-muted-foreground">
        حساب شما توسط مدیر مسدود شده است. برای پیگیری با پشتیبانی تماس
        بگیرید.
      </p>

      <a
        href={`tel:${settings.contactPhone}`}
        className="relative mt-5 inline-flex select-none items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-black text-foreground transition-colors hover:bg-muted"
      >
        <Phone className="size-4 text-panel-brand" />
        <span dir="ltr" className="tabular-nums">
          {faDigits(settings.contactPhone)}
        </span>
      </a>

      <div className="relative mt-6">
        <Button
          asChild
          variant="outline"
          className="h-11 w-full rounded-xl border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted"
        >
          <Link href="/">
            <ArrowRight className="size-4" />
            بازگشت به صفحه اصلی
          </Link>
        </Button>
      </div>
    </StatusFrame>
  );
}

/** خطای شبکه/سرور — تلاش مجدد */
function ErrorScreen({ onRetry }: { onRetry: () => Promise<void> }) {
  const [retrying, setRetrying] = React.useState(false);

  async function handleRetry() {
    if (retrying) return;
    setRetrying(true);
    await onRetry();
    setRetrying(false);
  }

  return (
    <StatusFrame>
      <span className="relative mx-auto flex size-16 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10">
        <WifiOff className="size-8 text-amber-600 dark:text-amber-300" strokeWidth={2} />
      </span>

      <h2 className="relative mt-5 text-xl font-black leading-8 text-foreground">
        ارتباط با سرور برقرار نشد
      </h2>
      <p className="relative mt-3 text-sm leading-7 text-muted-foreground">
        در دریافت اطلاعات پنل خطایی رخ داد. اتصال اینترنت خود را بررسی کنید
        و دوباره تلاش کنید.
      </p>

      <Button
        onClick={() => void handleRetry()}
        disabled={retrying}
        className="relative mt-6 h-12 w-full rounded-xl bg-panel-btn text-sm font-black text-panel-btn-fg transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {retrying ? (
          <>
            <Loader2 className="size-5 animate-spin" />
            در حال تلاش...
          </>
        ) : (
          <>
            <RotateCw className="size-5" />
            تلاش مجدد
          </>
        )}
      </Button>
    </StatusFrame>
  );
}
