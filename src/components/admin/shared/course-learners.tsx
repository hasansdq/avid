"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Hourglass,
  IdCard,
  Laptop,
  Loader2,
  Phone,
  Plus,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ConfirmDelete } from "@/components/admin/shared/confirm-delete";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { InstallmentsDialog } from "@/components/admin/shared/installments-dialog";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import {
  PaymentEditButton,
  PaymentStatusSelect,
} from "@/components/admin/shared/payment-controls";
import { TableSkeleton } from "@/components/admin/shared/table-skeleton";
import type {
  CourseWithUsage,
  EnrollmentWithInstallments,
  UserWithStats,
} from "@/components/admin/types";
import {
  COURSE_TYPES,
  getCourseIcon,
  getCourseTheme,
  isCourseType,
} from "@/lib/course-theme";
import { faDate, faDigits } from "@/lib/fa";

/**
 * صفحه‌ی «لیست فراگیران» یک دوره — زیرمجموعه‌ی ماژول «دوره‌ها»
 * (آیکون فراگیران هر ردیف). فراگیر = عضو «لیست فراگیران» دوره:
 * پرداختش انجام شده (نقدی/اقساطی) یا مدیر او را افزوده است (حتی بدون
 * پرداخت). فقط فراگیران از ظرفیت دوره می‌کاهند و دوره را در پنل کاربری
 * خود می‌بینند.
 *
 * امکانات:
 *  • مشاهده‌ی فراگیران دوره + پیش‌ثبت‌نام‌های «در انتظار» (پرداخت‌نشده)
 *  • افزودن کاربر به فراگیران دوره (جست‌وجوی کاربر + گروه + روش پرداخت)
 *  • مدیریت پرداخت هر فراگیر: تبدیل روش نقدی⇄اقساطی، وضعیت پرداخت،
 *    مبلغ/تاریخ (ویرایش دستی) و تاریخ سررسید اقساط
 *  • افزودن/حذف دستی به/از لیست فراگیران + حذف پیش‌ثبت‌نام در انتظار
 */

/* — انواع داده‌ی صفحه (پاسخ GET /api/admin/courses/[id]/learners) — */

interface LearnerGroupInfo {
  id: string;
  title: string;
  schedule: string;
  capacity: number;
  enrolledCount: number;
  /** بایگانی‌شده — فقط برای نمایش فراگرانش؛ افزودن فراگیر جدید به آن ممکن نیست */
  archived?: boolean;
}

interface LearnersData {
  course: {
    id: string;
    title: string;
    type: string;
    capacity: number;
    systemCapacity: number;
    cashTuition: number;
    installmentTuition: number;
    groups: LearnerGroupInfo[];
  };
  learners: EnrollmentWithInstallments[];
  pending: EnrollmentWithInstallments[];
}

/* — ابزارهای کمکی — */

/** نام حسابِ ثبت‌نام‌کننده (x) — نام کاربر پیوندشده یا نام فرم */
function accountName(e: EnrollmentWithInstallments): string {
  const full = `${e.firstName} ${e.lastName}`.trim();
  return full || e.name || "—";
}

/** نام فرد حاضر در کلاس (y) وقتی «شخص دیگر» ثبت‌نام شده است */
function attendeeNameOf(e: EnrollmentWithInstallments): string {
  if (e.registrantType !== "other") return "";
  return `${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim();
}

/**
 * نام نمایشی ثبت‌نام — برای «شخص دیگر»، نام همان فرد (y) نمایش داده
 * می‌شود و نام ثبت‌نام‌کننده (x) در خط کوچک زیر آن («توسط: x») می‌آید.
 */
function displayName(e: EnrollmentWithInstallments): string {
  const attendee = attendeeNameOf(e);
  return attendee || accountName(e);
}

/** خط کوچک «توسط: x» — فقط برای ثبت‌نامِ «شخص دیگر» */
function RegistrantByLine({
  e,
  className,
}: {
  e: EnrollmentWithInstallments;
  className?: string;
}) {
  if (e.registrantType !== "other") return null;
  const x = accountName(e);
  return (
    <p
      className={cn(
        "select-none text-[0.6rem] font-bold leading-4 text-muted-foreground",
        className
      )}
      title={`ثبت‌نام توسط: ${x}${e.attendeeRelation ? ` (${e.attendeeRelation})` : ""}`}
    >
      توسط: {x}
      {e.attendeeRelation ? (
        <span className="font-semibold text-muted-foreground/80">
          {" "}({e.attendeeRelation})
        </span>
      ) : null}
    </p>
  );
}

/**
 * شماره تماس و کد ملی فراگیر — برای «شخص دیگر»، تماس و کد ملی خودِ فرد
 * ثبت‌نام‌شونده نمایش داده می‌شود و شماره حسابِ ثبت‌نام‌کننده در خط کوچک
 * زیر آن می‌آید؛ برای «خودم» فقط شماره حساب.
 */
function ContactInfo({ e }: { e: EnrollmentWithInstallments }) {
  if (e.registrantType !== "other" || !e.attendeePhone) {
    return (
      <a
        href={`tel:${e.phone}`}
        dir="ltr"
        className="flex items-center justify-start gap-1.5 text-xs font-semibold text-teal-600 hover:underline dark:text-teal-300"
        title="تماس با فراگیر"
      >
        <Phone className="size-3" />
        {e.phone}
      </a>
    );
  }
  return (
    <div className="space-y-0.5">
      <a
        href={`tel:${e.attendeePhone}`}
        dir="ltr"
        className="flex items-center justify-start gap-1.5 text-xs font-semibold text-teal-600 hover:underline dark:text-teal-300"
        title="تماس با فرد ثبت‌نام‌شونده"
      >
        <Phone className="size-3" />
        {e.attendeePhone}
      </a>
      {e.attendeeNationalId ? (
        <p
          dir="ltr"
          className="flex items-center justify-start gap-1.5 text-[0.65rem] font-bold tabular-nums text-muted-foreground"
          title="کد ملی فرد ثبت‌نام‌شونده"
        >
          <IdCard className="size-3" />
          {e.attendeeNationalId}
        </p>
      ) : null}
      <a
        href={`tel:${e.phone}`}
        dir="ltr"
        className="flex items-center justify-start gap-1.5 text-[0.65rem] font-semibold text-muted-foreground/80 hover:underline"
        title="شماره موبایل حساب ثبت‌نام‌کننده"
      >
        <Phone className="size-3" />
        حساب: {e.phone}
      </a>
    </div>
  );
}

/**
 * نشان لپ‌تاپ شخصی کنار نام فراگیر — سبز: لپ‌تاپ خودش را می‌آورد /
 * قرمز: از سیستم‌های آموزشگاه استفاده می‌کند؛ همان نشانِ لیست حضور
 * و غیاب (پاسخ سوال «در کلاس از لپ‌تاپ خودتان استفاده می‌کنید؟»
 * در مرحله‌ی «تایید ثبت‌نام» فرم ثبت‌نام)
 */
function LaptopMark({ e }: { e: EnrollmentWithInstallments }) {
  return (
    <span
      title={
        e.bringsLaptop
          ? "لپ‌تاپ شخصی خود را می‌آورد"
          : "از سیستم‌های آموزشگاه استفاده می‌کند"
      }
      aria-label={e.bringsLaptop ? "لپ‌تاپ شخصی دارد" : "لپ‌تاپ شخصی ندارد"}
      className="inline-flex shrink-0"
    >
      <Laptop
        className={cn(
          "size-4 shrink-0",
          e.bringsLaptop
            ? "text-emerald-500 dark:text-emerald-400"
            : "text-red-500 dark:text-red-400"
        )}
      />
    </span>
  );
}

/** مبلغ تومانی با جداکننده‌ی هزارگان فارسی */
function faAmount(n: number): string {
  return faDigits(n.toLocaleString("en-US"));
}

const METHOD_LABELS: Record<string, string> = {
  cash: "نقدی",
  installment: "اقساطی",
};

/* ————————————————— صفحه‌ی اصلی ————————————————— */

export function CourseLearnersPage({
  course,
  focusGroupId = null,
  onBack,
}: {
  course: CourseWithUsage;
  /**
   * گروهِ کانونی — وقتی از «گروه‌های بایگانی‌شده» گزینه‌ی «مدیریت فراگیران»
   * انتخاب می‌شود، فقط فراگیران همین گروه نمایش داده می‌شوند (حذف از لیست،
   * وضعیت پرداخت و اقساط همچنان قابل ویرایش است). با «نمایش همه‌ی گروه‌ها»
   * فیلتر برداشته می‌شود.
   */
  focusGroupId?: string | null;
  onBack: () => void;
}) {
  const [data, setData] = useState<LearnersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [installmentsOf, setInstallmentsOf] =
    useState<EnrollmentWithInstallments | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  /** فیلتر گروه — از focusGroupId شروع می‌شود و توسط کاربر قابل رفع است */
  const [focusGroup, setFocusGroup] = useState<string | null>(focusGroupId);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setData(
        await apiFetch<LearnersData>(
          `/api/admin/courses/${course.id}/learners`
        )
      );
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, [course.id]);

  useEffect(() => {
    load();
  }, [load]);

  const learners = useMemo(() => {
    const all = data?.learners ?? [];
    // فیلتر گروهِ کانونی (از «گروه‌های بایگانی‌شده») — فقط فراگیران همان گروه
    return focusGroup ? all.filter((e) => e.groupId === focusGroup) : all;
  }, [data, focusGroup]);
  const pending = useMemo(() => data?.pending ?? [], [data]);

  /** افزودن/حذف دستی به/از «لیست فراگیران» — PUT /api/admin/enrollments/[id] */
  async function toggleLearner(
    e: EnrollmentWithInstallments,
    next: boolean
  ) {
    if (togglingId) return;
    setTogglingId(e.id);
    try {
      await apiFetch(`/api/admin/enrollments/${e.id}`, {
        method: "PUT",
        body: JSON.stringify({ learnerList: next }),
      });
      toast.success(
        next
          ? `«${displayName(e)}» به فراگیران دوره «${course.title}» افزوده شد`
          : `«${displayName(e)}» از فراگیران دوره «${course.title}» حذف شد`
      );
      await load();
    } catch (error) {
      toastApiError(error);
    } finally {
      setTogglingId(null);
    }
  }

  /** تغییر روش پرداخت (نقدی/اقساطی/بدون ثبت) — اقساطی ⇒ طرح اقساط ساخته می‌شود */
  async function changeMethod(
    e: EnrollmentWithInstallments,
    method: "cash" | "installment" | null
  ) {
    try {
      await apiFetch(`/api/admin/enrollments/${e.id}`, {
        method: "PUT",
        body: JSON.stringify(
          method ? { paymentMethod: method } : { paymentMethod: null }
        ),
      });
      toast.success("روش پرداخت به‌روزرسانی شد");
      await load();
    } catch (error) {
      toastApiError(error);
    }
  }

  /** حذف پیش‌ثبت‌نام «در انتظار» — DELETE /api/admin/enrollments/[id] */
  async function deletePending(e: EnrollmentWithInstallments) {
    try {
      await apiFetch(`/api/admin/enrollments/${e.id}`, { method: "DELETE" });
      toast.success(`پیش‌ثبت‌نام «${displayName(e)}» حذف شد`);
      await load();
    } catch (error) {
      toastApiError(error);
      throw error;
    }
  }

  /** به‌روزرسانی محلی وضعیت پرداخت یک ردیف (پس از PaymentStatusSelect) */
  function patchEnrollment(id: string, patch: Partial<EnrollmentWithInstallments>) {
    setData((prev) =>
      prev
        ? {
            ...prev,
            learners: prev.learners.map((e) =>
              e.id === id ? { ...e, ...patch } : e
            ),
            pending: prev.pending.map((e) =>
              e.id === id ? { ...e, ...patch } : e
            ),
          }
        : prev
    );
  }

  /* — نمایش هدر — */
  const Icon = getCourseIcon(course.icon);
  const theme = getCourseTheme(course.theme);
  const type = COURSE_TYPES[isCourseType(course.type) ? course.type : "online"];
  const TypeIcon = type.icon;

  const capacityInfo = data?.course;
  // گروه‌های فعال (غیر بایگانی) — ستون «گروه» و ظرفیت بر همین اساس است؛
  // گروه‌های بایگانی‌شده همچنان با نشان خودشان در ردیف فراگیر دیده می‌شوند
  const activeGroups = (capacityInfo?.groups ?? []).filter((g) => !g.archived);
  const archivedGroups = (capacityInfo?.groups ?? []).filter((g) => g.archived);
  const grouped =
    (capacityInfo?.groups.length ?? 0) > 0 && course.type !== "online";
  const focusGroupInfo = focusGroup
    ? (capacityInfo?.groups ?? []).find((g) => g.id === focusGroup) ?? null
    : null;
  const allLearnersCount = data?.learners.length ?? 0;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title={`لیست فراگیران — ${course.title}`}
        description="فراگیران دوره (پرداخت‌شده یا افزوده‌شده توسط مدیر) و مدیریت پرداخت‌های نقدی/اقساطی هرکدام؛ پیش‌ثبت‌نام‌های پرداخت‌نشده جداگانه نمایش داده می‌شوند."
      >
        <Button
          variant="outline"
          onClick={onBack}
          className="rounded-xl font-bold"
        >
          <ArrowRight className="size-4" />
          بازگشت به دوره‌ها
        </Button>
        <Button
          onClick={() => setAddOpen(true)}
          className={`rounded-xl px-5 text-xs font-black ${btnTealGradient}`}
        >
          <UserPlus className="size-4" />
          افزودن فراگیر
        </Button>
      </ModuleHeader>

      {/* — خلاصه‌ی دوره — */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`flex size-9 items-center justify-center rounded-xl bg-gradient-to-br shadow-md ${theme.tile}`}
          aria-hidden
        >
          <Icon className="size-4.5 text-white" strokeWidth={1.9} />
        </span>
        <Badge
          variant="outline"
          className={`gap-1 rounded-full px-2.5 py-1 text-[0.65rem] font-bold ${type.badge}`}
        >
          <TypeIcon className="size-3" />
          {type.label}
        </Badge>
        <Badge className="gap-1 rounded-full border-0 bg-teal-500/15 px-2.5 py-1 text-[0.65rem] font-black text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
          <Users className="size-3" />
          {faDigits(learners.length)} فراگیر
          {focusGroup ? ` (از ${faDigits(allLearnersCount)})` : ""}
        </Badge>
        <Badge
          variant="outline"
          className="rounded-full border-foreground/15 bg-foreground/[0.04] px-2.5 py-1 text-[0.65rem] font-bold text-muted-foreground"
        >
          {grouped
            ? `ظرفیت گروه‌های فعال: ${faDigits(
                activeGroups.reduce((s, g) => s + g.capacity, 0)
              )} نفر`
            : capacityInfo && capacityInfo.capacity > 0
              ? `ظرفیت: ${faDigits(capacityInfo.capacity)} نفر`
              : "ظرفیت: بدون محدودیت"}
        </Badge>
        {archivedGroups.length > 0 ? (
          <Badge
            className="gap-1 rounded-full border-0 bg-slate-500/15 px-2.5 py-1 text-[0.65rem] font-black text-slate-700 dark:bg-slate-400/15 dark:text-slate-200"
            title={`${faDigits(archivedGroups.length)} گروه بایگانی‌شده: ${archivedGroups.map((g) => g.title).join("، ")}`}
          >
            <Archive className="size-3" />
            {faDigits(archivedGroups.length)} گروه بایگانی‌شده
          </Badge>
        ) : null}
        {pending.length > 0 ? (
          <Badge className="gap-1 rounded-full border-0 bg-amber-500/15 px-2.5 py-1 text-[0.65rem] font-black text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
            <Hourglass className="size-3" />
            {faDigits(pending.length)} در انتظار پرداخت
          </Badge>
        ) : null}
      </div>

      {/* — فیلتر گروهِ کانونی (از «گروه‌های بایگانی‌شده») — */}
      {focusGroup ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-400/30 bg-slate-500/[0.06] px-3.5 py-2.5 dark:border-slate-400/25 dark:bg-slate-400/[0.08]">
          <p className="flex items-center gap-1.5 text-xs font-bold leading-6 text-slate-700 dark:text-slate-200">
            <Archive className="size-4 shrink-0" aria-hidden />
            {focusGroupInfo?.archived ? "گروه بایگانی‌شده" : "گروه"}:{" "}
            <span className="font-black">{focusGroupInfo?.title ?? "—"}</span>
            <span className="font-semibold text-muted-foreground">
              — فقط فراگیران این گروه نمایش داده می‌شوند (ویرایش پرداخت، وضعیت و
              حذف از لیست ممکن است؛ افزودن فراگیر جدید به گروه بایگانی‌شده نیست).
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFocusGroup(null)}
            className="h-9 rounded-xl px-3 text-xs font-bold"
          >
            نمایش همه‌ی گروه‌ها
          </Button>
        </div>
      ) : null}

      {/* — جدول فراگیران — */}
      {loading && !data ? (
        <TableSkeleton rows={5} cols={6} />
      ) : learners.length === 0 ? (
        <EmptyState
          icon={Users}
          title={
            focusGroup
              ? "این گروه فراگیری ندارد"
              : "هنوز فراگیری برای این دوره ثبت نشده است"
          }
          description={
            focusGroup
              ? "فراگیرانی در این گروه زمان‌بندی ثبت نشده‌اند (یا ثبت‌نام‌هایشان بایگانی شده است)."
              : "با دکمه‌ی «افزودن فراگیر» یک کاربر را به فراگیران این دوره بیفزایید؛ فراگیران دوره در پنل کاربری خود این دوره را می‌بینند و از ظرفیت آن می‌کاهند."
          }
        >
          {focusGroup ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFocusGroup(null)}
              className="rounded-xl"
            >
              نمایش همه‌ی گروه‌ها
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          <div className="max-h-[60vh] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>فراگیر</TableHead>
                  <TableHead>گروه</TableHead>
                  <TableHead>روش پرداخت</TableHead>
                  <TableHead>وضعیت پرداخت</TableHead>
                  <TableHead>تاریخ ثبت</TableHead>
                  <TableHead className="text-left">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {learners.map((e) => (
                  <LearnerRow
                    key={e.id}
                    e={e}
                    grouped={!!grouped}
                    toggling={togglingId === e.id}
                    onToggleLearner={toggleLearner}
                    onChangeMethod={changeMethod}
                    onOpenInstallments={() => setInstallmentsOf(e)}
                    onPatch={patchEnrollment}
                    onReload={load}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* — کارت‌های موبایل فراگیران — */}
      {!loading && learners.length > 0 ? (
        <ul className="space-y-3 md:hidden">
          {learners.map((e) => (
            <LearnerCard
              key={e.id}
              e={e}
              grouped={!!grouped}
              toggling={togglingId === e.id}
              onToggleLearner={toggleLearner}
              onChangeMethod={changeMethod}
              onOpenInstallments={() => setInstallmentsOf(e)}
              onPatch={patchEnrollment}
              onReload={load}
            />
          ))}
        </ul>
      ) : null}

      {/* — پیش‌ثبت‌نام‌های در انتظار (پرداخت‌نشده) — */}
      {pending.length > 0 ? (
        <section aria-label="پیش‌ثبت‌نام‌های در انتظار" className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-black text-foreground">
            <Hourglass className="size-4 text-amber-600 dark:text-amber-300" />
            پیش‌ثبت‌نام‌های در انتظار ({faDigits(pending.length)})
            <span className="text-[0.65rem] font-medium leading-5 text-muted-foreground">
              — ثبت‌نام‌های فرم سایت که پرداخت آن‌ها تایید نشده؛ نه در پنل
              کاربر دیده می‌شوند و نه از ظرفیت می‌کاهند.
            </span>
          </h2>
          <div className="glass overflow-hidden rounded-2xl">
            <div className="max-h-96 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>متقاضی</TableHead>
                    <TableHead>روش انتخابی</TableHead>
                    <TableHead>تاریخ</TableHead>
                    <TableHead className="text-left">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pending.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>
                        <p className="flex items-center gap-1.5 font-bold">
                          <span className="min-w-0 truncate">
                            {displayName(e)}
                          </span>
                          <LaptopMark e={e} />
                        </p>
                        <RegistrantByLine e={e} className="mt-0.5" />
                        <ContactInfo e={e} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {e.paymentMethod
                          ? (METHOD_LABELS[e.paymentMethod] ?? e.paymentMethod)
                          : "—"}
                        {e.discountCode ? (
                          <span className="mr-1 font-bold text-violet-600 dark:text-violet-300">
                            ({e.discountCode})
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {faDate(e.createdAt)}
                      </TableCell>
                      <TableCell className="text-left">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={togglingId === e.id}
                            onClick={() => void toggleLearner(e, true)}
                            className="h-8 rounded-xl border-teal-500/30 px-3 text-[0.7rem] font-black text-teal-700 hover:bg-teal-500/10 dark:border-teal-400/25 dark:text-teal-300"
                            title="افزودن به فراگیران دوره — حتی بدون پرداخت"
                          >
                            {togglingId === e.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="size-3.5" />
                            )}
                            افزودن به فراگیران
                          </Button>
                          <ConfirmDelete
                            title="حذف پیش‌ثبت‌نام"
                            description={`پیش‌ثبت‌نامِ پرداخت‌نشده‌ی «${displayName(e)}» برای همیشه حذف می‌شود. مطمئن هستید؟`}
                            onConfirm={() => deletePending(e)}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              aria-label={`حذف پیش‌ثبت‌نام ${displayName(e)}`}
                              title="حذف پیش‌ثبت‌نام"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </ConfirmDelete>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>
      ) : null}

      {/* — راهنما — */}
      <p className="flex items-start gap-2 text-[0.7rem] leading-6 text-muted-foreground">
        <Users className="mt-0.5 size-3.5 shrink-0 text-teal-600/70 dark:text-teal-300/70" />
        «فراگیر» کسی است که پرداختش انجام شده (نقدی یا اقساطی) یا مدیر او را
        به این دوره افزوده است؛ فقط فراگیران دوره را در پنل کاربری خود
        می‌بینند و از ظرفیت خالی آن می‌کاهند. با تبدیل وضعیت پرداخت به
        «پرداخت‌شده» یا دکمه‌ی «افزودن به فراگیران»، متقاضی فراگیر می‌شود؛
        «حذف از فراگیران» عکس آن عمل می‌کند. تاریخ سررسید اقساط را از دکمه‌ی
        «اقساط» هر فراگیر تغییر دهید.
      </p>

      {/* — راهنمای نشان لپ‌تاپ — */}
      <p className="flex items-start gap-2 text-[0.7rem] leading-6 text-muted-foreground">
        <Laptop className="mt-0.5 size-3.5 shrink-0 text-emerald-600/70 dark:text-emerald-300/70" />
        آیکون لپ‌تاپ کنار نام هر فراگیر (اینجا و در حضور و غیاب): سبز =
        لپ‌تاپ شخصی خود را می‌آورد؛ قرمز = از سیستم‌های آموزشگاه استفاده
        می‌کند.
      </p>

      {/* — دیالوگ افزودن فراگیر — */}
      <AddLearnerDialog
        course={course}
        info={data?.course ?? null}
        learnerUserIds={new Set(
          learners.map((e) => e.userId).filter((id): id is string => !!id)
        )}
        open={addOpen}
        onOpenChange={setAddOpen}
        onSaved={load}
      />

      {/* — دیالوگ اقساط فراگیر — */}
      <InstallmentsDialog
        enrollmentId={installmentsOf?.id ?? ""}
        enrollmentTitle={
          installmentsOf ? `${displayName(installmentsOf)} — ${course.title}` : ""
        }
        open={!!installmentsOf}
        onOpenChange={(o) => !o && setInstallmentsOf(null)}
        onChanged={load}
      />
    </div>
  );
}

/* ————————————————— ردیف فراگیر (دسکتاپ) ————————————————— */

function LearnerRow({
  e,
  grouped,
  toggling,
  onToggleLearner,
  onChangeMethod,
  onOpenInstallments,
  onPatch,
  onReload,
}: {
  e: EnrollmentWithInstallments;
  grouped: boolean;
  toggling: boolean;
  onToggleLearner: (
    e: EnrollmentWithInstallments,
    next: boolean
  ) => Promise<void>;
  onChangeMethod: (
    e: EnrollmentWithInstallments,
    method: "cash" | "installment" | null
  ) => Promise<void>;
  onOpenInstallments: () => void;
  onPatch: (id: string, patch: Partial<EnrollmentWithInstallments>) => void;
  onReload: () => Promise<void>;
}) {
  const paidInstallments = e.installments.filter((i) => i.status === "paid").length;

  return (
    <TableRow>
      <TableCell>
        <p className="flex items-center gap-1.5 font-bold">
          <span className="min-w-0 truncate">{displayName(e)}</span>
          <LaptopMark e={e} />
        </p>
        <RegistrantByLine e={e} className="mt-0.5" />
        <ContactInfo e={e} />
      </TableCell>
      {grouped ? (
        <TableCell>
          {e.groupTitle ? (
            <Badge className="rounded-full border-0 bg-violet-500/15 px-2.5 py-1 text-[0.65rem] font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300" title={e.groupTitle}>
              {e.groupTitle}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground/50">—</span>
          )}
        </TableCell>
      ) : null}
      <TableCell>
        <MethodSelect
          value={e.paymentMethod}
          onChange={(m) => void onChangeMethod(e, m)}
        />
        {e.paymentAmount ? (
          <p className="mt-1 text-[0.65rem] font-bold tabular-nums text-foreground/80">
            {faAmount(e.paymentAmount)} تومان
            {e.paymentMethod === "installment" && e.installments.length > 0 ? (
              <span className="text-muted-foreground">
                {" "}
                ({faDigits(paidInstallments)}/{faDigits(e.installments.length)} قسط)
              </span>
            ) : null}
          </p>
        ) : null}
        {e.discountCode ? (
          <p className="text-[0.6rem] font-bold text-violet-600 dark:text-violet-300" title={`کد تخفیف: ${e.discountCode}`}>
            {e.discountCode}
            {e.discountAmount ? ` (−${faAmount(e.discountAmount)})` : ""}
          </p>
        ) : null}
      </TableCell>
      <TableCell>
        <PaymentStatusSelect
          enrollmentId={e.id}
          value={e.paymentStatus}
          onChanged={(next) => {
            // تبدیل به «پرداخت‌شده» فراگیر را نهایی می‌کند — کل لیست تازه شود
            if (next === "paid") {
              void onReload();
            } else {
              onPatch(e.id, { paymentStatus: next });
            }
          }}
        />
      </TableCell>
      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
        {faDate(e.createdAt)}
        {e.paidAt ? (
          <span className="mt-0.5 block text-[0.6rem] font-semibold text-emerald-600 dark:text-emerald-300">
            پرداخت: {faDate(e.paidAt)}
          </span>
        ) : null}
      </TableCell>
      <TableCell className="text-left">
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenInstallments}
            className="h-8 rounded-xl px-3 text-[0.7rem] font-bold"
            title="اقساط و تاریخ سررسید هرکدام — افزودن/ویرایش/حذف"
          >
            <CalendarClock className="size-3.5" />
            اقساط
          </Button>
          <PaymentEditButton
            enrollment={e}
            compact
            label="ویرایش پرداخت"
            onChanged={() => void onReload()}
          />
          <Button
            variant="ghost"
            size="icon"
            disabled={toggling}
            onClick={() => void onToggleLearner(e, false)}
            className="text-amber-600 hover:bg-amber-500/10 hover:text-amber-700 dark:text-amber-300"
            aria-label={`حذف ${displayName(e)} از فراگیران`}
            title="حذف از لیست فراگیران — دوره از پنل کاربر حذف و جای ظرفیت آزاد می‌شود"
          >
            {toggling ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <UserMinus className="size-4" />
            )}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

/* ————————————————— کارت فراگیر (موبایل) ————————————————— */

function LearnerCard({
  e,
  grouped,
  toggling,
  onToggleLearner,
  onChangeMethod,
  onOpenInstallments,
  onPatch,
  onReload,
}: {
  e: EnrollmentWithInstallments;
  grouped: boolean;
  toggling: boolean;
  onToggleLearner: (
    e: EnrollmentWithInstallments,
    next: boolean
  ) => Promise<void>;
  onChangeMethod: (
    e: EnrollmentWithInstallments,
    method: "cash" | "installment" | null
  ) => Promise<void>;
  onOpenInstallments: () => void;
  onPatch: (id: string, patch: Partial<EnrollmentWithInstallments>) => void;
  onReload: () => Promise<void>;
}) {
  const paidInstallments = e.installments.filter((i) => i.status === "paid").length;

  return (
    <li className="glass rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-sm font-black">
            <span className="min-w-0 truncate">{displayName(e)}</span>
            <LaptopMark e={e} />
          </p>
          <RegistrantByLine e={e} className="mt-0.5" />
          <a
            href={`tel:${e.phone}`}
            dir="ltr"
            className="flex items-center justify-start gap-1.5 text-xs font-semibold text-teal-600 hover:underline dark:text-teal-300"
          >
            <Phone className="size-3" />
            {e.phone}
          </a>
        </div>
        {e.groupTitle && grouped ? (
          <Badge className="rounded-full border-0 bg-violet-500/15 px-2.5 py-1 text-[0.6rem] font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300" title={e.groupTitle}>
            {e.groupTitle}
          </Badge>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <MethodSelect
          value={e.paymentMethod}
          onChange={(m) => void onChangeMethod(e, m)}
        />
        <PaymentStatusSelect
          enrollmentId={e.id}
          value={e.paymentStatus}
          onChanged={(next) => {
            if (next === "paid") {
              void onReload();
            } else {
              onPatch(e.id, { paymentStatus: next });
            }
          }}
        />
        {e.paymentAmount ? (
          <span className="text-[0.65rem] font-bold tabular-nums text-muted-foreground">
            {faAmount(e.paymentAmount)} تومان
            {e.paymentMethod === "installment" && e.installments.length > 0
              ? ` · ${faDigits(paidInstallments)}/${faDigits(e.installments.length)} قسط`
              : ""}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-foreground/[0.07] pt-3 dark:border-white/[0.07]">
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenInstallments}
          className="h-9 rounded-xl px-3 text-xs font-bold"
        >
          <CalendarClock className="size-4" />
          اقساط
        </Button>
        <PaymentEditButton
          enrollment={e}
          compact
          label="ویرایش پرداخت"
          onChanged={() => void onReload()}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={toggling}
          onClick={() => void onToggleLearner(e, false)}
          className="h-9 rounded-xl border-amber-500/30 px-3 text-xs font-bold text-amber-700 hover:bg-amber-500/10 dark:border-amber-400/25 dark:text-amber-300"
          title="حذف از لیست فراگیران — دوره از پنل کاربر حذف و جای ظرفیت آزاد می‌شود"
        >
          {toggling ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <UserMinus className="size-4" />
          )}
          حذف از فراگیران
        </Button>
      </div>
    </li>
  );
}

/* ————————————————— سلکت روش پرداخت ————————————————— */

/**
 * سلکت فشرده‌ی «روش پرداخت» — نقدی / اقساطی / بدون ثبت.
 * اقساطی ⇄ نقدی از PUT /api/admin/enrollments/[id] عبور می‌کند و در حالت
 * اقساطی، طرح اقساط دوره (در نبود) ساخته می‌شود.
 */
function MethodSelect({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (method: "cash" | "installment" | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const current = value === "cash" || value === "installment" ? value : "none";

  return (
    <Select
      value={current}
      disabled={busy}
      onValueChange={(v) => {
        const next = v === "cash" || v === "installment" ? v : null;
        if (next === (value === "cash" || value === "installment" ? value : null)) return;
        setBusy(true);
        Promise.resolve(onChange(next)).finally(() => setBusy(false));
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="روش پرداخت"
        title="روش پرداخت — نقدی یا اقساطی"
        className={cn(
          "h-7 w-auto gap-1.5 rounded-full border px-2.5 text-[0.65rem] font-bold",
          current === "cash"
            ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-teal-300"
            : current === "installment"
              ? "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300"
              : "border-foreground/15 bg-foreground/[0.04] text-muted-foreground"
        )}
      >
        {busy ? (
          <Loader2 className="size-3 animate-spin" />
        ) : current === "cash" ? (
          <Banknote className="size-3" />
        ) : current === "installment" ? (
          <CalendarClock className="size-3" />
        ) : null}
        <SelectValue>
          {current === "cash"
            ? "نقدی"
            : current === "installment"
              ? "اقساطی"
              : "بدون ثبت پرداخت"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="cash">نقدی</SelectItem>
        <SelectItem value="installment">اقساطی</SelectItem>
        <SelectItem value="none">بدون ثبت پرداخت</SelectItem>
      </SelectContent>
    </Select>
  );
}

/* ————————————————— دیالوگ افزودن فراگیر ————————————————— */

/**
 * افزودن کاربر به فراگیران دوره — جست‌وجوی کاربر (نام/شماره)، گروه
 * زمان‌بندی (برای دوره‌های گروه‌دار) و روش پرداخت اختیاری.
 * POST /api/admin/enrollments با learnerList خودکار true؛ اگر متقاضی
 * پیش‌ثبت‌نامِ پرداخت‌نشده‌ی همین دوره باشد، همان ردیف فراگیر می‌شود.
 */
function AddLearnerDialog({
  course,
  info,
  learnerUserIds,
  open,
  onOpenChange,
  onSaved,
}: {
  course: CourseWithUsage;
  info: LearnersData["course"] | null;
  learnerUserIds: Set<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<UserWithStats[] | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selected, setSelected] = useState<UserWithStats | null>(null);
  const [groupId, setGroupId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"none" | "cash" | "installment">("none");
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // فقط گروه‌های فعال — افزودن فراگیر جدید به گروه بایگانی‌شده ممکن نیست
  const groups = (info?.groups ?? []).filter((g) => !g.archived);
  const hasArchivedGroups = (info?.groups ?? []).some((g) => g.archived);
  const needsGroup =
    course.type !== "online" && groups.length > 0;
  // دوره‌ی گروه‌دارِ بدون گروه فعال (همه بایگانی‌شده) — افزودن فراگیر ممکن نیست
  const allGroupsArchived =
    course.type !== "online" &&
    (info?.groups.length ?? 0) > 0 &&
    groups.length === 0;

  // با باز شدن دیالوگ، فرم خالی و فهرست اولیه‌ی کاربران بارگذاری می‌شود
  useEffect(() => {
    if (!open) return;
    setQ("");
    setSelected(null);
    setGroupId("");
    setPaymentMethod("none");
    setUsers(null);
  }, [open, course.id]);

  const searchUsers = useCallback(async (term: string) => {
    try {
      setLoadingUsers(true);
      const data = await apiFetch<{ users: UserWithStats[] }>(
        `/api/admin/users?status=active&q=${encodeURIComponent(term)}`
      );
      setUsers(data.users);
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  // جست‌وجوی با تاخیر — ورود حرف جدید، فهرست را تازه می‌کند
  useEffect(() => {
    if (!open) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void searchUsers(q), q ? 350 : 0);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [open, q, searchUsers]);

  async function save() {
    if (!selected) {
      toast.error("ابتدا کاربر مورد نظر را جست‌وجو و انتخاب کنید.");
      return;
    }
    if (allGroupsArchived) {
      toast.error(
        "همه‌ی گروه‌های زمان‌بندی این دوره بایگانی شده‌اند؛ ابتدا از منوی عملیات دوره («گروه‌های بایگانی‌شده») یکی را فعال کنید."
      );
      return;
    }
    if (needsGroup && !groupId) {
      toast.error("گروه زمانی این دوره را انتخاب کنید.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({
          userId: selected.id,
          courseId: course.id,
          ...(needsGroup && groupId ? { groupId } : {}),
          ...(paymentMethod !== "none" ? { paymentMethod } : {}),
        }),
      });
      toast.success(
        `«${`${selected.firstName} ${selected.lastName}`.trim()}» به فراگیران دوره «${course.title}» افزوده شد`
      );
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      toastApiError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (saving ? undefined : onOpenChange(o))}>
      <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserPlus className="size-4 text-teal-600 dark:text-teal-300" />
            افزودن فراگیر به دوره «{course.title}»
          </DialogTitle>
          <DialogDescription className="leading-6">
            کاربر را جست‌وجو و انتخاب کنید؛ ثبت‌نام با وضعیت «ثبت‌نام نهایی» و
            عضویت در «لیست فراگیران» ایجاد می‌شود — دوره بلافاصله در پنل
            کاربر دیده می‌شود و از ظرفیت می‌کاهد (حتی بدون پرداخت).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* — جست‌وجوی کاربر — */}
          <div className="space-y-2">
            <Label className="text-xs font-black text-foreground/90">
              کاربر <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جست‌وجوی نام، نام خانوادگی یا شماره موبایل..."
                className="h-11 rounded-xl bg-foreground/[0.03] pr-9 text-sm dark:bg-white/[0.04]"
                aria-label="جست‌وجوی کاربر"
              />
            </div>

            {/* کاربر انتخاب‌شده */}
            {selected ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3.5 py-2.5 dark:border-teal-400/25 dark:bg-teal-400/10">
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-foreground">
                    {`${selected.firstName} ${selected.lastName}`.trim()}
                  </p>
                  <p dir="ltr" className="text-right text-xs font-semibold text-muted-foreground">
                    {selected.phone}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelected(null)}
                  className="h-8 rounded-lg px-2.5 text-xs font-bold"
                >
                  تغییر
                </Button>
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-foreground/10 dark:border-white/10">
                {loadingUsers && !users ? (
                  <div className="space-y-2 p-3">
                    <div className="h-10 animate-pulse rounded-lg bg-foreground/[0.06] dark:bg-white/[0.06]" />
                    <div className="h-10 animate-pulse rounded-lg bg-foreground/[0.06] dark:bg-white/[0.06]" />
                  </div>
                ) : !users || users.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                    کاربری یافت نشد؛ عبارت دیگری جست‌وجو کنید.
                  </p>
                ) : (
                  <ul className="divide-y divide-foreground/[0.06] dark:divide-white/[0.06]">
                    {users.map((u) => {
                      const isLearner = learnerUserIds.has(u.id);
                      return (
                        <li key={u.id}>
                          <button
                            type="button"
                            disabled={isLearner}
                            onClick={() => setSelected(u)}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-start transition-colors",
                              isLearner
                                ? "cursor-not-allowed opacity-50"
                                : "hover:bg-foreground/[0.05] focus-visible:bg-foreground/[0.05] focus-visible:outline-none dark:hover:bg-white/[0.05]"
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold text-foreground">
                                {`${u.firstName} ${u.lastName}`.trim()}
                              </span>
                              <span dir="ltr" className="block text-right text-[0.7rem] font-semibold text-muted-foreground">
                                {u.phone}
                              </span>
                            </span>
                            {isLearner ? (
                              <Badge className="shrink-0 rounded-full border-0 bg-teal-500/15 px-2 py-0.5 text-[0.6rem] font-black text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
                                <CheckCircle2 className="size-3" />
                                فراگیر دوره
                              </Badge>
                            ) : u.enrollmentsCount > 0 ? (
                              <Badge
                                variant="outline"
                                className="shrink-0 rounded-full px-2 py-0.5 text-[0.6rem] font-bold text-muted-foreground"
                                title="دارای پیش‌ثبت‌نام در دوره‌ها"
                              >
                                {faDigits(u.enrollmentsCount)} ثبت‌نام
                              </Badge>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* — گروه زمان‌بندی (دوره‌های گروه‌دار) — فقط گروه‌های فعال — */}
          {allGroupsArchived ? (
            <div className="flex items-start gap-2 rounded-xl border border-slate-400/30 bg-slate-500/[0.06] px-3 py-2.5 text-[0.7rem] font-semibold leading-5 text-slate-700 dark:border-slate-400/25 dark:bg-slate-400/[0.08] dark:text-slate-200">
              <Archive className="mt-0.5 size-4 shrink-0" aria-hidden />
              همه‌ی گروه‌های زمان‌بندی این دوره بایگانی شده‌اند؛ افزودن فراگیر
              جدید ممکن نیست. ابتدا از منوی عملیات دوره («گروه‌های بایگانی‌شده»)
              یکی از گروه‌ها را فعال کنید.
            </div>
          ) : needsGroup ? (
            <div className="space-y-2">
              <Label htmlFor="learner-group" className="text-xs font-black text-foreground/90">
                گروه زمانی <span className="text-destructive">*</span>
              </Label>
              <Select value={groupId} onValueChange={setGroupId} dir="rtl">
                <SelectTrigger
                  id="learner-group"
                  className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]"
                >
                  <SelectValue placeholder="گروه مورد نظر را انتخاب کنید" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.title} · {faDigits(g.enrolledCount)}
                      {g.capacity > 0 ? ` / ${faDigits(g.capacity)}` : " / بدون سقف"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasArchivedGroups ? (
                <p className="text-[0.65rem] leading-5 text-muted-foreground">
                  گروه‌های بایگانی‌شده‌ی این دوره در این فهرست نیستند؛ ثبت‌نام
                  جدید در آن‌ها ممکن نیست.
                </p>
              ) : null}
            </div>
          ) : null}

          {/* — روش پرداخت (اختیاری) — */}
          <div className="space-y-2">
            <Label className="text-xs font-black text-foreground/90">
              روش پرداخت (اختیاری)
            </Label>
            <Select
              value={paymentMethod}
              onValueChange={(v) =>
                setPaymentMethod(
                  v === "cash" || v === "installment" ? v : "none"
                )
              }
              dir="rtl"
            >
              <SelectTrigger className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">
                  بدون ثبت پرداخت (فراگیر — پرداخت بعداً)
                </SelectItem>
                <SelectItem value="cash">نقدی</SelectItem>
                <SelectItem value="installment">اقساطی (طرح اقساط دوره ساخته می‌شود)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[0.65rem] leading-5 text-muted-foreground">
              وضعیت و مبلغ پرداخت را بعد از افزودن، از همان ردیف فراگیر مدیریت
              کنید (ستون «وضعیت پرداخت» و دکمه‌ی «ویرایش پرداخت»).
            </p>
          </div>
        </div>

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <Button
            onClick={() => void save()}
            disabled={saving || !selected || allGroupsArchived || (needsGroup && !groupId)}
            className="h-10 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 px-6 text-xs font-black text-teal-950 shadow-lg shadow-teal-500/25 dark:from-teal-300 dark:to-emerald-400"
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                در حال افزودن...
              </>
            ) : (
              <>
                <UserPlus className="size-4" />
                افزودن به فراگیران
              </>
            )}
          </Button>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="h-10 rounded-xl px-6 text-xs font-bold"
          >
            انصراف
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** گرادیان دکمه‌ی اصلی — هم‌خانواده‌ی btnGradient با رنگ سبز-فیروزه‌ای */
const btnTealGradient =
  "bg-gradient-to-l from-teal-400 to-emerald-500 text-teal-950 shadow-lg shadow-teal-500/25 hover:scale-[1.01] dark:from-teal-300 dark:to-emerald-400";
