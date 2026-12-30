"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, CalendarDays, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiFetch, toastApiError } from "@/components/admin/api";
import type { CourseWithUsage } from "@/components/admin/types";
import { faDigits } from "@/lib/fa";

/* ————— انواع داده (پاسخ GET /api/admin/courses/[id]/learners — فقط بخش لازم) ————— */

interface ArchivedGroupInfo {
  id: string;
  title: string;
  schedule: string;
  capacity: number;
  enrolledCount: number;
  archived: boolean;
}

interface LearnerGroupRef {
  id: string;
  groupId: string | null;
}

interface ArchivedDialogData {
  course: { groups: ArchivedGroupInfo[] };
  learners: LearnerGroupRef[];
}

/**
 * دیالوگ «گروه‌های بایگانی‌شده» یک دوره — از آیتم همین نام در منوی عملیات
 * هر دوره باز می‌شود (در پنجره‌ی ویرایش دوره نشان داده نمی‌شود).
 *
 * امکانات:
 *  • فهرست گروه‌های زمان‌بندیِ بایگانی‌شده با زمان‌بندی، ظرفیت و تعداد فراگیران
 *  • «فعال‌سازی» — گروه دوباره فعال می‌شود و در فرم ثبت‌نام سایت قابل انتخاب
 *    می‌شود (PATCH /api/admin/courses/[id]/groups/[groupId] با archived:false)
 *  • «مدیریت فراگیران» — باز کردن لیست فراگیران دوره با فیلتر همان گروه؛
 *    فراگیران گروه بایگانی‌شده (پرداخت، وضعیت، حذف از لیست) قابل ویرایش‌اند
 */
export function ArchivedGroupsDialog({
  course,
  onOpenChange,
  onChanged,
  onManageLearners,
}: {
  /** دوره‌ی انتخاب‌شده — null یعنی بسته */
  course: CourseWithUsage | null;
  onOpenChange: (open: boolean) => void;
  /** پس از تغییر وضعیت یک گروه — فهرست دوره‌ها دوباره بارگذاری شود */
  onChanged: () => Promise<void> | void;
  /** باز کردن صفحه‌ی فراگیران با فیلتر گروهِ بایگانی‌شده */
  onManageLearners: (courseId: string, groupId: string) => void;
}) {
  const [data, setData] = useState<ArchivedDialogData | null>(null);
  const [loading, setLoading] = useState(false);
  /** شناسه‌ی گروهی که فعال‌سازی آن در جریان است */
  const [activatingId, setActivatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!course) return;
    try {
      setLoading(true);
      setData(
        await apiFetch<ArchivedDialogData>(
          `/api/admin/courses/${course.id}/learners`
        )
      );
    } catch (error) {
      toastApiError(error);
    } finally {
      setLoading(false);
    }
  }, [course]);

  // با باز شدن دیالوگ، داده‌ی تازه از سرور خوانده می‌شود
  useEffect(() => {
    if (course) void load();
    else setData(null);
  }, [course, load]);

  const archived = (data?.course.groups ?? []).filter((g) => g.archived);

  /** فعال‌سازی دوباره‌ی یک گروه بایگانی‌شده */
  async function activate(group: ArchivedGroupInfo) {
    if (!course || activatingId) return;
    setActivatingId(group.id);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/courses/${course.id}/groups/${group.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ archived: false }),
        }
      );
      toast.success(res.message ?? `گروه «${group.title}» دوباره فعال شد`);
      await load();
      await onChanged();
    } catch (error) {
      toastApiError(error);
    } finally {
      setActivatingId(null);
    }
  }

  return (
    <Dialog
      open={course !== null}
      onOpenChange={(o) => {
        if (!o && activatingId) return;
        onOpenChange(o);
      }}
    >
      <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Archive className="size-4 text-slate-500 dark:text-slate-300" />
            گروه‌های بایگانی‌شده
            {course ? (
              <span className="min-w-0 truncate text-sm font-semibold text-muted-foreground">
                — {course.title}
              </span>
            ) : null}
          </DialogTitle>
          <DialogDescription className="leading-6">
            گروه‌های زمان‌بندیِ بایگانی‌شده از فرم ثبت‌نام سایت و پنجره‌ی
            ویرایش دوره حذف شده‌اند و ثبت‌نام جدید در آن‌ها ممکن نیست؛
            فراگیران و ثبت‌نام‌های قبلی‌شان دست‌نخورده مانده‌اند. اینجا
            می‌توانید گروه را دوباره فعال کنید یا فراگیرانش را مدیریت کنید.
          </DialogDescription>
        </DialogHeader>

        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            در حال بارگذاری…
          </div>
        ) : archived.length === 0 ? (
          <div className="rounded-xl border border-dashed border-foreground/20 bg-foreground/[0.02] px-4 py-8 text-center dark:border-white/20 dark:bg-white/[0.02]">
            <Archive className="mx-auto size-8 text-muted-foreground/50" aria-hidden />
            <p className="mt-3 text-sm font-black text-foreground">
              گروه بایگانی‌شده‌ای وجود ندارد
            </p>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              برای بایگانی یک گروه زمان‌بندی، از منوی عملیات دوره وارد «ویرایش»
              شوید و در بخش گروه‌های زمان‌بندی، آیکون بایگانی را بزنید.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {archived.map((g) => {
              const learners = (data?.learners ?? []).filter(
                (e) => e.groupId === g.id
              ).length;
              const busy = activatingId === g.id;
              return (
                <li
                  key={g.id}
                  className="space-y-3 rounded-xl border border-slate-400/25 bg-slate-500/[0.04] p-3.5 dark:border-slate-400/20 dark:bg-slate-400/[0.06]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-black text-foreground">
                        <Archive className="size-3.5 shrink-0 text-slate-500 dark:text-slate-300" aria-hidden />
                        <span className="truncate">{g.title}</span>
                      </p>
                      {g.schedule ? (
                        <p className="mt-1 flex items-center gap-1 text-[0.65rem] font-semibold text-muted-foreground">
                          <CalendarDays className="size-3 shrink-0" aria-hidden />
                          {g.schedule}
                        </p>
                      ) : null}
                    </div>
                    <Badge
                      variant="outline"
                      className="shrink-0 rounded-full border-slate-400/30 bg-slate-500/[0.08] px-2.5 py-1 text-[0.6rem] font-black text-slate-700 dark:border-slate-400/25 dark:text-slate-200"
                    >
                      بایگانی‌شده
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="gap-1 rounded-full border-0 bg-violet-500/15 px-2 py-0.5 text-[0.6rem] font-black text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
                      <Users className="size-3" />
                      {faDigits(learners)} فراگیر
                    </Badge>
                    <Badge
                      variant="outline"
                      className="rounded-full border-foreground/15 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-bold text-muted-foreground"
                    >
                      ظرفیت:{" "}
                      {g.capacity > 0 ? `${faDigits(g.capacity)} نفر` : "بدون محدودیت"}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-400/20 pt-3 dark:border-slate-400/15">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        course ? onManageLearners(course.id, g.id) : undefined
                      }
                      disabled={busy}
                      className="h-10 rounded-xl border-violet-500/30 px-4 text-xs font-bold text-violet-700 hover:bg-violet-500/10 hover:text-violet-800 dark:border-violet-400/25 dark:text-violet-300 dark:hover:bg-violet-400/10 dark:hover:text-violet-200"
                    >
                      <Users className="size-4" />
                      مدیریت فراگیران
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void activate(g)}
                      disabled={busy || activatingId !== null}
                      className="h-10 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 px-4 text-xs font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:opacity-95 dark:from-teal-300 dark:to-emerald-400"
                    >
                      {busy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <ArchiveRestore className="size-4" />
                      )}
                      فعال‌سازی گروه
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-[0.65rem] leading-5 text-muted-foreground">
          با «فعال‌سازی»، گروه به انتهای فهرست گروه‌های فعال دوره برمی‌گردد و
          دوباره در فرم ثبت‌نام سایت قابل انتخاب می‌شود؛ ظرفیت و زمان‌بندی آن
          از پنجره‌ی ویرایش دوره قابل تغییر است.
        </p>
      </DialogContent>
    </Dialog>
  );
}
