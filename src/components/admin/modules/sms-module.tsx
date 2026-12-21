"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  MessageSquare,
  PlugZap,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  Send,
  ShieldAlert,
  Timer,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { ApiError, apiFetch, toastApiError } from "@/components/admin/api";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import { btnGradient, tileGradient } from "@/components/admin/shared/styles";
import type { SmsLog, SmsSettings } from "@/components/admin/types";
import { faDate, faDigits, faTime } from "@/lib/fa";

/* ------------------------------------------------------------------ */
/*  ثابت‌ها و انواع محلی                                               */
/* ------------------------------------------------------------------ */

const MAX_SMS_CHARS = 450;

/** پیش‌نویس تنظیمات پیامک (همه‌چیز رشته؛ هنگام ذخیره فقط تغییرات ارسال می‌شود) */
interface SmsDraft {
  provider: string;
  username: string;
  password: string;
  apiKey: string;
  consoleApiKey: string;
  fromNumber: string;
  otpBodyId: string;
  signature: string;
}

function toDraft(s: SmsSettings): SmsDraft {
  return {
    provider: s.provider,
    username: s.username,
    password: s.password,
    apiKey: s.apiKey,
    consoleApiKey: s.consoleApiKey,
    fromNumber: s.fromNumber,
    otpBodyId: s.otpBodyId,
    signature: s.signature,
  };
}

const PROVIDER_LABELS: Record<string, string> = {
  none: "غیرفعال (حالت نمایشی)",
  rest: "وب‌سرویس REST (پیشنهادی)",
  console: "کنسول ملی پیامک",
};

/** پاسخ POST /api/admin/sms-test */
interface SmsTestResponse {
  ok: boolean;
  delivered: boolean;
  provider: string;
  recId?: string;
  response: string;
  error?: string;
}

/** پاسخ POST /api/admin/sms-send */
interface SmsSendResponse {
  ok: boolean;
  sent: number;
  failed: number;
}

/** پاسخ GET /api/admin/sms-logs */
interface SmsLogsResponse {
  logs: SmsLog[];
  total: number;
  page: number;
  pageCount: number;
  /** خلاصه‌ی شمارشی ارسال‌ها (موفق/ناموفق — بدون افشای کد) */
  summary?: {
    totalSent: number;
    totalFailed: number;
    todaySent: number;
    todayFailed: number;
    otpSent: number;
    otpFailed: number;
  };
}

/** انواع پیامک (kind) */
const SMS_KINDS: Record<string, { label: string; badge: string }> = {
  manual: {
    label: "دستی",
    badge:
      "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300",
  },
  otp: {
    label: "کد تایید",
    badge:
      "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300",
  },
  test: {
    label: "آزمایشی",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
  system: {
    label: "سیستمی",
    badge:
      "border-foreground/15 bg-foreground/5 text-muted-foreground",
  },
};

/** سرویس ارسال (provider) */
const SMS_PROVIDER_LABELS: Record<string, string> = {
  rest: "وب‌سرویس",
  console: "کنسول",
  none: "—",
};

/** وضعیت ارسال */
const SMS_STATUS: Record<string, { label: string; badge: string }> = {
  sent: {
    label: "ارسال‌شده",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  failed: {
    label: "ناموفق",
    badge:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300",
  },
  pending: {
    label: "در انتظار",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
};

/** کوتاه‌کردن متن با نشان ادامه */
function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

/* ------------------------------------------------------------------ */
/*  تب ۱ — تنظیمات اتصال (ملی پیامک)                                   */
/* ------------------------------------------------------------------ */

function SettingsTab() {
  const [settings, setSettings] = useState<SmsSettings | null>(null);
  const [draft, setDraft] = useState<SmsDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  /* — تست اتصال — */
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<SmsTestResponse | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<{ settings: SmsSettings }>(
        "/api/admin/sms-settings"
      );
      setSettings(data.settings);
      setDraft(toDraft(data.settings));
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const set = (patch: Partial<SmsDraft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));

  /** ذخیره — فقط فیلدهای تغییریافته ارسال می‌شوند */
  async function save() {
    if (!draft || !settings) return;
    const original = toDraft(settings);

    const next = draft.provider;
    if (next !== "none" && !/^\d{8,15}$/.test(draft.fromNumber.trim())) {
      toast.error("شماره‌ی خط فرستنده باید ۸ تا ۱۵ رقم باشد.");
      return;
    }
    if (
      next === "rest" &&
      !(
        draft.username.trim() &&
        (draft.password.trim() || draft.apiKey.trim())
      )
    ) {
      toast.error(
        "برای وب‌سرویس REST، نام کاربری و رمز عبور (یا کلید API) الزامی است."
      );
      return;
    }
    if (next === "console" && !draft.consoleApiKey.trim()) {
      toast.error("برای کنسول ملی پیامک، کلید API کنسول الزامی است.");
      return;
    }

    const payload: Record<string, string> = {};
    for (const key of Object.keys(original) as (keyof SmsDraft)[]) {
      if (draft[key] !== original[key]) payload[key] = draft[key].trim();
    }
    if (Object.keys(payload).length === 0) {
      toast.info("تغییری برای ذخیره وجود ندارد.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/admin/sms-settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      toast.success("تنظیمات پیامکی ذخیره شد");
      await fetchSettings();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  /** ارسال پیامک آزمایشی */
  async function runTest() {
    const phone = testPhone.replace(/[\s-]/g, "");
    if (!/^09\d{9}$/.test(phone)) {
      toast.error("شماره موبایل معتبر نیست (مثال: 09123456789).");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch<SmsTestResponse>("/api/admin/sms-test", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setTestResult(res);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        toast.warning(error.message);
      } else {
        toastApiError(error);
      }
    } finally {
      setTesting(false);
    }
  }

  if (loading || !draft) {
    return (
      <div className="glass flex items-center gap-3 rounded-2xl p-5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-teal-600" />
        در حال دریافت تنظیمات پیامک...
      </div>
    );
  }

  const connected = settings && settings.provider !== "none";

  return (
    <div className="space-y-6">
      {/* — وضعیت فعلی اتصال — */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.65rem] font-black text-muted-foreground">
          وضعیت:
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
            connected
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300"
          )}
        >
          {connected ? (
            <PlugZap className="size-3.5" />
          ) : (
            <XCircle className="size-3.5" />
          )}
          {connected
            ? `متصل: ${settings?.provider === "rest" ? "وب‌سرویس REST" : "کنسول ملی پیامک"}`
            : "عدم اتصال (حالت نمایشی)"}
        </span>
        {settings ? (
          <span className="text-[0.65rem] font-medium text-muted-foreground">
            آخرین ذخیره: {faDate(settings.updatedAt)}
          </span>
        ) : null}
      </div>

      {/* — راهنمای اتصال — */}
      <section className="glass space-y-3 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tileGradient} shadow-lg shadow-teal-500/20`}
          >
            <Info className="size-5 text-white" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-foreground">
              راهنمای اتصال به ملی پیامک
            </h3>
            <p className="text-xs text-muted-foreground">
              مراحل دریافت کلید و راه‌اندازی وب‌سرویس
            </p>
          </div>
        </div>
        <ol className="space-y-1.5 pr-1 text-xs leading-6 text-muted-foreground">
          <li>
            ۱) روش «وب‌سرویس REST»: در پنل ملی پیامک (payamak-panel.com) وارد
            بخش «تنظیمات وب‌سرویس» شوید؛ نام کاربری پنل + رمز عبور یا «کلید
            API» مخصوص وب‌سرویس را وارد کنید (طبق مستندات رسمی، کلید API
            جایگزین رمز عبور می‌شود).
          </li>
          <li>
            ۲) روش «کنسول ملی پیامک»: در کنسول
            (console.melipayamak.com) وارد «حساب کاربری» شوید و توکن را
            دریافت کنید؛ سپس توکن را در فیلد کلید کنسول وارد کنید.
          </li>
          <li>
            ۳) شماره‌ی خط فرستنده را از بخش خطوط پنل کپی کنید (مثال:{" "}
            <span dir="ltr" className="font-bold tabular-nums">
              5000404611
            </span>
            ).
          </li>
          <li>
            ۴) برای OTP خدماتی (ارسال به لیست سیاه مخابرات)، شناسه‌ی پترن
            (BodyId) تاییدشده‌ی خود را وارد کنید؛ اگر خالی بماند، OTP با
            متد رسمی SendOTP (REST) یا ارسال ساده (کنسول) فرستاده می‌شود.
          </li>
        </ol>
        <p className="rounded-xl border border-foreground/[0.07] bg-foreground/[0.02] px-3.5 py-2.5 text-[0.65rem] font-semibold leading-5 text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
          مستندات رسمی وب‌سرویس REST:{" "}
          <span dir="ltr" className="font-bold">
            docs.payamak-panel.com
          </span>{" "}
          — مستندات کنسول پس از ورود در
          <span dir="ltr" className="font-bold">
            {" "}console.melipayamak.com
          </span>{" "}
          قابل مشاهده است.
        </p>
      </section>

      {/* — فرم تنظیمات — */}
      <section className="glass space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tileGradient} shadow-lg shadow-teal-500/20`}
          >
            <PlugZap className="size-5 text-white" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-foreground">
              تنظیمات اتصال
            </h3>
            <p className="text-xs text-muted-foreground">
              روش اتصال و کلیدهای ملی پیامک — پس از ذخیره، اتصال را تست کنید
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-black text-foreground/90">
            روش اتصال
          </Label>
          <Select
            value={draft.provider}
            onValueChange={(v) => {
              if (v === "") return;
              set({ provider: v });
            }}
            dir="rtl"
          >
            <SelectTrigger className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]">
              <span className="truncate">
                {PROVIDER_LABELS[draft.provider] ?? "روش اتصال را انتخاب کنید"}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">غیرفعال (حالت نمایشی)</SelectItem>
              <SelectItem value="rest">وب‌سرویس REST (پیشنهادی)</SelectItem>
              <SelectItem value="console">کنسول ملی پیامک</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {draft.provider === "rest" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sms-username" className="text-xs font-black text-foreground/90">
                نام کاربری پنل
              </Label>
              <Input
                id="sms-username"
                value={draft.username}
                onChange={(e) => set({ username: e.target.value.trim() })}
                dir="ltr"
                placeholder="username"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sms-password" className="text-xs font-black text-foreground/90">
                رمز عبور پنل (یا کلید API وب‌سرویس)
              </Label>
              <Input
                id="sms-password"
                type="password"
                value={draft.password}
                onChange={(e) => set({ password: e.target.value })}
                dir="ltr"
                placeholder="••••••••"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
              <p className="text-[0.65rem] leading-5 text-muted-foreground">
                طبق مستندات رسمی، رمز عبور پنل یا «کلید API» تولیدشده در بخش
                تنظیمات وب‌سرویس — اگر حساب شما کلید API دارد، استفاده از همان
                کلید الزامی است.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sms-api-key" className="text-xs font-black text-foreground/90">
                کلید API (اختیاری — جایگزین رمز عبور)
              </Label>
              <Input
                id="sms-api-key"
                type="password"
                value={draft.apiKey}
                onChange={(e) => set({ apiKey: e.target.value.trim() })}
                dir="ltr"
                placeholder="••••••••"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
              <p className="text-[0.65rem] leading-5 text-muted-foreground">
                پنل ملی پیامک ← تنظیمات وب‌سرویس ← کلید API — نام کاربری همچنان
                لازم است؛ این کلید فقط جایگزین رمز عبور می‌شود.
              </p>
            </div>
          </div>
        )}

        {draft.provider === "console" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sms-console-key" className="text-xs font-black text-foreground/90">
                کلید API کنسول
              </Label>
              <Input
                id="sms-console-key"
                type="password"
                value={draft.consoleApiKey}
                onChange={(e) => set({ consoleApiKey: e.target.value.trim() })}
                dir="ltr"
                placeholder="••••••••"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
              <p className="text-[0.65rem] leading-5 text-muted-foreground">
                console.melipayamak.com ← حساب کاربری ← توکن/API Key
              </p>
            </div>
          </div>
        )}

        {draft.provider !== "none" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sms-from" className="text-xs font-black text-foreground/90">
                شماره‌ی خط فرستنده
              </Label>
              <Input
                id="sms-from"
                value={draft.fromNumber}
                onChange={(e) => set({ fromNumber: e.target.value.replace(/[^\d]/g, "") })}
                inputMode="numeric"
                dir="ltr"
                placeholder="5000404611"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
            </div>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sms-otp" className="text-xs font-black text-foreground/90">
              شناسه‌ی پترن OTP — BodyId (اختیاری)
            </Label>
            <Input
              id="sms-otp"
              value={draft.otpBodyId}
              onChange={(e) => set({ otpBodyId: e.target.value.replace(/[^\d]/g, "") })}
              inputMode="numeric"
              dir="ltr"
              placeholder="12345"
              className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sms-signature" className="text-xs font-black text-foreground/90">
              امضای پیامک‌ها (اختیاری)
            </Label>
            <Input
              id="sms-signature"
              value={draft.signature}
              onChange={(e) => set({ signature: e.target.value })}
              placeholder="مثلاً: آکادمی آوید"
              className="h-11 rounded-xl bg-foreground/[0.03] dark:bg-white/[0.04]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end">
          <Button
            onClick={save}
            disabled={saving}
            className={`h-10 rounded-xl px-6 text-xs ${btnGradient}`}
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                در حال ذخیره...
              </>
            ) : (
              <>
                <Save className="size-4" />
                ذخیره‌ی تنظیمات
              </>
            )}
          </Button>
        </div>
      </section>

      {/* — تست اتصال — */}
      <section className="glass space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tileGradient} shadow-lg shadow-teal-500/20`}
          >
            <Send className="size-5 text-white" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-foreground">تست اتصال</h3>
            <p className="text-xs text-muted-foreground">
              یک پیامک آزمایشی به شماره‌ی خودتان ارسال کنید تا از اتصال مطمئن
              شوید.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            inputMode="tel"
            dir="ltr"
            placeholder="09123456789"
            aria-label="شماره موبایل برای تست"
            className="h-11 flex-1 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
          />
          <Button
            onClick={runTest}
            disabled={testing}
            className={`h-11 rounded-xl px-6 text-xs ${btnGradient}`}
          >
            {testing ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                در حال ارسال...
              </>
            ) : (
              <>
                <Send className="size-4" />
                ارسال پیامک آزمایشی
              </>
            )}
          </Button>
        </div>

        {testResult ? (
          <div className="space-y-3 rounded-xl border border-foreground/[0.07] bg-foreground/[0.02] p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-center gap-2">
              {testResult.delivered ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
                    SMS_STATUS.sent.badge
                  )}
                >
                  <CheckCircle2 className="size-3.5" />
                  پیامک تحویل شد
                </span>
              ) : (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
                    SMS_STATUS.failed.badge
                  )}
                >
                  <XCircle className="size-3.5" />
                  پیامک تحویل نشد
                </span>
              )}
              {testResult.recId ? (
                <span className="text-xs font-bold tabular-nums text-muted-foreground">
                  شناسه‌ی رسالت: {faDigits(testResult.recId)}
                </span>
              ) : null}
            </div>

            {testResult.error ? (
              <p className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs font-semibold leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-300">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {testResult.error}
              </p>
            ) : null}

            {testResult.response ? (
              <div className="space-y-1.5">
                <p className="text-[0.65rem] font-black text-muted-foreground">
                  پاسخ سرویس:
                </p>
                <pre
                  dir="ltr"
                  className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-2 text-left font-mono text-[0.65rem] leading-5 text-foreground"
                >
                  {testResult.response}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  تب ۲ — ارسال پیامک                                                 */
/* ------------------------------------------------------------------ */

function SendTab() {
  const [targets, setTargets] = useState<"one" | "all-users">("one");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    const bodyText = text.trim();
    if (bodyText.length < 2) {
      toast.error("متن پیامک باید دست‌کم ۲ نویسه باشد.");
      return;
    }

    const body: Record<string, unknown> = { text: bodyText, targets };
    if (targets === "one") {
      const cleaned = phone.replace(/[\s-]/g, "");
      if (!/^09\d{9}$/.test(cleaned)) {
        toast.error("شماره موبایل معتبر نیست (مثال: 09123456789).");
        return;
      }
      body.phone = cleaned;
    }

    setSending(true);
    try {
      const res = await apiFetch<SmsSendResponse>("/api/admin/sms-send", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const message = `${faDigits(res.sent)} پیامک ارسال شد${
        res.failed ? ` — ${faDigits(res.failed)} ناموفق` : ""
      }`;
      if (res.sent === 0 && res.failed > 0) toast.error(message);
      else toast.success(message);
      setText("");
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        toast.warning(error.message);
      } else {
        toastApiError(error);
      }
    } finally {
      setSending(false);
    }
  }

  const counterClass =
    text.length > MAX_SMS_CHARS - 50
      ? "text-amber-600 dark:text-amber-300"
      : "text-muted-foreground";

  return (
    <div className="space-y-6">
      <section className="glass space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tileGradient} shadow-lg shadow-teal-500/20`}
          >
            <MessageSquare className="size-5 text-white" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-foreground">
              ارسال پیامک دستی
            </h3>
            <p className="text-xs text-muted-foreground">
              ارسال متن دلخواه به یک شماره یا همه‌ی کاربران فعال سایت
            </p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-black text-foreground/90">
              گیرندگان
            </Label>
            <Select
              value={targets}
              onValueChange={(v) => {
                if (v === "") return;
                setTargets(v as "one" | "all-users");
              }}
              dir="rtl"
            >
              <SelectTrigger className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="one">یک شماره مشخص</SelectItem>
                <SelectItem value="all-users">همه‌ی کاربران فعال</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {targets === "one" ? (
            <div className="space-y-2">
              <Label htmlFor="send-phone" className="text-xs font-black text-foreground/90">
                شماره موبایل گیرنده
              </Label>
              <Input
                id="send-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                dir="ltr"
                placeholder="09123456789"
                className="h-11 rounded-xl bg-foreground/[0.03] text-left dark:bg-white/[0.04]"
              />
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="send-text" className="text-xs font-black text-foreground/90">
            متن پیامک
          </Label>
          <Textarea
            id="send-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_SMS_CHARS}
            rows={5}
            placeholder="متن پیامک خود را بنویسید..."
            aria-describedby="send-counter"
            className="rounded-xl bg-foreground/[0.03] text-sm leading-7 dark:bg-white/[0.04]"
          />
          <p
            id="send-counter"
            dir="ltr"
            className={cn(
              "text-left text-[0.65rem] font-bold tabular-nums",
              counterClass
            )}
          >
            {faDigits(text.length)}/{faDigits(MAX_SMS_CHARS)}
          </p>
        </div>

        <div className="flex items-center justify-end">
          <Button
            onClick={send}
            disabled={sending}
            className={`h-10 rounded-xl px-6 text-xs ${btnGradient}`}
          >
            {sending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                در حال ارسال...
              </>
            ) : (
              <>
                <Send className="size-4" />
                ارسال پیامک
              </>
            )}
          </Button>
        </div>
      </section>

      <p className="flex items-start gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-[0.7rem] font-semibold leading-6 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300">
        <Users className="mt-0.5 size-4 shrink-0" />
        ارسال به همه‌ی کاربران، حداکثر ۵۰۰ شماره‌ی فعال را در بر می‌گیرد.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  تب ۳ — گزارش ارسال                                                 */
/* ------------------------------------------------------------------ */

function LogsTab() {
  const [logs, setLogs] = useState<SmsLog[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<SmsLogsResponse["summary"] | null>(null);

  const [kind, setKind] = useState("all");
  const [phone, setPhone] = useState("");
  const [phoneQuery, setPhoneQuery] = useState("");

  /* — جست‌وجوی شماره با تأخیر — */
  useEffect(() => {
    const t = setTimeout(() => {
      setPhoneQuery(phone.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [phone]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page) });
      if (kind !== "all") params.set("kind", kind);
      if (phoneQuery) params.set("phone", phoneQuery);
      const data = await apiFetch<SmsLogsResponse>(
        `/api/admin/sms-logs?${params.toString()}`
      );
      setLogs(data.logs);
      setTotal(data.total);
      setPageCount(data.pageCount);
      setSummary(data.summary ?? null);
      if (data.logs.length === 0 && data.page > data.pageCount) {
        setPage(data.pageCount);
      }
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, [page, kind, phoneQuery]);

  useEffect(() => {
    load();
  }, [load]);

  function changeKind(next: string) {
    setKind(next);
    setPage(1);
  }

  const showSkeleton = loading && !logs;
  const showEmpty = !showSkeleton && logs !== null && logs.length === 0;

  return (
    <div className="space-y-6">
      {/* — خلاصه‌ی ارسال‌ها (موفق/ناموفق — بدون افشای کد) — */}
      {summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: "مجموع موفق",
              value: summary.totalSent,
              cls: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/[0.06] dark:text-emerald-300",
            },
            {
              label: "مجموع ناموفق",
              value: summary.totalFailed,
              cls: "border-red-500/25 bg-red-500/[0.07] text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.06] dark:text-red-300",
            },
            {
              label: "امروز موفق",
              value: summary.todaySent,
              cls: "border-teal-500/25 bg-teal-500/[0.07] text-teal-700 dark:border-teal-400/20 dark:bg-teal-400/[0.06] dark:text-teal-300",
            },
            {
              label: "امروز ناموفق",
              value: summary.todayFailed,
              cls: "border-amber-500/25 bg-amber-500/[0.07] text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/[0.06] dark:text-amber-300",
            },
            {
              label: "کد تایید موفق",
              value: summary.otpSent,
              cls: "border-violet-500/25 bg-violet-500/[0.07] text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/[0.06] dark:text-violet-300",
            },
            {
              label: "کد تایید ناموفق",
              value: summary.otpFailed,
              cls: "border-foreground/15 bg-foreground/[0.04] text-muted-foreground",
            },
          ].map((item) => (
            <div
              key={item.label}
              className={`rounded-2xl border p-3.5 text-center ${item.cls}`}
            >
              <p className="text-lg font-black tabular-nums">
                {faDigits(item.value)}
              </p>
              <p className="mt-0.5 text-[0.65rem] font-bold">{item.label}</p>
            </div>
          ))}
        </div>
      ) : null}

      {/* — فیلترها — */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="جستجوی شماره موبایل..."
            aria-label="جستجوی شماره در گزارش"
            inputMode="tel"
            dir="ltr"
            className="h-11 rounded-xl bg-foreground/[0.03] pr-10 text-left text-sm dark:bg-white/[0.04]"
          />
        </div>
        <Select
          value={kind}
          onValueChange={(v) => {
            if (v === "") return;
            changeKind(v);
          }}
          dir="rtl"
        >
          <SelectTrigger
            aria-label="فیلتر نوع پیامک"
            className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm sm:w-44 dark:bg-white/[0.04]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه‌ی انواع</SelectItem>
            <SelectItem value="manual">دستی</SelectItem>
            <SelectItem value="otp">کد تایید</SelectItem>
            <SelectItem value="test">آزمایشی</SelectItem>
            <SelectItem value="system">سیستمی</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          onClick={() => load()}
          disabled={loading}
          aria-label="به‌روزرسانی گزارش"
          title="به‌روزرسانی"
          className="h-11 rounded-xl px-4 font-bold"
        >
          <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          <span className="sm:hidden">به‌روزرسانی</span>
        </Button>
      </div>

      {showSkeleton ? (
        <>
          <div className="hidden md:block">
            <TableSkeleton rows={6} cols={8} />
          </div>
          <div className="space-y-3 md:hidden" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass h-32 animate-pulse rounded-2xl" />
            ))}
          </div>
        </>
      ) : showEmpty ? (
        <EmptyState
          icon={MessageSquare}
          title="پیامکی ارسال نشده است"
          description={
            phoneQuery || kind !== "all"
              ? "با این فیلتر پیامکی ثبت نشده؛ فیلتر دیگری را امتحان کنید."
              : "هنوز از پنل پیامکی ارسالی ثبت نشده است."
          }
        />
      ) : logs ? (
        <>
          {/* — جدول دسکتاپ — */}
          <div className="glass hidden overflow-hidden rounded-2xl md:block">
            <div className="max-h-[70vh] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>تاریخ</TableHead>
                    <TableHead>شماره</TableHead>
                    <TableHead>نوع</TableHead>
                    <TableHead>سرویس</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead>شناسه رسالت</TableHead>
                    <TableHead>متن</TableHead>
                    <TableHead>پاسخ سرویس</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => {
                    const kindMeta =
                      log.kind in SMS_KINDS ? SMS_KINDS[log.kind] : null;
                    const statusMeta =
                      log.status in SMS_STATUS ? SMS_STATUS[log.status] : null;
                    return (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap">
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            {faDate(log.createdAt)}
                          </span>
                          <span className="mt-0.5 block text-[0.6rem] font-semibold tabular-nums text-muted-foreground">
                            {faTime(log.createdAt)}
                          </span>
                        </TableCell>
                        <TableCell dir="ltr" className="text-left">
                          <span className="text-xs font-semibold tabular-nums text-foreground">
                            {faDigits(log.phone)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {kindMeta ? (
                            <span
                              className={cn(
                                "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.65rem] font-bold",
                                kindMeta.badge
                              )}
                            >
                              {kindMeta.label}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/50">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {SMS_PROVIDER_LABELS[log.provider] ?? "—"}
                        </TableCell>
                        <TableCell>
                          {statusMeta ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.65rem] font-bold",
                                statusMeta.badge
                              )}
                            >
                              {log.status === "sent" ? (
                                <CheckCircle2 className="size-3" />
                              ) : log.status === "failed" ? (
                                <XCircle className="size-3" />
                              ) : null}
                              {statusMeta.label}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/50">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell dir="ltr" className="text-left">
                          {log.recId ? (
                            <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                              {faDigits(log.recId)}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/50">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-44">
                          <span
                            className="block truncate text-xs text-muted-foreground"
                            title={log.text}
                          >
                            {truncate(log.text, 60)}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-44">
                          <span
                            dir="ltr"
                            className="block truncate text-left font-mono text-[0.6rem] text-muted-foreground"
                            title={log.response}
                          >
                            {log.response ? truncate(log.response, 80) : "—"}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* — کارت‌های موبایل — */}
          <div className="space-y-3 md:hidden">
            {logs.map((log) => {
              const kindMeta =
                log.kind in SMS_KINDS ? SMS_KINDS[log.kind] : null;
              const statusMeta =
                log.status in SMS_STATUS ? SMS_STATUS[log.status] : null;
              return (
                <article key={log.id} className="glass space-y-3 rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p dir="ltr" className="text-left text-sm font-bold tabular-nums text-foreground">
                        {faDigits(log.phone)}
                      </p>
                      <p className="mt-0.5 text-[0.65rem] font-semibold tabular-nums text-muted-foreground">
                        {faDate(log.createdAt)} — {faTime(log.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      {statusMeta ? (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.6rem] font-bold",
                            statusMeta.badge
                          )}
                        >
                          {log.status === "sent" ? (
                            <CheckCircle2 className="size-3" />
                          ) : log.status === "failed" ? (
                            <XCircle className="size-3" />
                          ) : null}
                          {statusMeta.label}
                        </span>
                      ) : null}
                      {kindMeta ? (
                        <span
                          className={cn(
                            "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.6rem] font-bold",
                            kindMeta.badge
                          )}
                        >
                          {kindMeta.label}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <p className="rounded-xl bg-foreground/[0.04] px-3 py-2 text-xs leading-6 text-foreground/80">
                    {truncate(log.text, 120)}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.65rem] font-semibold text-muted-foreground">
                    <span>سرویس: {SMS_PROVIDER_LABELS[log.provider] ?? "—"}</span>
                    {log.recId ? (
                      <span className="tabular-nums">
                        شناسه رسالت: {faDigits(log.recId)}
                      </span>
                    ) : null}
                  </div>

                  {log.response ? (
                    <p
                      dir="ltr"
                      className="truncate rounded-lg bg-muted p-2 text-left font-mono text-[0.6rem] leading-5 text-muted-foreground"
                      title={log.response}
                    >
                      {truncate(log.response, 80)}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>

          {/* — صفحه‌بندی — */}
          {pageCount > 1 && (
            <nav
              aria-label="صفحه‌بندی گزارش پیامک"
              className="flex items-center justify-between gap-3"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-10 rounded-xl px-5 text-xs font-bold"
              >
                <ChevronRight className="size-4" />
                قبلی
              </Button>
              <span className="text-xs font-bold tabular-nums text-muted-foreground">
                صفحه‌ی {faDigits(page)} از {faDigits(pageCount)} — {faDigits(total)}{" "}
                پیامک
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                className="h-10 rounded-xl px-5 text-xs font-bold"
              >
                بعدی
                <ChevronLeft className="size-4" />
              </Button>
            </nav>
          )}
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  تب ۴ — محدودیت‌های نرخ و امنیت OTP                                  */
/* ------------------------------------------------------------------ */

/** ردیف محدودیت فعال (پاسخ GET /api/admin/sms-limits) */
interface ActiveLimitRow {
  key: string;
  label: string;
  subject: string;
  scope: "phone" | "ip" | "user";
  count: number;
  max: number;
  remainingSec: number;
  reason: string;
}

/** سیاست‌های مؤثر فعلی (قابل تنظیم) */
interface OtpPoliciesInfo {
  otpMaxPerPhone: number;
  otpMaxPerIp: number;
  otpResendSec: number;
  otpVerifyMaxPerPhone: number;
  otpVerifyMaxPerIp: number;
  otpRawMaxPerIp: number;
}

/** پاسخ GET /api/admin/sms-limits */
interface SmsLimitsResponse {
  limits: ActiveLimitRow[];
  policies: OtpPoliciesInfo;
  adminLimits: { loginPerUser: number; loginPerIp: number; windowMin: number };
}

/** محدوده‌های امن تنظیم — همگام با POLICY_BOUNDS در otp-gate.ts */
const LIMIT_BOUNDS: Record<keyof OtpPoliciesInfo, { min: number; max: number }> = {
  otpMaxPerPhone: { min: 1, max: 100 },
  otpMaxPerIp: { min: 5, max: 10_000 },
  otpResendSec: { min: 30, max: 3_600 },
  otpVerifyMaxPerPhone: { min: 3, max: 200 },
  otpVerifyMaxPerIp: { min: 10, max: 10_000 },
  otpRawMaxPerIp: { min: 100, max: 100_000 },
};

/** فیلدهای فرم سیاست‌ها — برچسب، واحد و مقدار پیش‌فرض امن */
const LIMIT_FIELDS: {
  key: keyof OtpPoliciesInfo;
  label: string;
  unit: string;
  def: number;
  hint: string;
}[] = [
  {
    key: "otpMaxPerPhone",
    label: "سهمیه ارسال پیامک هر شماره",
    unit: "تا در ساعت",
    def: 10,
    hint: "پیش‌فرض امن: ۱۰ پیامک در ساعت برای هر شماره موبایل",
  },
  {
    key: "otpMaxPerIp",
    label: "سهمیه ارسال پیامک هر IP",
    unit: "تا در ساعت",
    def: 200,
    hint: "پیش‌فرض امن: ۲۰۰ پیامک در ساعت از هر IP (شبکه‌های NAT/مشترک)",
  },
  {
    key: "otpResendSec",
    label: "فاصله ارسال مجدد پیامک",
    unit: "ثانیه",
    def: 60,
    hint: "پیش‌فرض امن: ۶۰ ثانیه بین هر ارسال کد برای همان شماره",
  },
  {
    key: "otpVerifyMaxPerPhone",
    label: "سقف تلاش تایید کد هر شماره",
    unit: "تا در ۱۵ دقیقه",
    def: 20,
    hint: "پیش‌فرض امن: ۲۰ تلاش تایید در ۱۵ دقیقه برای هر شماره",
  },
  {
    key: "otpVerifyMaxPerIp",
    label: "سقف تلاش تایید کد هر IP",
    unit: "تا در ۱۵ دقیقه",
    def: 300,
    hint: "پیش‌فرض امن: ۳۰۰ تلاش تایید در ۱۵ دقیقه از هر IP",
  },
  {
    key: "otpRawMaxPerIp",
    label: "محدودکننده خام درخواست‌های هر IP",
    unit: "تا در ساعت",
    def: 600,
    hint: "شمارنده‌ی مستقل همه‌ی درخواست‌ها (حتی ردشده) — سهمیه‌ی پیامک را مصرف نمی‌کند",
  },
];

/** نمایش فارسی زمان باقی‌مانده تا رفع خودکار محدودیت */
function faRemaining(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${faDigits(s)} ثانیه`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) {
    return r > 0 ? `${faDigits(m)} دقیقه و ${faDigits(r)} ثانیه` : `${faDigits(m)} دقیقه`;
  }
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${faDigits(h)} ساعت و ${faDigits(rm)} دقیقه` : `${faDigits(h)} ساعت`;
}

const SCOPE_LABELS: Record<ActiveLimitRow["scope"], { label: string; badge: string }> = {
  phone: {
    label: "شماره موبایل",
    badge:
      "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300",
  },
  ip: {
    label: "IP",
    badge:
      "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300",
  },
  user: {
    label: "حساب مدیر",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
  },
};

function LimitsTab() {
  const [info, setInfo] = useState<SmsLimitsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  /** پیش‌نویس سیاست‌ها — رشته برای ویرایش آزاد عددی */
  const [draft, setDraft] = useState<Record<keyof OtpPoliciesInfo, string> | null>(null);
  /** فرم رفع محدودیت دسته‌ای */
  const [phoneInput, setPhoneInput] = useState("");
  const [ipInput, setIpInput] = useState("");
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<SmsLimitsResponse>("/api/admin/sms-limits");
      setInfo(data);
      setDraft({
        otpMaxPerPhone: String(data.policies.otpMaxPerPhone),
        otpMaxPerIp: String(data.policies.otpMaxPerIp),
        otpResendSec: String(data.policies.otpResendSec),
        otpVerifyMaxPerPhone: String(data.policies.otpVerifyMaxPerPhone),
        otpVerifyMaxPerIp: String(data.policies.otpVerifyMaxPerIp),
        otpRawMaxPerIp: String(data.policies.otpRawMaxPerIp),
      });
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** ذخیره‌ی سیاست‌ها — فقط فیلدهای تغییریافته با اعتبارسنجی محدوده‌ی امن */
  async function savePolicies() {
    if (!draft || !info) return;
    const payload: Partial<Record<keyof OtpPoliciesInfo, number>> = {};
    for (const field of LIMIT_FIELDS) {
      const raw = draft[field.key].trim();
      const n = parseInt(raw, 10);
      if (!Number.isFinite(n) || String(n) !== raw) {
        toast.error(`مقدار «${field.label}» باید عدد صحیح باشد.`);
        return;
      }
      const bound = LIMIT_BOUNDS[field.key];
      if (n < bound.min || n > bound.max) {
        toast.error(
          `«${field.label}» باید بین ${faDigits(bound.min)} تا ${faDigits(bound.max)} باشد.`
        );
        return;
      }
      if (n !== info.policies[field.key]) {
        payload[field.key] = n;
      }
    }
    if (Object.keys(payload).length === 0) {
      toast.info("تغییری برای ذخیره وجود ندارد.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/admin/sms-settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      toast.success("سیاست‌های محدودیت ذخیره شد و از همین لحظه اعمال می‌شود.");
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  /** رفع محدودیت — کلید / شماره / IP / همه */
  async function removeLimit(body: Record<string, unknown>) {
    setRemoving(true);
    try {
      const res = await apiFetch<{ ok: boolean; removed: number }>(
        "/api/admin/sms-limits",
        { method: "DELETE", body: JSON.stringify(body) }
      );
      toast.success(
        res.removed > 0
          ? `${faDigits(res.removed)} شمارنده‌ی محدودیت با موفقیت پاک شد.`
          : "شمارنده‌ای برای پاک‌کردن یافت نشد."
      );
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setRemoving(false);
    }
  }

  async function handleRemoveByPhone() {
    const phone = phoneInput.replace(/[\s-]/g, "");
    if (!/^09\d{9}$/.test(phone)) {
      toast.error("شماره موبایل معتبر نیست (مثال: 09123456789).");
      return;
    }
    await removeLimit({ phone });
    setPhoneInput("");
  }

  async function handleRemoveByIp() {
    const ip = ipInput.trim();
    if (ip.length < 3 || ip.length > 45 || !/^[0-9a-fA-F:.]+$/.test(ip)) {
      toast.error("عنوان IP معتبر نیست.");
      return;
    }
    await removeLimit({ ip });
    setIpInput("");
  }

  const dirty =
    draft !== null &&
    info !== null &&
    LIMIT_FIELDS.some((f) => parseInt(draft[f.key], 10) !== info.policies[f.key]);

  return (
    <div className="space-y-6">
      {/* — سیاست‌های محدودیت (قابل تنظیم) — */}
      <section className="glass space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tileGradient} shadow-lg shadow-teal-500/20`}
            >
              <Timer className="size-5 text-white" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground">
                سیاست‌های محدودیت نرخ درخواست‌ها
              </h3>
              <p className="text-xs text-muted-foreground">
                سهمیه ارسال و تایید کد پیامکی — روی همه‌ی مسیرهای ورود/ثبت‌نام اعمال می‌شود
              </p>
            </div>
          </div>
          <Button
            onClick={() => void savePolicies()}
            disabled={saving || loading || !dirty}
            className={`h-10 rounded-xl px-5 text-sm ${btnGradient}`}
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            {saving ? "در حال ذخیره..." : "ذخیره سیاست‌ها"}
          </Button>
        </div>

        {loading || !draft ? (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-teal-600" />
            در حال دریافت سیاست‌های فعلی...
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {LIMIT_FIELDS.map((field) => {
              const bound = LIMIT_BOUNDS[field.key];
              return (
                <div key={field.key} className="space-y-1.5">
                  <Label
                    htmlFor={`limit-${field.key}`}
                    className="text-xs font-bold text-foreground/90"
                  >
                    {field.label}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`limit-${field.key}`}
                      dir="ltr"
                      inputMode="numeric"
                      value={draft[field.key]}
                      onChange={(e) =>
                        setDraft((d) =>
                          d
                            ? {
                                ...d,
                                [field.key]: e.target.value.replace(/[^\d]/g, ""),
                              }
                            : d
                        )
                      }
                      disabled={saving}
                      className="h-10 w-28 rounded-xl text-center font-black tabular-nums"
                    />
                    <span className="text-[0.7rem] font-bold text-muted-foreground">
                      {field.unit}
                    </span>
                  </div>
                  <p className="text-[0.65rem] leading-5 text-muted-foreground">
                    {field.hint} — بازه‌ی مجاز: {faDigits(bound.min)} تا{" "}
                    {faDigits(bound.max)}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        <p className="flex items-start gap-2 rounded-xl border border-foreground/[0.08] bg-foreground/[0.03] p-3 text-[0.68rem] font-semibold leading-6 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          درخواست‌های زودهنگام، تکراری، ردشده و شکست تحویل سرویس پیامک، سهمیه‌ی
          ارسال را مصرف نمی‌کنند — سهمیه فقط با تحویل واقعی پیامک کم می‌شود.
        </p>
      </section>

      {/* — محدودیت‌های امنیتی مدیر (ثابت) — */}
      {info ? (
        <section className="glass space-y-3 rounded-2xl p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/20">
              <ShieldAlert className="size-5 text-white" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground">
                محدودیت‌های امنیتی ورود مدیر (ثابت)
              </h3>
              <p className="text-xs text-muted-foreground">
                برای حفاظت از حساب مدیر، سقف این شمارنده‌ها قابل تغییر نیست
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[0.7rem] font-bold text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
              شکست ورود هر حساب: {faDigits(info.adminLimits.loginPerUser)} تلاش در{" "}
              {faDigits(info.adminLimits.windowMin)} دقیقه
            </span>
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[0.7rem] font-bold text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
              شکست ورود هر IP: {faDigits(info.adminLimits.loginPerIp)} تلاش در{" "}
              {faDigits(info.adminLimits.windowMin)} دقیقه
            </span>
          </div>
        </section>
      ) : null}

      {/* — محدودیت‌های فعال — */}
      <section className="glass space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-400 to-rose-600 shadow-lg shadow-red-500/20">
              <Ban className="size-5 text-white" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground">
                محدودیت‌های فعال
              </h3>
              <p className="text-xs text-muted-foreground">
                شماره‌ها/IPها/حساب‌هایی که همین الان محدود شده‌اند — با علت و زمان
                رفع خودکار
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={() => load()}
            disabled={loading}
            aria-label="به‌روزرسانی محدودیت‌ها"
            className="h-10 rounded-xl px-4 font-bold"
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
            <span className="sm:hidden">به‌روزرسانی</span>
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-teal-600" />
            در حال دریافت محدودیت‌های فعال...
          </div>
        ) : info && info.limits.length > 0 ? (
          <div className="max-h-96 overflow-y-auto rounded-xl border border-foreground/[0.06]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>نوع محدودیت</TableHead>
                  <TableHead>موضوع</TableHead>
                  <TableHead>تلاش / سقف</TableHead>
                  <TableHead>رفع خودکار</TableHead>
                  <TableHead className="w-20">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {info.limits.map((row) => {
                  const scope = SCOPE_LABELS[row.scope];
                  return (
                    <TableRow key={row.key}>
                      <TableCell>
                        <span className="text-xs font-bold text-foreground">
                          {row.label}
                        </span>
                        <span className="mt-0.5 block max-w-56 text-[0.62rem] leading-5 text-muted-foreground">
                          {row.reason}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.65rem] font-bold",
                            scope.badge
                          )}
                        >
                          {scope.label}
                        </span>
                        <span
                          dir="ltr"
                          className="mt-0.5 block text-left text-xs font-semibold tabular-nums text-foreground"
                        >
                          {row.subject}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-black tabular-nums">
                        <span
                          className={cn(
                            row.count > row.max
                              ? "text-red-600 dark:text-red-400"
                              : "text-foreground"
                          )}
                        >
                          {faDigits(row.count)}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          / {faDigits(row.max)}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-bold text-muted-foreground">
                        {faRemaining(row.remainingSec)}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={removing}
                          onClick={() => void removeLimit({ key: row.key })}
                          className="h-8 rounded-lg px-3 text-[0.7rem] font-bold"
                          title={`رفع محدودیت ${row.subject}`}
                        >
                          {removing ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : null}
                          رفع محدودیت
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState
            icon={CheckCircle2}
            title="هیچ محدودیت فعالی وجود ندارد"
            description="در این لحزه شماره/IP مسدودشده‌ای نیست — همه‌ی مسیرها باز هستند."
          />
        )}
      </section>

      {/* — رفع محدودیت دسته‌ای — */}
      <section className="glass space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/20">
            <RefreshCw className="size-5 text-white" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-foreground">
              رفع محدودیت کاربر مشخص
            </h3>
            <p className="text-xs text-muted-foreground">
              پاک‌کردن همه‌ی شمارنده‌های یک شماره موبایل یا IP — برای وقتی که
              کاربر با پشتیبانی تماس گرفته است
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="unblock-phone" className="text-xs font-bold">
              شماره موبایل
            </Label>
            <div className="flex gap-2">
              <Input
                id="unblock-phone"
                dir="ltr"
                inputMode="tel"
                placeholder="09123456789"
                value={phoneInput}
                onChange={(e) =>
                  setPhoneInput(e.target.value.replace(/[^\d]/g, "").slice(0, 11))
                }
                disabled={removing}
                className="h-10 flex-1 rounded-xl text-left tabular-nums"
              />
              <Button
                variant="outline"
                disabled={removing || phoneInput.length !== 11}
                onClick={() => void handleRemoveByPhone()}
                className="h-10 rounded-xl px-4 text-xs font-bold"
              >
                رفع
              </Button>
            </div>
            <p className="text-[0.62rem] leading-5 text-muted-foreground">
              سهمیه ارسال، سهمیه تایید و قفل ارسال مجددِ این شماره پاک می‌شود.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="unblock-ip" className="text-xs font-bold">
              عنوان IP
            </Label>
            <div className="flex gap-2">
              <Input
                id="unblock-ip"
                dir="ltr"
                placeholder="192.168.1.1"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value.trim().slice(0, 45))}
                disabled={removing}
                className="h-10 flex-1 rounded-xl text-left tabular-nums"
              />
              <Button
                variant="outline"
                disabled={removing || ipInput.length < 3}
                onClick={() => void handleRemoveByIp()}
                className="h-10 rounded-xl px-4 text-xs font-bold"
              >
                رفع
              </Button>
            </div>
            <p className="text-[0.62rem] leading-5 text-muted-foreground">
              همه‌ی شمارنده‌های پیامکی این IP پاک می‌شود (مثل شبکه‌ی مدرسه/دانشگاه).
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-foreground/[0.06] pt-4">
          <p className="text-[0.68rem] font-semibold leading-6 text-muted-foreground">
            پاک‌سازی همه‌ی شمارنده‌های OTP — شمارنده‌های امنیتی مدیر دست‌نخورده
            می‌مانند.
          </p>
          <Button
            variant="outline"
            disabled={removing}
            onClick={() => setConfirmAllOpen(true)}
            className="h-10 rounded-xl border-red-500/30 px-4 text-xs font-bold text-red-700 hover:bg-red-500/10 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-400/10"
          >
            <AlertTriangle className="size-4" />
            پاک‌سازی همه
          </Button>
        </div>

        <AlertDialog open={confirmAllOpen} onOpenChange={setConfirmAllOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>
                پاک‌سازی همه‌ی محدودیت‌های OTP؟
              </AlertDialogTitle>
              <AlertDialogDescription>
                همه‌ی شمارنده‌های سهمیه ارسال/تایید و قفل ارسال مجدد برای همه‌ی
                شماره‌ها و IPها پاک می‌شود و کاربران می‌توانند بلافاصله کد جدید
                دریافت کنند. شمارنده‌های امنیتی ورود مدیر دست‌نخورده می‌مانند.
                آیا مطمئن هستید؟
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="rounded-xl">انصراف</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void removeLimit({ all: true })}
                className="rounded-xl bg-red-600 text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600"
              >
                بله، همه را پاک کن
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  ماژول اصلی «پنل پیامکی»                                            */
/* ------------------------------------------------------------------ */

/**
 * ماژول «پنل پیامکی» —
 * چهار تب: تنظیمات اتصال به ملی پیامک، ارسال پیامک دستی، گزارش ارسال‌ها و
 * محدودیت‌های نرخ/امنیت (پیکربندی، مشاهده و رفع محدودیت‌ها).
 */
export function SmsModule() {
  return (
    <div className="space-y-6">
      <ModuleHeader
        title="پنل پیامکی"
        description="اتصال به ملی پیامک، ارسال و گزارش پیامک‌ها"
      />

      <Tabs defaultValue="settings" dir="rtl">
        <TabsList className="h-11 w-full rounded-xl p-1 sm:w-fit">
          <TabsTrigger
            value="settings"
            className="rounded-lg px-4 text-xs font-bold"
          >
            <PlugZap className="size-4" />
            تنظیمات اتصال
          </TabsTrigger>
          <TabsTrigger value="send" className="rounded-lg px-4 text-xs font-bold">
            <Send className="size-4" />
            ارسال پیامک
          </TabsTrigger>
          <TabsTrigger value="logs" className="rounded-lg px-4 text-xs font-bold">
            <ScrollText className="size-4" />
            گزارش ارسال
          </TabsTrigger>
          <TabsTrigger value="limits" className="rounded-lg px-4 text-xs font-bold">
            <ShieldAlert className="size-4" />
            محدودیت‌ها
          </TabsTrigger>
        </TabsList>

        <TabsContent value="settings" className="mt-6">
          <SettingsTab />
        </TabsContent>
        <TabsContent value="send" className="mt-6">
          <SendTab />
        </TabsContent>
        <TabsContent value="logs" className="mt-6">
          <LogsTab />
        </TabsContent>
        <TabsContent value="limits" className="mt-6">
          <LimitsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
