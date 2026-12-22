"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookUser,
  Download,
  GraduationCap,
  Info,
  Loader2,
  MessageSquareText,
  School,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, toastApiError } from "@/components/admin/api";
import { ModuleHeader } from "@/components/admin/shared/module-header";
import { tileGradient } from "@/components/admin/shared/styles";
import { faDigits } from "@/lib/fa";
import type {
  ClassRoomWithCount,
  CourseGroupWithUsage,
  CourseWithUsage,
} from "@/components/admin/types";

/**
 * ماژول «خروجی اکسل کاربران» — چهار خروجی اکسل:
 *  ۱) دانشجویان یک دوره (با گروه زمانی) + بدهی باقی‌مانده از همان دوره
 *  ۲) اعضای یک کلاس
 *  ۳) شماره تماس‌ها برای «ارسال از اکسل» ملی پیامک (قالب Sheet1/ستون «شماره»)
 *  ۴) کل کاربران (تاریخ ثبت‌نام در سایت + تاریخ تولد)
 *
 * همه‌ی فایل‌ها به‌جز ۳ راست‌به‌چپ و با متن فارسی (UTF-8) ساخته می‌شوند.
 */

/* ————————————————— بارگذاری لیست‌ها ————————————————— */

function useLists() {
  const [courses, setCourses] = useState<CourseWithUsage[] | null>(null);
  const [classes, setClasses] = useState<ClassRoomWithCount[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [c, k] = await Promise.all([
          apiFetch<CourseWithUsage[]>("/api/admin/courses"),
          apiFetch<ClassRoomWithCount[]>("/api/admin/classes"),
        ]);
        if (cancelled) return;
        setCourses(c);
        setClasses(k);
      } catch (error) {
        if (!cancelled) toastApiError(error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { courses, classes };
}

/* ————————————————— دانلود فایل اکسل ————————————————— */

/** پاسخ اکسل را دانلود می‌کند؛ نام فایل از Content-Disposition خوانده می‌شود */
async function downloadExcel(url: string): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    let message = "خطا در ساخت خروجی اکسل.";
    try {
      const data = (await res.json()) as { error?: string } | null;
      if (data?.error) message = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") ?? "";
  let name = "download.xlsx";
  try {
    const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition);
    if (star) {
      name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } else {
      const plain = /filename="?([^";]+)"?/i.exec(disposition);
      if (plain) name = plain[1].trim();
    }
  } catch {
    /* ignore */
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** اجرای دانلود با حالت بارگذاری و توست نتیجه */
async function runDownload(
  url: string,
  busy: (b: boolean) => void
): Promise<void> {
  busy(true);
  try {
    await downloadExcel(url);
    toast.success("فایل اکسل ساخته و دانلود شد.");
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : "خطا در ساخت خروجی اکسل."
    );
  } finally {
    busy(false);
  }
}

/* ————————————————— اجزای مشترک ————————————————— */

/** سربرگ هر کارت: آیکون گرادیانی + عنوان + توضیح */
function CardHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof GraduationCap;
  title: string;
  description: string;
}) {
  return (
    <header className="flex items-start gap-3">
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-md ${tileGradient}`}
        aria-hidden
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-black text-foreground">{title}</h2>
        <p className="text-[0.72rem] leading-5 text-muted-foreground">
          {description}
        </p>
      </div>
    </header>
  );
}

/** انتخاب دوره — با نشان تعداد فراگیران */
function CourseSelect({
  courses,
  value,
  onChange,
  id,
}: {
  courses: CourseWithUsage[] | null;
  value: string;
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-xs font-black text-foreground/90">
        دوره <span className="text-destructive">*</span>
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]"
        >
          <SelectValue placeholder="دوره مورد نظر را انتخاب کنید" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {courses?.map((c) => (
            <SelectItem key={c.id} value={c.id} className="text-xs">
              {c.title}
              {c.enrolledCount ? ` · ${faDigits(c.enrolledCount)} فراگیر` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * انتخاب گروه زمانی — فقط برای دوره‌های گروه‌دار؛
 * «همه‌ی گروه‌ها» = کل فراگیرانِ دوره (بدون تفکیک گروه).
 * خروجی null یعنی دوره گروه ندارد (فراخواننده به‌جایش پیام می‌گذارد).
 */
function GroupSelect({
  groups,
  value,
  onChange,
  id,
}: {
  groups: CourseGroupWithUsage[];
  value: string;
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-xs font-black text-foreground/90">
        گروه زمانی
      </Label>
      <Select value={value || "all"} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value="all" className="text-xs">
            همه‌ی گروه‌های زمانی
          </SelectItem>
          {groups.map((g) => (
            <SelectItem key={g.id} value={g.id} className="text-xs">
              {g.title}
              {g.enrolledCount ? ` · ${faDigits(g.enrolledCount)} فراگیر` : ""}
              {g.schedule ? ` · ${g.schedule}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** انتخاب کلاس — با نشان تعداد اعضا */
function ClassSelect({
  classes,
  value,
  onChange,
  id,
}: {
  classes: ClassRoomWithCount[] | null;
  value: string;
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-xs font-black text-foreground/90">
        کلاس <span className="text-destructive">*</span>
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]"
        >
          <SelectValue placeholder="کلاس مورد نظر را انتخاب کنید" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {classes?.map((c) => (
            <SelectItem key={c.id} value={c.id} className="text-xs">
              {c.title} · {faDigits(c._count.members)} عضو
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** دکمه‌ی دانلود با حالت بارگذاری */
function DownloadButton({
  busy,
  disabled,
  onClick,
  label,
}: {
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      className="h-11 w-full rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 px-6 text-xs font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:brightness-110 dark:from-teal-300 dark:to-emerald-400 sm:w-auto sm:min-w-56"
    >
      {busy ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          در حال ساخت فایل…
        </>
      ) : (
        <>
          <Download className="size-4" />
          {label}
        </>
      )}
    </Button>
  );
}

/** اسکلت برای Selectها تا لحظه‌ی رسیدن لیست */
function SelectSkeletonRow({ label }: { label: string }) {
  return (
    <div className="space-y-2">
      <Label className="text-xs font-black text-foreground/90">{label}</Label>
      <Skeleton className="h-11 w-full rounded-xl" />
    </div>
  );
}

/* ————————————————— کارت ۱ — دانشجویان یک دوره ————————————————— */

function CourseStudentsCard({ courses }: { courses: CourseWithUsage[] | null }) {
  const [courseId, setCourseId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);

  const course = useMemo(
    () => courses?.find((c) => c.id === courseId) ?? null,
    [courses, courseId]
  );
  const groups = course?.groups ?? [];

  const onDownload = () => {
    if (!course) return;
    const params = new URLSearchParams({ type: "course", courseId });
    if (groupId) params.set("groupId", groupId);
    void runDownload(`/api/admin/users-excel?${params}`, setBusy);
  };

  return (
    <article className="glass flex flex-col gap-4 rounded-2xl p-5">
      <CardHeader
        icon={GraduationCap}
        title="۱ — دانلود اکسل دانشجویان دوره"
        description="ستون‌ها: نام و نام خانوادگی، شماره تماس و بدهی باقی‌مانده از همان دوره — راست‌به‌چپ."
      />

      {courses === null ? (
        <SelectSkeletonRow label="دوره" />
      ) : (
        <CourseSelect
          id="excel-course"
          courses={courses}
          value={courseId}
          onChange={(v) => {
            setCourseId(v);
            setGroupId("");
          }}
        />
      )}

      {courseId ? (
        groups.length > 0 ? (
          <GroupSelect
            id="excel-group"
            groups={groups}
            value={groupId}
            onChange={setGroupId}
          />
        ) : (
          <p className="rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2 text-[0.68rem] leading-5 text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
            این دوره گروه زمانی ندارد — خروجی شامل همه‌ی دانشجویان دوره است.
          </p>
        )
      ) : null}

      <div className="mt-auto pt-1">
        <DownloadButton
          busy={busy}
          disabled={!courseId}
          onClick={onDownload}
          label="دانلود اکسل دانشجویان"
        />
      </div>
    </article>
  );
}

/* ————————————————— کارت ۲ — اعضای یک کلاس ————————————————— */

function ClassMembersCard({ classes }: { classes: ClassRoomWithCount[] | null }) {
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);

  const onDownload = () => {
    if (!classId) return;
    const params = new URLSearchParams({ type: "class", classId });
    void runDownload(`/api/admin/users-excel?${params}`, setBusy);
  };

  return (
    <article className="glass flex flex-col gap-4 rounded-2xl p-5">
      <CardHeader
        icon={School}
        title="۲ — دانلود اکسل اعضای یک کلاس"
        description="ستون‌ها: نام و نام خانوادگی و شماره تماس — راست‌به‌چپ."
      />

      {classes === null ? (
        <SelectSkeletonRow label="کلاس" />
      ) : classes.length === 0 ? (
        <p className="rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2 text-[0.68rem] leading-5 text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
          هنوز کلاسی ساخته نشده است — از ماژول «کلاس‌ها» کلاس بسازید.
        </p>
      ) : (
        <ClassSelect
          id="excel-class"
          classes={classes}
          value={classId}
          onChange={setClassId}
        />
      )}

      <div className="mt-auto pt-1">
        <DownloadButton
          busy={busy}
          disabled={!classId}
          onClick={onDownload}
          label="دانلود اکسل اعضای کلاس"
        />
      </div>
    </article>
  );
}

/* ————————————————— کارت ۳ — شماره‌ها برای ملی پیامک ————————————————— */

type SmsSource = "all" | "course" | "class";

const SMS_SOURCES: { value: SmsSource; label: string }[] = [
  { value: "all", label: "همه‌ی کاربران سایت" },
  { value: "course", label: "دانشجویان یک دوره" },
  { value: "class", label: "اعضای یک کلاس" },
];

function SmsNumbersCard({
  courses,
  classes,
}: {
  courses: CourseWithUsage[] | null;
  classes: ClassRoomWithCount[] | null;
}) {
  const [source, setSource] = useState<SmsSource>("all");
  const [courseId, setCourseId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);

  const course = useMemo(
    () => courses?.find((c) => c.id === courseId) ?? null,
    [courses, courseId]
  );
  const groups = course?.groups ?? [];

  const ready =
    source === "all" ||
    (source === "course" && !!courseId) ||
    (source === "class" && !!classId);

  const onDownload = () => {
    if (!ready) return;
    const params = new URLSearchParams({ type: "sms", source });
    if (source === "course" && courseId) {
      params.set("courseId", courseId);
      if (groupId) params.set("groupId", groupId);
    }
    if (source === "class" && classId) params.set("classId", classId);
    void runDownload(`/api/admin/users-excel?${params}`, setBusy);
  };

  return (
    <article className="glass flex flex-col gap-4 rounded-2xl p-5">
      <CardHeader
        icon={MessageSquareText}
        title="۳ — دانلود اکسل شماره تماس‌ها برای ارسال پیامک"
        description="فایل ورودی «ارسال از اکسل» ملی پیامک — برای ایمپورت در پنل پیامکی."
      />

      <div className="space-y-2">
        <Label className="text-xs font-black text-foreground/90">مخاطبان</Label>
        <Select
          value={source}
          onValueChange={(v) => {
            setSource(v as SmsSource);
            setGroupId("");
          }}
        >
          <SelectTrigger className="h-11 w-full rounded-xl bg-foreground/[0.03] text-sm dark:bg-white/[0.04]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SMS_SOURCES.map((s) => (
              <SelectItem key={s.value} value={s.value} className="text-xs">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {source === "course" ? (
        courses === null ? (
          <SelectSkeletonRow label="دوره" />
        ) : (
          <>
            <CourseSelect
              id="sms-course"
              courses={courses}
              value={courseId}
              onChange={(v) => {
                setCourseId(v);
                setGroupId("");
              }}
            />
            {courseId && groups.length > 0 ? (
              <GroupSelect
                id="sms-group"
                groups={groups}
                value={groupId}
                onChange={setGroupId}
              />
            ) : null}
          </>
        )
      ) : null}

      {source === "class" ? (
        classes === null ? (
          <SelectSkeletonRow label="کلاس" />
        ) : (
          <ClassSelect
            id="sms-class"
            classes={classes}
            value={classId}
            onChange={setClassId}
          />
        )
      ) : null}

      {/* — قالب الزامی ملی پیامک — */}
      <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2.5 text-[0.68rem] leading-5 text-amber-800 dark:text-amber-200">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        طبق مستندات ملی پیامک: نام برگه «Sheet1»، یک ستون «شماره» و سطر اول
        عنوان است و توسط ملی پیامک خوانده نمی‌شود؛ شماره‌ها با صفر ابتدایی و
        به‌صورت متن از سطر دوم درج می‌شوند. این فایل راست‌به‌چپ نیست.
      </p>

      <div className="mt-auto pt-1">
        <DownloadButton
          busy={busy}
          disabled={!ready}
          onClick={onDownload}
          label="دانلود اکسل شماره‌ها"
        />
      </div>
    </article>
  );
}

/* ————————————————— کارت ۴ — کل کاربران ————————————————— */

function AllUsersCard() {
  const [busy, setBusy] = useState(false);

  const onDownload = () => {
    void runDownload(`/api/admin/users-excel?type=all`, setBusy);
  };

  return (
    <article className="glass flex flex-col gap-4 rounded-2xl p-5">
      <CardHeader
        icon={BookUser}
        title="۴ — دانلود اکسل کل کاربران"
        description="ستون‌ها: نام و نام خانوادگی، شماره تماس، تاریخ ثبت‌نام در سایت و تاریخ تولد — راست‌به‌چپ."
      />

      <p className="rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2 text-[0.68rem] leading-5 text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
        همه‌ی کاربران سایت (دانشجو و استاد) به‌ترتیب‌ی ثبت‌نام؛ تاریخ‌ها شمسی
        است و تاریخ تولدِ ثبت‌نشده با «—» نمایش داده می‌شود.
      </p>

      <div className="mt-auto pt-1">
        <DownloadButton
          busy={busy}
          disabled={false}
          onClick={onDownload}
          label="دانلود اکسل کل کاربران"
        />
      </div>
    </article>
  );
}

/* ————————————————— ماژول ————————————————— */

export function UsersExcelModule() {
  const { courses, classes } = useLists();
  return (
    <section className="space-y-5" aria-label="خروجی اکسل کاربران">
      <ModuleHeader
        title="خروجی اکسل کاربران"
        description="چهار خروجی اکسل: دانشجویان دوره (با بدهی باقی‌مانده)، اعضای کلاس، شماره تماس‌ها برای ارسال پیامک ملی پیامک و کل کاربران — همه به‌جز قالب پیامک، راست‌به‌چپ و با متن فارسی (UTF-8)."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <CourseStudentsCard courses={courses} />
        <ClassMembersCard classes={classes} />
        <SmsNumbersCard courses={courses} classes={classes} />
        <AllUsersCard />
      </div>
    </section>
  );
}
