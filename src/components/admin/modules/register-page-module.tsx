"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  LayoutGrid,
  Loader2,
  Lock,
  LockOpen,
  PhoneCall,
  RotateCcw,
  Route,
  Save,
  ScrollText,
  ShieldCheck,
  Type,
  UserRoundCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RichTextField } from "@/components/rich/rich-text-field";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { btnGradient, tileGradient } from "@/components/admin/shared/styles";
import {
  ENROLL_TITLE_COURSE_TOKEN,
  siteTextMaxLen,
} from "@/lib/site-texts";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * ماژول «صفحه ثبت نام در دوره‌ها» — مدیریت مسیر ثبت‌نام جدید سایت در
 * زیرمجموعه‌ی «مدیریت صفحات»:
 *   فهرست دوره‌ها به‌صورت کارت (/register) → صفحه‌ی تکی دوره (/course/[id])
 *   → ثبت‌نام/ورود و صفحه‌ی پرداخت (/enroll?course=…)
 *  • نمای کلی مسیر — چهار گام با توضیح، و نوار وضعیت (تعداد دوره‌های فهرست،
 *    دوره‌های تکمیل‌شده، وضعیت درگاه پرداخت و وضعیت صفحه)
 *  • قفل صفحه — به‌جای فهرست کارت‌ها، پیام مدیر (مثلاً «فعلا دوره جدیدی
 *    برای ثبت نام وجود ندارد») نمایش داده می‌شود؛ صفحه‌ی پرداخت هم به همین
 *    صفحه برمی‌گردد
 *  • متن‌های سربرگ صفحه‌ی فهرست — نشان، تیتر و توضیح (هم‌ارز ویرایشگر مدادی)
 *    با پیش‌نمایش زنده
 *  • تیتر و توضیح صفحه‌ی «ثبت‌نام و پرداخت» (/enroll) — بالای فرم مراحل
 *    ثبت‌نام؛ در تیتر، به‌جای {course} نام دوره‌ی انتخاب‌شده نمایش داده می‌شود
 *  • متن قوانین ثبت‌نام — تیتر و متن چندماده‌ای که در صفحه‌ی «ثبت‌نام و
 *    پرداخت» پیش از ثبت نهایی (و در فرم صفحه‌ی اول) نمایش داده می‌شود
 */

/* — انواع پاسخ API — */

/** یک جایگاه متنِ قابل مدیریت (پاسخ GET/PUT /api/admin/register-page) */
interface RegisterTextState {
  key: string;
  label: string;
  /** متن سفارشی مدیر؛ null = پیش‌فرض قطعه */
  text: string | null;
  /** متن پیش‌فرض — placeholder و بازگردانی */
  default: string;
  /** متن بلندِ چندخطی (قوانین) */
  longText: boolean;
}

interface RegisterPageState {
  locked: boolean;
  lockMessage: string;
  texts: RegisterTextState[];
  /** نمای کلی مسیر — تعداد دوره‌ها، درگاه پرداخت و دوره‌ی نمونه */
  overview?: {
    publishedCourses: number;
    fullCourses: number;
    payment: { enabled: boolean; gateway: string };
    sampleCourseTitle: string | null;
    contactPhone?: string;
  };
}

/** برچسب فارلی درگاه‌های پرداخت */
const GATEWAY_LABELS: Record<string, string> = {
  zarinpal: "زرین‌پال",
  payping: "پی‌پینگ",
  test: "درگاه آزمایشی",
};

/** گام‌های مسیر ثبت‌نام — به ترتیب تجربه‌ی کاربر */
const FLOW_STEPS: {
  key: string;
  icon: typeof LayoutGrid;
  title: string;
  path: string;
  text: string;
}[] = [
  {
    key: "list",
    icon: LayoutGrid,
    title: "فهرست دوره‌ها (کارت‌ها)",
    path: "/register",
    text: "دوره‌ها به‌صورت کارت نمایش داده می‌شوند — دسکتاپ/تبلت: همان کارت‌های صفحه‌ی اول؛ موبایل: لیست تک‌ستونی با تصویر، عنوان، ظرفیت و گروه سنی.",
  },
  {
    key: "course",
    icon: BookOpen,
    title: "صفحه‌ی تکی دوره",
    path: "/course/[id]",
    text: "با کلیک روی هر کارت باز می‌شود: تصویر، توضیحات، پیش‌نیازها، اطلاعات دوره و دکمه‌ی «ثبت‌نام در دوره».",
  },
  {
    key: "auth",
    icon: UserRoundCheck,
    title: "ورود / ثبت‌نام",
    path: "/enroll?course=…",
    text: "تایید شماره‌ی موبایل با کد پیامکی؛ شماره‌ی جدید → نام، نام خانوادگی و جنسیت. کاربری که از قبل وارد شده باشد این گام را نمی‌بیند.",
  },
  {
    key: "confirm",
    icon: ClipboardCheck,
    title: "تایید ثبت‌نام",
    path: "/enroll (تایید)",
    text: "دو سوال تک‌انتخابی: «چه کسی را در این دوره ثبت نام می کنید؟» (خودم / شخص دیگر با فیلدهای نام، نام خانوادگی، آقا/خانم، تاریخ تولد و نسبت) و «در کلاس از لپتاپ خودتان استفاده می‌کنید؟» (بله / خیر) — دوره‌های حضوری گروه‌دار: انتخاب گروه زمانی همین‌جاست.",
  },
  {
    key: "pay",
    icon: CreditCard,
    title: "تایید قوانین و پرداخت دوره",
    path: "/enroll (قوانین و پرداخت)",
    text: "متن قوانین با چک‌باکس اجباری پذیرش، سپس پرداخت نقدی/اقساطی، کد تخفیف، مبلغ قابل پرداخت و انتقال به درگاه.",
  },
];

/** سقف طول پیام قفل — هم‌ارز اعتبارسنجی سرور */
const LOCK_MESSAGE_MAX_LEN = 300;

/** گروه‌بندی فیلدهای متن در سه کارت: صفحه‌ی فهرست / صفحه‌ی پرداخت / قوانین */
function textGroup(key: string): "page" | "enroll" | "terms" {
  if (key.startsWith("enrollTerms")) return "terms";
  if (key.startsWith("enrollPage")) return "enroll";
  return "page";
}

/** برچسب کوتاه هر جایگاه در کارت متن‌های صفحه */
const PAGE_FIELD_LABELS: Record<string, string> = {
  "registerPage.badge": "نشان بالای فهرست دوره‌ها",
  "registerPage.title": "تیتر صفحه‌ی ثبت‌نام",
  "registerPage.description": "توضیح زیر تیتر",
};

const TERMS_FIELD_LABELS: Record<string, string> = {
  "enrollTerms.title": "تیتر کارت قوانین",
  "enrollTerms.body": "متن قوانین (هر خط یک ماده)",
};

const ENROLL_FIELD_LABELS: Record<string, string> = {
  "enrollPage.title": "تیتر",
  "enrollPage.description": "توضیح زیر تیتر",
};

export function RegisterPageModule() {
  const [state, setState] = useState<RegisterPageState | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingLock, setSavingLock] = useState(false);
  const [savingTexts, setSavingTexts] = useState<
    "page" | "enroll" | "terms" | null
  >(null);

  // — پیش‌نویس قفل —
  const [locked, setLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState("");

  // — پیش‌نویس متن‌ها — کلید → متن (خالی = پیش‌فرض) —
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  /**
   * اعمال وضعیت سرور روی پیش‌نویس‌ها — با scope فقط همان بخش به‌روز می‌شود
   * تا ذخیره‌ی یک کارت، ویرایش‌های ذخیره‌نشده‌ی کارت‌های دیگر را پاک نکند.
   */
  const apply = useCallback(
    (data: RegisterPageState, scope?: "lock" | "page" | "enroll" | "terms") => {
      setState(data);
      if (!scope || scope === "lock") {
        setLocked(data.locked);
        setLockMessage(data.lockMessage);
      }
      setDrafts((prev) => {
        const next: Record<string, string> = scope ? { ...prev } : {};
        for (const t of data.texts) {
          if (!scope || textGroup(t.key) === scope) {
            next[t.key] = t.text ?? "";
          }
        }
        return next;
      });
    },
    []
  );

  const load = useCallback(async () => {
    try {
      setLoading(true);
      apply(await apiFetch<RegisterPageState>("/api/admin/register-page"));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  /** تغییرات ذخیره‌نشده؟ (مقایسه‌ی پیش‌نویس با وضعیت سرور — به تفکیک گروه) */
  const lockDirty = state
    ? locked !== state.locked || lockMessage.trim() !== state.lockMessage
    : false;
  const isGroupDirty = useCallback(
    (group: "page" | "enroll" | "terms") =>
      state
        ? state.texts
            .filter((t) => textGroup(t.key) === group)
            .some((t) => (drafts[t.key] ?? "") !== (t.text ?? ""))
        : false,
    [state, drafts]
  );

  async function saveLock() {
    try {
      setSavingLock(true);
      const data = await apiFetch<RegisterPageState>(
        "/api/admin/register-page",
        {
          method: "PUT",
          body: JSON.stringify({ locked, lockMessage: lockMessage.trim() }),
        }
      );
      apply(data, "lock");
      toast.success(
        locked
          ? "صفحه‌ی ثبت‌نام قفل شد — پیام به بازدیدکنندگان نمایش داده می‌شود."
          : "قفل صفحه‌ی ثبت‌نام برداشته شد — فهرست دوره‌ها و ثبت‌نام فعال است."
      );
    } catch (error) {
      toastApiError(error);
    } finally {
      setSavingLock(false);
    }
  }

  async function saveTexts(group: "page" | "enroll" | "terms") {
    if (!state) return;
    try {
      setSavingTexts(group);
      const payload: Record<string, string> = {};
      for (const t of state.texts) {
        if (textGroup(t.key) === group) payload[t.key] = drafts[t.key] ?? "";
      }
      const data = await apiFetch<RegisterPageState>(
        "/api/admin/register-page",
        {
          method: "PUT",
          body: JSON.stringify({ texts: payload }),
        }
      );
      apply(data, group);
      toast.success(
        group === "terms"
          ? "متن قوانین ثبت‌نام ذخیره شد."
          : group === "enroll"
            ? "تیتر و توضیح صفحه‌ی پرداخت ذخیره شد."
            : "متن‌های صفحه‌ی ثبت‌نام ذخیره شد."
      );
    } catch (error) {
      toastApiError(error);
    } finally {
      setSavingTexts(null);
    }
  }

  function resetField(key: string) {
    setDrafts((d) => ({ ...d, [key]: "" }));
  }

  /** رندر یک فیلد متن — Input برای عناوین کوتاه، Textarea برای متن‌های بلند */
  function renderField(
    t: RegisterTextState,
    labelOverride?: string,
    hint?: string
  ) {
    const value = drafts[t.key] ?? "";
    const maxLen = siteTextMaxLen(t.key);
    const label = labelOverride ?? t.label;
    return (
      <div key={t.key} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor={`rp-${t.key}`}
            className="flex items-center gap-1.5 text-[0.8rem]"
          >
            {label}
            {/* نشان «سفارشی» وقتی متن پیش‌فرض تغییر کرده است */}
            {t.text !== null || value !== "" ? (
              <Badge
                variant="outline"
                className="h-4.5 rounded-full border-teal-500/40 bg-teal-500/10 px-1.5 text-[0.58rem] font-black text-teal-700 dark:text-teal-300"
              >
                {value === "" ? "پیش‌فرض" : "سفارشی"}
              </Badge>
            ) : null}
          </Label>
          <button
            type="button"
            onClick={() => resetField(t.key)}
            disabled={value === ""}
            title="بازگردانی به متن پیش‌فرض"
            aria-label={`بازگردانی ${label} به پیش‌فرض`}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[0.65rem] font-bold text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/5"
          >
            <RotateCcw className="size-3" />
            پیش‌فرض
          </button>
        </div>
        {t.key === "enrollTerms.body" ? (
          /* متن قوانین — ویرایشگر کلاسیک (هر ماده یک پاراگراف/خط) */
          <RichTextField
            id={`rp-${t.key}`}
            value={value}
            onChange={(v) => setDrafts((d) => ({ ...d, [t.key]: v }))}
            placeholder={t.default}
            minHeight={240}
            maxChars={maxLen}
          />
        ) : t.longText || t.key.endsWith("description") ? (
          <Textarea
            id={`rp-${t.key}`}
            dir="rtl"
            value={value}
            maxLength={maxLen}
            onChange={(e) =>
              setDrafts((d) => ({ ...d, [t.key]: e.target.value }))
            }
            placeholder={t.default}
            className="min-h-24 leading-7"
            rows={t.longText ? 10 : 4}
          />
        ) : (
          <Input
            id={`rp-${t.key}`}
            dir="rtl"
            value={value}
            maxLength={maxLen}
            onChange={(e) =>
              setDrafts((d) => ({ ...d, [t.key]: e.target.value }))
            }
            placeholder={t.default}
            className="leading-7"
          />
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-[0.65rem] leading-4 text-muted-foreground">
            {hint ?? "خالی = متن پیش‌فرض قطعه‌ی سایت."}
          </p>
          <span className="shrink-0 text-[0.65rem] tabular-nums text-muted-foreground">
            {value.length.toLocaleString("fa-IR")}/
            {maxLen.toLocaleString("fa-IR")}
          </span>
        </div>
      </div>
    );
  }

  const pageTexts = (state?.texts ?? []).filter(
    (t) => textGroup(t.key) === "page"
  );
  const enrollTexts = (state?.texts ?? []).filter(
    (t) => textGroup(t.key) === "enroll"
  );
  const termsTexts = (state?.texts ?? []).filter(
    (t) => textGroup(t.key) === "terms"
  );

  /* — پیش‌نمایش زنده‌ی سربرگ صفحه‌ی پرداخت (/enroll) — توکن {course} با نام
     دوره‌ی نمونه جایگزین می‌شود و همان افکت گرادیان قطعه را می‌گیرد */
  const sampleCourseName =
    state?.overview?.sampleCourseTitle || "دوره‌ی نمونه";
  const enrollTitlePreview =
    drafts["enrollPage.title"] ||
    enrollTexts.find((t) => t.key === "enrollPage.title")?.default ||
    "ثبت‌نام و پرداخت دوره‌ی {course}";
  const enrollDescriptionPreview =
    drafts["enrollPage.description"] ||
    enrollTexts.find((t) => t.key === "enrollPage.description")?.default ||
    "";

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="صفحه ثبت نام در دوره‌ها"
        description="مدیریت مسیر ثبت‌نام جدید: فهرست کارت‌های دوره (/register) → صفحه‌ی تکی دوره → ثبت‌نام و پرداخت (/enroll) — متن‌ها، قوانین و قفل صفحه"
      >
        <div className="flex flex-wrap items-center gap-2">
          {state?.overview?.sampleCourseTitle ? (
            <Button
              asChild
              variant="outline"
              className="h-10 rounded-xl px-4 text-sm font-bold"
            >
              <a
                href={`/enroll?course=${encodeURIComponent(state.overview.sampleCourseTitle)}`}
                target="_blank"
                rel="noreferrer"
              >
                <CreditCard className="size-4" />
                مشاهده‌ی صفحه‌ی پرداخت
              </a>
            </Button>
          ) : null}
          <Button
            asChild
            variant="outline"
            className="h-10 rounded-xl px-4 text-sm font-bold"
          >
            <a href="/register" target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" />
              مشاهده‌ی صفحه‌ی ثبت‌نام
            </a>
          </Button>
        </div>
      </ModuleHeader>

      {/* — حالت بارگذاری — */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : !state ? (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-6 text-sm font-bold text-red-700 dark:text-red-300">
          تنظیمات صفحه‌ی ثبت‌نام دریافت نشد — صفحه را دوباره بارگذاری کنید.
        </div>
      ) : (
        <>
          {/* — نوار وضعیت مسیر ثبت‌نام — */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-foreground/[0.08] bg-card/70 p-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2 text-[0.65rem] font-bold text-muted-foreground">
                <LayoutGrid className="size-3.5 text-teal-600 dark:text-teal-300" />
                دوره‌های فهرست (/register)
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-foreground">
                {(state.overview?.publishedCourses ?? 0).toLocaleString("fa-IR")}
                <span className="ms-2 text-[0.7rem] font-bold text-muted-foreground">
                  دوره
                </span>
              </p>
              <p className="mt-1 text-[0.65rem] leading-4 text-muted-foreground">
                {(state.overview?.fullCourses ?? 0).toLocaleString("fa-IR")} دوره با ظرفیت تکمیل
                (کارت آن قفل است)
              </p>
            </div>
            <div className="rounded-2xl border border-foreground/[0.08] bg-card/70 p-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2 text-[0.65rem] font-bold text-muted-foreground">
                <Wallet className="size-3.5 text-teal-600 dark:text-teal-300" />
                درگاه پرداخت آنلاین
              </div>
              <p className="mt-2 text-base font-black text-foreground">
                {state.overview?.payment.enabled
                  ? `فعال — ${GATEWAY_LABELS[state.overview.payment.gateway] ?? "درگاه"}`
                  : "غیرفعال"}
              </p>
              <p className="mt-1 text-[0.65rem] leading-4 text-muted-foreground">
                {state.overview?.payment.enabled
                  ? "پرداخت نقدی/اقساطی از درگاه؛ در ماژول «تنظیمات پرداخت» قابل تغییر است."
                  : "ثبت‌نام به‌صورت درخواست ثبت می‌شود و کارشناسان برای پرداخت تماس می‌گیرند."}
              </p>
            </div>
            <div className="rounded-2xl border border-foreground/[0.08] bg-card/70 p-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2 text-[0.65rem] font-bold text-muted-foreground">
                {locked ? (
                  <Lock className="size-3.5 text-amber-600 dark:text-amber-300" />
                ) : (
                  <LockOpen className="size-3.5 text-teal-600 dark:text-teal-300" />
                )}
                وضعیت صفحه‌ی ثبت‌نام
              </div>
              <p className="mt-2 text-base font-black text-foreground">
                {locked ? "قفل است" : "فعال"}
              </p>
              <p className="mt-1 text-[0.65rem] leading-4 text-muted-foreground">
                {locked
                  ? "فهرست دوره‌ها و صفحه‌ی پرداخت به پیام قفل هدایت می‌شوند."
                  : "کاربران می‌توانند دوره انتخاب و پرداخت کنند."}
              </p>
            </div>
            <div className="rounded-2xl border border-foreground/[0.08] bg-card/70 p-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2 text-[0.65rem] font-bold text-muted-foreground">
                <PhoneCall className="size-3.5 text-teal-600 dark:text-teal-300" />
                تماس پشتیبانی (منوی موبایل)
              </div>
              <p className="mt-2 truncate text-base font-black tabular-nums text-foreground" dir="rtl">
                {state.overview?.contactPhone
                  ? faDigits(state.overview.contactPhone)
                  : "ثبت نشده"}
              </p>
              <p className="mt-1 text-[0.65rem] leading-4 text-muted-foreground">
                {state.overview?.contactPhone
                  ? "با لمس دکمه‌ی مرکزی، همین شماره تماس مستقیم برقرار می‌شود — ویرایش از ماژول «تنظیمات منوی موبایل»."
                  : "از ماژول «تنظیمات منوی موبایل» شماره‌ی تماس را وارد کنید تا دکمه‌ی مرکزی منو نمایش داده شود."}
              </p>
            </div>
          </div>

          {/* — کارت مسیر ثبت‌نام — چهار گام — */}
          <Card className="border-foreground/[0.08] dark:border-white/[0.08]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-violet-500/25"
                  )}
                >
                  <Route className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    مسیر ثبت‌نام کاربر
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    کاربر از فهرست کارت‌ها وارد می‌شود، دوره را در صفحه‌ی تکی
                    می‌بیند، شماره‌ی خود را تایید می‌کند، مشخصات نام‌نویسی و
                    قوانین را تایید می‌کند و در پایان در همان صفحه‌ی /enroll
                    پرداخت را کامل می‌کند. متن‌ها و قوانین همین مسیر در کارت‌های
                    پایین مدیریت می‌شوند.
                  </p>
                </div>
              </div>

              <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                {FLOW_STEPS.map((step, i) => {
                  const StepIcon = step.icon;
                  return (
                    <li
                      key={step.key}
                      className="relative rounded-2xl border border-foreground/[0.07] bg-foreground/[0.025] p-4 dark:border-white/[0.07] dark:bg-white/[0.03]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-md shadow-teal-500/20 dark:from-teal-300 dark:to-emerald-400">
                          <StepIcon className="size-4.5" />
                        </span>
                        <span className="flex size-6 items-center justify-center rounded-full bg-foreground/[0.06] text-[0.65rem] font-black text-muted-foreground dark:bg-white/[0.08]">
                          {(i + 1).toLocaleString("fa-IR")}
                        </span>
                      </div>
                      <h4 className="mt-3 text-sm font-black text-foreground">
                        {step.title}
                      </h4>
                      <p className="mt-1.5 text-[0.7rem] leading-5 text-muted-foreground">
                        {step.text}
                      </p>
                      <p
                        dir="ltr"
                        className="mt-2 inline-block rounded-md bg-foreground/[0.05] px-2 py-0.5 font-mono text-[0.6rem] text-muted-foreground dark:bg-white/[0.06]"
                      >
                        {step.path}
                      </p>
                      {i < FLOW_STEPS.length - 1 ? (
                        <ChevronLeft className="absolute -left-3 top-1/2 hidden size-4 -translate-y-1/2 text-muted-foreground/60 xl:block" />
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>

          {/* — کارت قفل صفحه — */}
          <Card
            className={cn(
              "transition-colors",
              locked
                ? "border-amber-500/35 bg-amber-500/[0.05] dark:border-amber-400/30 dark:bg-amber-400/[0.05]"
                : "border-foreground/[0.08] dark:border-white/[0.08]"
            )}
          >
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-lg",
                      locked
                        ? "bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/25"
                        : `${tileGradient} shadow-teal-500/25`
                    )}
                  >
                    {locked ? (
                      <Lock className="size-5" />
                    ) : (
                      <LockOpen className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-black text-foreground">
                        قفل صفحه‌ی ثبت‌نام
                      </h3>
                      <Badge
                        variant="outline"
                        className={cn(
                          "h-5 rounded-full px-2 text-[0.6rem] font-black",
                          locked
                            ? "border-amber-500/45 bg-amber-500/10 text-amber-700 dark:border-amber-400/40 dark:text-amber-300"
                            : "border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/40 dark:text-emerald-300"
                        )}
                      >
                        {locked ? "قفل است" : "فعال"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      وقتی قفل باشد، به‌جای فهرست کارت‌های دوره، پیام زیر به
                      بازدیدکنندگان صفحه‌ی /register نمایش داده می‌شود و صفحه‌ی
                      «ثبت‌نام و پرداخت» هم به همین صفحه برمی‌گردد.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 sm:pe-1">
                  <Switch
                    checked={locked}
                    onCheckedChange={setLocked}
                    aria-label="قفل صفحه‌ی ثبت‌نام"
                  />
                  <span className="text-xs font-bold text-muted-foreground">
                    {locked ? "قفل" : "باز"}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="rp-lock-message"
                  className="flex items-center gap-1.5 text-[0.8rem]"
                >
                  پیام هنگام قفل بودن
                </Label>
                <Input
                  id="rp-lock-message"
                  dir="rtl"
                  value={lockMessage}
                  maxLength={LOCK_MESSAGE_MAX_LEN}
                  onChange={(e) => setLockMessage(e.target.value)}
                  placeholder="فعلا دوره جدیدی برای ثبت نام وجود ندارد"
                  className="leading-7"
                />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[0.65rem] leading-4 text-muted-foreground">
                    خالی = پیام پیش‌فرض «فعلا دوره جدیدی برای ثبت نام وجود
                    ندارد».
                  </p>
                  <span className="shrink-0 text-[0.65rem] tabular-nums text-muted-foreground">
                    {lockMessage.length.toLocaleString("fa-IR")}/
                    {LOCK_MESSAGE_MAX_LEN.toLocaleString("fa-IR")}
                  </span>
                </div>
              </div>

              {/* پیش‌نمایش پیام قفل — همان کارتی که کاربر می‌بیند */}
              {locked ? (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-500/25 bg-background/70 p-4 dark:border-amber-400/20">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/25">
                    <Lock className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[0.6rem] font-bold text-muted-foreground">
                      پیش‌نمایش پیام بازدیدکننده:
                    </p>
                    <p className="truncate text-sm font-black leading-6 text-foreground">
                      {lockMessage.trim() ||
                        "فعلا دوره جدیدی برای ثبت نام وجود ندارد"}
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
                <Button
                  variant="outline"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                  disabled={!lockDirty || savingLock}
                  onClick={() => void load()}
                >
                  لغو تغییرات
                </Button>
                <Button
                  className={cn("h-10 rounded-xl px-5 text-sm", btnGradient)}
                  disabled={!lockDirty || savingLock}
                  onClick={() => void saveLock()}
                >
                  {savingLock ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  ذخیره‌ی وضعیت قفل
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* — کارت متن‌های سربرگ صفحه — */}
          <Card className="border-foreground/[0.08] dark:border-white/[0.08]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-lg shadow-teal-500/25",
                    tileGradient
                  )}
                >
                  <Type className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    متن‌های سربرگ صفحه‌ی ثبت‌نام
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    نشان، تیتر و توضیح بالای فهرست کارت‌های دوره در صفحه‌ی
                    /register — همان متن‌هایی که با مداد روی سایت هم قابل
                    ویرایش‌اند. پیش‌نمایش زنده با تغییر فیلدها به‌روز می‌شود.
                  </p>
                </div>
              </div>

              {/* پیش‌نمایش زنده‌ی سربرگ — همان چیزی که بازدیدکننده بالای کارت‌ها می‌بیند */}
              <div className="relative overflow-hidden rounded-2xl border border-foreground/[0.07] bg-background p-6 text-center dark:border-white/[0.07]">
                <div className="pointer-events-none absolute -top-10 right-1/4 size-40 rounded-full bg-teal-500/[0.08] blur-3xl dark:bg-teal-400/[0.06]" />
                <span className="relative inline-flex items-center gap-2 rounded-full border border-foreground/[0.08] bg-foreground/[0.03] px-4 py-1.5 text-xs font-semibold text-teal-700 dark:border-white/[0.08] dark:text-teal-300">
                  <LayoutGrid className="size-3.5" />
                  {drafts["registerPage.badge"] ||
                    pageTexts.find((t) => t.key === "registerPage.badge")?.default ||
                    "ثبت‌نام در دوره‌ها"}
                </span>
                <p className="relative mt-3 text-xl font-black leading-8 text-foreground md:text-2xl">
                  {drafts["registerPage.title"] ||
                    pageTexts.find((t) => t.key === "registerPage.title")?.default ||
                    "دوره‌ی مورد نظر خود را انتخاب کنید"}
                </p>
                <p className="relative mx-auto mt-2 max-w-xl text-xs leading-6 text-muted-foreground md:text-sm md:leading-7">
                  {drafts["registerPage.description"] ||
                    pageTexts.find((t) => t.key === "registerPage.description")?.default ||
                    "روی هر دوره کلیک کنید تا توضیحات کامل، پیش‌نیازها، اطلاعات و دکمه‌ی ثبت‌نام همان دوره را ببینید."}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-2.5 py-1 text-[0.6rem] font-black text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                  پیش‌نمایش
                </span>
              </div>

              <div className="grid gap-5">
                {pageTexts.map((t) =>
                  renderField(t, PAGE_FIELD_LABELS[t.key])
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
                <Button
                  variant="outline"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                  disabled={!isGroupDirty("page") || savingTexts !== null}
                  onClick={() => void load()}
                >
                  لغو تغییرات
                </Button>
                <Button
                  className={cn("h-10 rounded-xl px-5 text-sm", btnGradient)}
                  disabled={!isGroupDirty("page") || savingTexts !== null}
                  onClick={() => void saveTexts("page")}
                >
                  {savingTexts === "page" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  ذخیره‌ی متن‌های صفحه
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* — کارت تیتر و توضیح صفحه‌ی «ثبت‌نام و پرداخت» — */}
          <Card className="border-foreground/[0.08] dark:border-white/[0.08]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-lg shadow-teal-500/25 dark:from-teal-300 dark:to-emerald-400 dark:text-teal-950"
                  )}
                >
                  <CreditCard className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    تیتر و توضیح صفحه‌ی «ثبت‌نام و پرداخت»
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    تیتر و توضیح بالای فرم مراحل ثبت‌نام در صفحه‌ی /enroll —
                    همان متن‌هایی که با مداد روی سایت هم قابل ویرایش‌اند. در
                    تیتر، به‌جای {ENROLL_TITLE_COURSE_TOKEN} نام دوره‌ی
                    انتخاب‌شده (با افکت گرادیان) نمایش داده می‌شود.
                  </p>
                </div>
              </div>

              {/* پیش‌نمایش زنده — همان سربرگی که بازدیدکننده بالای فرم /enroll می‌بیند */}
              <div className="relative overflow-hidden rounded-2xl border border-foreground/[0.07] bg-background p-6 dark:border-white/[0.07]">
                <div className="pointer-events-none absolute -top-10 right-1/4 size-40 rounded-full bg-teal-500/[0.08] blur-3xl dark:bg-teal-400/[0.06]" />
                <p className="relative text-[0.6rem] font-bold text-muted-foreground">
                  پیش‌نمایش سربرگ /enroll — نمونه با دوره‌ی «{sampleCourseName}»:
                </p>
                <p className="relative mt-2 text-xl font-black leading-[1.35] tracking-tight text-foreground md:text-2xl">
                  {enrollTitlePreview
                    .split(ENROLL_TITLE_COURSE_TOKEN)
                    .map((part, i) => (
                      <span key={i}>
                        {i > 0 ? (
                          <span className="text-gradient">
                            {sampleCourseName}
                          </span>
                        ) : null}
                        {part}
                      </span>
                    ))}
                </p>
                <p className="relative mt-2 max-w-2xl text-xs leading-6 text-muted-foreground md:text-sm md:leading-7">
                  {enrollDescriptionPreview}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-2.5 py-1 text-[0.6rem] font-black text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                  پیش‌نمایش
                </span>
              </div>

              <div className="grid gap-5">
                {enrollTexts.map((t) =>
                  renderField(
                    t,
                    ENROLL_FIELD_LABELS[t.key],
                    t.key === "enrollPage.title"
                      ? "به‌جای {course} نام دوره‌ی انتخاب‌شده نمایش داده می‌شود — خالی = پیش‌فرض قطعه."
                      : undefined
                  )
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
                <Button
                  variant="outline"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                  disabled={!isGroupDirty("enroll") || savingTexts !== null}
                  onClick={() => void load()}
                >
                  لغو تغییرات
                </Button>
                <Button
                  className={cn("h-10 rounded-xl px-5 text-sm", btnGradient)}
                  disabled={!isGroupDirty("enroll") || savingTexts !== null}
                  onClick={() => void saveTexts("enroll")}
                >
                  {savingTexts === "enroll" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  ذخیره‌ی تیتر و توضیح
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* — کارت متن قوانین ثبت‌نام — */}
          <Card className="border-foreground/[0.08] dark:border-white/[0.08]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-violet-500/25"
                  )}
                >
                  <ScrollText className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    متن قوانین ثبت‌نام
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    کارت «قوانین و مقررات» در صفحه‌ی «ثبت‌نام و پرداخت»
                    (/enroll) پیش از ثبت نهایی — و در فرم ثبت‌نام صفحه‌ی اول —
                    نمایش داده می‌شود؛ هر خط از متن قوانین یک ماده محسوب می‌شود.
                  </p>
                </div>
              </div>

              <div className="grid gap-5">
                {termsTexts.map((t) =>
                  renderField(t, TERMS_FIELD_LABELS[t.key])
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-foreground/[0.07] pt-4 dark:border-white/[0.07]">
                <Button
                  variant="outline"
                  className="h-10 rounded-xl px-4 text-sm font-bold"
                  disabled={!isGroupDirty("terms") || savingTexts !== null}
                  onClick={() => void load()}
                >
                  لغو تغییرات
                </Button>
                <Button
                  className={cn("h-10 rounded-xl px-5 text-sm", btnGradient)}
                  disabled={!isGroupDirty("terms") || savingTexts !== null}
                  onClick={() => void saveTexts("terms")}
                >
                  {savingTexts === "terms" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  ذخیره‌ی متن قوانین
                </Button>
              </div>

              <p className="flex items-center gap-1.5 text-[0.65rem] leading-5 text-muted-foreground">
                <ShieldCheck className="size-3.5 shrink-0" />
                متن‌ها بلافاصله پس از ذخیره اعمال می‌شوند: سربرگ در /register،
                تیتر و توضیح و قوانین در صفحه‌ی پرداخت (/enroll) و فرم صفحه‌ی اول.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
