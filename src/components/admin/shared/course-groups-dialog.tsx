"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CourseGroupsEditor,
  type GroupEditorPatch,
  type GroupEditorRow,
} from "@/components/admin/shared/course-groups-editor";
import { apiFetch, toastApiError } from "@/components/admin/api";
import type { CourseWithUsage } from "@/components/admin/types";
import { startDateToInput } from "@/lib/group-schedule";
import { faDigits } from "@/lib/fa";

/** ردیف گروه در پاسخ API گروه‌ها (POST/PATCH) */
type GroupApiPayload = {
  id: string;
  title: string;
  schedule: string;
  capacity: number;
  sortOrder: number;
  archived: boolean;
  startDate: string | null;
  daysOfWeek: string;
  time: string;
};

/** تبدیل گروه دوره (پاسخ لیست دوره‌ها) به ردیف ویرایشگر */
function toRow(g: {
  id: string;
  title: string;
  schedule: string;
  capacity: number;
  archived: boolean;
  startDate?: string | Date | null;
  daysOfWeek?: string;
  time?: string;
  enrolledCount?: number;
}, prev?: GroupEditorRow): GroupEditorRow {
  const start = g.startDate ? new Date(g.startDate) : null;
  return {
    key: g.id,
    id: g.id,
    title: g.title,
    startDate: start ? startDateToInput(start) : "",
    daysOfWeek: g.daysOfWeek ?? "",
    time: g.time ?? "",
    capacity: g.capacity,
    archived: g.archived,
    enrolledCount: prev?.enrolledCount ?? g.enrolledCount,
    legacySchedule: g.schedule,
  };
}

/**
 * پنجره‌ی «مدیریت گروه ها» — دو تب «فعال» و «بایگانی شده»؛ همان جدول مشترک
 * گروه‌های باکس «گروه‌های زمان‌بندی دوره» در فرم دوره را نشان می‌دهد
 * (کد گروه، تاریخ شروع با تقویم جلالی، روزهای کلاس چندانتخابی، ساعت کلاس،
 * ظرفیت، عملیات). هر تغییر بلافاصله در سرور ثبت می‌شود و در فرم دوره و
 * فرم ثبت‌نام سایت اعمال می‌شود (هر دو از یک منبع داده می‌خوانند).
 */
export function CourseGroupsDialog({
  course,
  onOpenChange,
  onChanged,
  onManageLearners,
}: {
  /** دوره‌ی انتخاب‌شده — null یعنی بسته */
  course: CourseWithUsage | null;
  onOpenChange: (open: boolean) => void;
  /** پس از هر تغییر — فهرست دوره‌ها دوباره بارگذاری شود */
  onChanged: () => Promise<void> | void;
  /** باز کردن لیست فراگیران با فیلتر همین گروه */
  onManageLearners: (groupId: string) => void;
}) {
  const [rows, setRows] = useState<GroupEditorRow[]>([]);
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [adding, setAdding] = useState(false);
  /** ردیفِ درگیر در عملیات (ذخیره/بایگانی) — نشانگر چرخنده‌ی همان سطر */
  const [busyKey, setBusyKey] = useState<string | null>(null);
  /** گروهِ در انتظار تأیید حذف */
  const [deleteTarget, setDeleteTarget] = useState<GroupEditorRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** شمارنده‌ی هم‌گام‌سازی ورودی‌ها با مقدار سرور (پس از خطا) */
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    if (!course) return;
    setRows((prev) =>
      (course.groups ?? []).map((g) =>
        toRow(g, prev.find((p) => p.id === g.id))
      )
    );
    setTab("active");
  }, [course]);

  /** به‌روزرسانی محلی یک ردیف از پاسخ API */
  function applyRow(updated: GroupApiPayload) {
    setRows((prev) =>
      prev.map((r) => (r.id === updated.id ? toRow(updated, r) : r))
    );
  }

  /** اعمال تغییر یک فیلد — همان لحظه در سرور ذخیره می‌شود */
  async function patchRow(row: GroupEditorRow, patch: GroupEditorPatch) {
    if (!course || !row.id) return;
    const body: Record<string, unknown> = {};
    if ("title" in patch) body.title = patch.title;
    if ("capacity" in patch) body.capacity = patch.capacity;
    if ("startDate" in patch) body.startDate = patch.startDate || null;
    if ("daysOfWeek" in patch) body.daysOfWeek = patch.daysOfWeek;
    if ("time" in patch) body.time = patch.time;
    if ("archived" in patch) body.archived = patch.archived;

    setBusyKey(row.key);
    try {
      const res = await apiFetch<{ group: GroupApiPayload }>(
        `/api/admin/courses/${course.id}/groups/${row.id}`,
        { method: "PATCH", body: JSON.stringify(body) }
      );
      applyRow(res.group);
      await onChanged();
      if ("archived" in patch) {
        toast.success(
          patch.archived
            ? `گروه «${res.group.title}» بایگانی شد.`
            : `گروه «${res.group.title}» دوباره فعال شد.`
        );
      }
    } catch (error) {
      toastApiError(error);
      // در صورت خطا، ورودی‌ها به آخرین مقدار ذخیره‌شده در سرور برمی‌گردند
      setSyncTick((t) => t + 1);
    } finally {
      setBusyKey(null);
    }
  }

  /** افزودن گروه جدید — بلافاصله در سرور ساخته می‌شود */
  async function addGroup() {
    if (!course || adding) return;
    setAdding(true);
    try {
      const res = await apiFetch<{ group: GroupApiPayload }>(
        `/api/admin/courses/${course.id}/groups`,
        { method: "POST", body: JSON.stringify({}) }
      );
      setRows((prev) => [...prev, toRow(res.group)]);
      setTab("active");
      await onChanged();
      toast.success(`گروه «${res.group.title}» ساخته شد.`);
    } catch (error) {
      toastApiError(error);
    } finally {
      setAdding(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiFetch(
        `/api/admin/courses/${course!.id}/groups/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      setRows((prev) => prev.filter((r) => r.key !== deleteTarget.key));
      toast.success(`گروه «${deleteTarget.title}» حذف شد.`);
      setDeleteTarget(null);
      await onChanged();
    } catch (error) {
      toastApiError(error);
    } finally {
      setDeleting(false);
    }
  }

  const activeRows = rows.filter((r) => !r.archived);
  const archivedRows = rows.filter((r) => r.archived);

  return (
    <>
      <Dialog open={Boolean(course)} onOpenChange={onOpenChange}>
        <DialogContent
          dir="rtl"
          className="flex max-h-[88vh] flex-col gap-4 overflow-hidden rounded-2xl sm:max-w-4xl"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/20">
                <CalendarClock className="size-4.5 text-teal-950" />
              </span>
              مدیریت گروه ها
              {course ? (
                <span className="min-w-0 truncate text-xs font-bold text-muted-foreground">
                  — {course.title}
                </span>
              ) : null}
            </DialogTitle>
          </DialogHeader>

          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as "active" | "archived")}
            dir="rtl"
            className="flex min-h-0 flex-1 flex-col"
          >
            <TabsList className="grid w-full shrink-0 grid-cols-2">
              <TabsTrigger value="active" className="gap-1.5 text-xs">
                فعال
                <Badge className="rounded-full border-0 bg-emerald-500/15 px-1.5 py-0 text-[0.6rem] font-black text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                  {faDigits(activeRows.length)}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="archived" className="gap-1.5 text-xs">
                بایگانی شده
                <Badge className="rounded-full border-0 bg-slate-500/15 px-1.5 py-0 text-[0.6rem] font-black text-slate-700 dark:bg-slate-400/15 dark:text-slate-200">
                  {faDigits(archivedRows.length)}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="active" className="mt-3 min-h-0 flex-1 overflow-y-auto pb-1">
              <CourseGroupsEditor
                rows={activeRows}
                live
                syncTick={syncTick}
                busyKey={busyKey}
                adding={adding}
                emptyHint="گروه فعالی وجود ندارد — با دکمه‌ی «افزودن گروه جدید» بسازید."
                onPatch={patchRow}
                onAdd={addGroup}
                onDelete={setDeleteTarget}
                onArchive={(row) => void patchRow(row, { archived: true })}
                onRestore={(row) => void patchRow(row, { archived: false })}
                onLearners={(row) => row.id && onManageLearners(row.id)}
              />
            </TabsContent>

            <TabsContent value="archived" className="mt-3 min-h-0 flex-1 overflow-y-auto pb-1">
              <CourseGroupsEditor
                rows={archivedRows}
                live
                syncTick={syncTick}
                busyKey={busyKey}
                onlyArchived
                emptyHint="گروه بایگانی‌شده‌ای وجود ندارد."
                onPatch={patchRow}
                onAdd={addGroup}
                onDelete={setDeleteTarget}
                onArchive={(row) => void patchRow(row, { archived: true })}
                onRestore={(row) => void patchRow(row, { archived: false })}
                onLearners={(row) => row.id && onManageLearners(row.id)}
              />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* تأیید حذف — حذف هرگز بلافاصله انجام نمی‌شود */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle className="text-base">
              حذف گروه «{deleteTarget?.title}»
            </AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              آیا از حذف این گروه مطمئنید؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
            <AlertDialogAction
              dir="rtl"
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? "در حال حذف..." : "بله، حذف کن"}
            </AlertDialogAction>
            <AlertDialogCancel dir="rtl" disabled={deleting}>
              انصراف
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
