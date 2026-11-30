"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  Save,
  ScrollText,
  ShieldCheck,
  Type,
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
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { btnGradient, tileGradient } from "@/components/admin/shared/styles";
import { siteTextMaxLen } from "@/lib/site-texts";
import { cn } from "@/lib/utils";

/**
 * ماژول «صفحه ثبت نام در دوره‌ها» — مدیریت صفحه‌ی اختصاصی پیش‌ثبت‌نام (/register)
 * در زیرمجموعه‌ی «مدیریت صفحات»:
 *  • قفل صفحه — به‌جای فرم، پیام مدیر (مثلاً «فعلا دوره جدیدی برای ثبت نام
 *    وجود ندارد») به بازدیدکنندگان نمایش داده می‌شود
 *  • متن‌های سربرگ صفحه — نشان، تیتر و توضیح (هم‌ارز ویرایشگر مدادی)
 *  • متن قوانین ثبت‌نام — تیتر و متن چندماده‌ای مرحله‌ی «تایید قوانین» فرم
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
}

/** سقف طول پیام قفل — هم‌ارز اعتبارسنجی سرور */
const LOCK_MESSAGE_MAX_LEN = 300;

/** گروه‌بندی فیلدهای متن در دو کارت: متن‌های صفحه / متن قوانین */
function textGroup(key: string): "page" | "terms" {
  return key.startsWith("enrollTerms") ? "terms" : "page";
}

/** برچسب کوتاه هر جایگاه در کارت متن‌های صفحه */
const PAGE_FIELD_LABELS: Record<string, string> = {
  "registerPage.badge": "نشان بالای فرم",
  "registerPage.title": "تیتر صفحه",
  "registerPage.description": "توضیح زیر تیتر",
};

const TERMS_FIELD_LABELS: Record<string, string> = {
  "enrollTerms.title": "تیتر قوانین",
  "enrollTerms.body": "متن قوانین (هر خط یک ماده)",
};

export function RegisterPageModule() {
  const [state, setState] = useState<RegisterPageState | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingLock, setSavingLock] = useState(false);
  const [savingTexts, setSavingTexts] = useState<"page" | "terms" | null>(null);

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
    (data: RegisterPageState, scope?: "lock" | "page" | "terms") => {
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
    (group: "page" | "terms") =>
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
          : "قفل صفحه‌ی ثبت‌نام برداشته شد — فرم پیش‌ثبت‌نام فعال است."
      );
    } catch (error) {
      toastApiError(error);
    } finally {
      setSavingLock(false);
    }
  }

  async function saveTexts(group: "page" | "terms") {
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
  function renderField(t: RegisterTextState, labelOverride?: string) {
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
        {t.longText || t.key.endsWith("description") ? (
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
            خالی = متن پیش‌فرض قطعه‌ی سایت.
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
  const termsTexts = (state?.texts ?? []).filter(
    (t) => textGroup(t.key) === "terms"
  );

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="صفحه ثبت نام در دوره‌ها"
        description="مدیریت صفحه‌ی اختصاصی پیش‌ثبت‌نام (/register) — متن‌های سربرگ، قوانین ثبت‌نام و قفل صفحه"
      >
        <Button
          asChild
          variant="outline"
          className="h-10 rounded-xl px-4 text-sm font-bold"
        >
          <a href="/register" target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" />
            مشاهده‌ی صفحه
          </a>
        </Button>
      </ModuleHeader>

      {/* — حالت بارگذاری — */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : !state ? (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-6 text-sm font-bold text-red-700 dark:text-red-300">
          تنظیمات صفحه‌ی ثبت‌نام دریافت نشد — صفحه را دوباره بارگذاری کنید.
        </div>
      ) : (
        <>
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
                      وقتی قفل باشد، به‌جای فرم پیش‌ثبت‌نام، پیام زیر به
                      بازدیدکنندگان صفحه‌ی /register نمایش داده می‌شود.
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
                    متن‌های صفحه‌ی ثبت‌نام
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    نشان، تیتر و توضیح بالای فرم پیش‌ثبت‌نام در صفحه‌ی
                    /register — همان متن‌هایی که با مداد روی سایت هم قابل
                    ویرایش‌اند.
                  </p>
                </div>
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
                    مرحله‌ی «تایید قوانین» فرم پیش‌ثبت‌نام (در /register و
                    صفحه‌ی اول مشترک) — هر خط از متن قوانین یک ماده محسوب
                    می‌شود.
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
                متن‌ها بلافاصله پس از ذخیره در صفحه‌ی /register اعمال می‌شوند؛
                قوانین در فرم صفحه‌ی اول هم به‌روز می‌شود.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
