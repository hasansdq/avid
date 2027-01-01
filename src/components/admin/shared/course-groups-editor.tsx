"use client";

import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Loader2,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { JalaliDateField } from "@/components/admin/shared/jalali-date-field";
import { WEEK_DAYS, daysToCsv, parseDaysOfWeek } from "@/lib/group-schedule";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * ویرایشگر گروه‌های زمان‌بندی دوره — مؤلفه‌ی واحدِ دو جای نمایش:
 *  ۱) باکس بازشونده‌ی «گروه‌های زمان‌بندی دوره» در فرم ایجاد/ویرایش دوره
 *     (حالت پیش‌نویس — تغییرات با ذخیره‌ی فرم ثبت می‌شوند)
 *  ۲) پنجره‌ی «مدیریت گروه ها» از منوی عملیات هر دوره
 *     (حالت زنده — هر تغییر بلافاصله در سرور ثبت می‌شود)
 * هر دو دقیقاً یک جدول را نشان می‌دهند: کد گروه، تاریخ شروع دوره (تقویم
 * جلالی)، روزهای کلاس (چندانتخابی)، ساعت کلاس، ظرفیت و عملیات
 * (فراگیران، بایگانی/خروج از بایگانی، حذف). گروه‌های بایگانی‌شده در همان
 * جدول (زیر جداکننده‌ی «بایگانی شده») نمایش داده می‌شوند.
 */

export const GROUPS_MAX = 20;
export const GROUP_CAPACITY_MAX = 500;

/** یک ردیف گروه — ساختار مشترک حالت پیش‌نویس و حالت زنده */
export interface GroupEditorRow {
  /** کلید پایدار برای React — شناسه‌ی گروه یا «new-…» برای گروه ذخیره‌نشده */
  key: string;
  /** شناسه‌ی گروه ذخیره‌شده — null یعنی تازه‌ساخت (فقط در فرم) */
  id: string | null;
  /** کد گروه */
  title: string;
  /** تاریخ شروع دوره — «YYYY-MM-DD» (ورودی تقویم جلالی)؛ خالی = بدون تاریخ */
  startDate: string;
  /** روزهای کلاس — CSV ایندکس روزها (۰=شنبه … ۶=جمعه) */
  daysOfWeek: string;
  /** ساعت کلاس — «HH:MM» */
  time: string;
  /** ظرفیت گروه (نفر) */
  capacity: number;
  archived: boolean;
  /** شمار ثبت‌نام فعال این گروه (فقط نمایشی) */
  enrolledCount?: number;
  /** متن زمان‌بندی قدیمی (قبل از فیلدهای ساخت‌یافته) — فقط برای نمایش راهنما */
  legacySchedule?: string;
}

export type GroupEditorPatch = Partial<
  Pick<
    GroupEditorRow,
    "title" | "startDate" | "daysOfWeek" | "time" | "capacity" | "archived"
  >
>;

export function CourseGroupsEditor({
  rows,
  live = false,
  busyKey = null,
  adding = false,
  syncTick = 0,
  onlyArchived = false,
  emptyHint,
  onPatch,
  onAdd,
  onDelete,
  onArchive,
  onRestore,
  onLearners,
}: {
  rows: GroupEditorRow[];
  /** حالت زنده: ورودی‌های متنی با «بلور» ثبت می‌شوند (به‌جای هر کلید) */
  live?: boolean;
  /** کلید ردیفِ درگیر در عملیات — دکمه‌های همان سطر غیرفعال/چرخنده می‌شوند */
  busyKey?: string | null;
  /** در حال ساخت گروه جدید */
  adding?: boolean;
  /** شمارنده‌ی هم‌گام‌سازی — با تغییرش ورودی‌های حالت زنده به مقدار ردیف برمی‌گردند */
  syncTick?: number;
  /** نمای تب «بایگانی شده»: همه‌ی ردیف‌ها بایگانی‌شده نمایش داده می‌شوند (بدون جداکننده و دکمه‌ی افزودن) */
  onlyArchived?: boolean;
  /** متن حالت «بدون گروه» */
  emptyHint: string;
  /** تغییر یک ردیف — در حالت پیش‌نویس محلی، در حالت زنده از طریق API */
  onPatch: (row: GroupEditorRow, patch: GroupEditorPatch) => void | Promise<void>;
  /** افزودن گروه جدید */
  onAdd: () => void;
  /** حذف ردیف (در حالت زنده با تأیید) */
  onDelete: (row: GroupEditorRow) => void;
  /** بایگانی گروه ذخیره‌شده */
  onArchive: (row: GroupEditorRow) => void;
  /** خروج گروه بایگانی‌شده از بایگانی */
  onRestore: (row: GroupEditorRow) => void;
  /** لیست فراگیران این گروه */
  onLearners?: (row: GroupEditorRow) => void;
}) {
  const active = rows.filter((r) => !r.archived);
  const archived = rows.filter((r) => r.archived);
  /** ردیف‌های قابل نمایش در این نما — در نمای تب بایگانی فقط همان‌ها */
  const visible = onlyArchived ? archived : rows;

  if (visible.length === 0) {
    return (
      <div className="space-y-2.5">
        <p className="rounded-xl border border-dashed border-foreground/20 bg-foreground/[0.02] px-3.5 py-3 text-[0.65rem] font-semibold leading-5 text-muted-foreground dark:border-white/20 dark:bg-white/[0.02]">
          {emptyHint}
        </p>
        {onlyArchived ? null : (
          <AddGroupButton onClick={onAdd} disabled={adding} />
        )}
      </div>
    );
  }

  return (
    <div dir="rtl" className="overflow-x-auto rounded-xl border border-border">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow className="bg-foreground/[0.03] hover:bg-foreground/[0.03] dark:bg-white/[0.03]">
            <TableHead className="w-[132px] text-center text-[0.7rem] font-black">
              کد گروه
            </TableHead>
            <TableHead className="w-[150px] text-center text-[0.7rem] font-black">
              تاریخ شروع دوره
            </TableHead>
            <TableHead className="w-[176px] text-center text-[0.7rem] font-black">
              روزهای کلاس
            </TableHead>
            <TableHead className="w-[112px] text-center text-[0.7rem] font-black">
              ساعت کلاس
            </TableHead>
            <TableHead className="w-[92px] text-center text-[0.7rem] font-black">
              ظرفیت (نفر)
            </TableHead>
            <TableHead className="text-center text-[0.7rem] font-black">
              عملیات
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(onlyArchived ? [] : active).map((row) => (
            <GroupTableRow
              key={row.key}
              row={row}
              live={live}
              syncTick={syncTick}
              busy={busyKey === row.key}
              onPatch={onPatch}
              onDelete={onDelete}
              onArchive={onArchive}
              onRestore={onRestore}
              onLearners={onLearners}
            />
          ))}

          {!onlyArchived && archived.length > 0 ? (
            <>
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="bg-slate-500/[0.07] px-3 py-1.5 dark:bg-slate-400/[0.08]">
                  <p className="flex items-center gap-1.5 text-[0.65rem] font-black text-slate-700 dark:text-slate-200">
                    <Archive className="size-3.5" aria-hidden />
                    بایگانی شده ({faDigits(archived.length)})
                  </p>
                </TableCell>
              </TableRow>
            </>
          ) : null}

          {archived.map((row) => (
            <GroupTableRow
              key={row.key}
              row={row}
              archivedView
              live={live}
              syncTick={syncTick}
              busy={busyKey === row.key}
              onPatch={onPatch}
              onDelete={onDelete}
              onArchive={onArchive}
              onRestore={onRestore}
              onLearners={onLearners}
            />
          ))}

          {onlyArchived ? null : (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={6} className="p-2">
                <AddGroupButton
                  onClick={onAdd}
                  disabled={adding || active.length >= GROUPS_MAX}
                />
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function AddGroupButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-violet-500/40 bg-violet-500/[0.04] py-2.5 text-xs font-black text-violet-700 transition-colors hover:bg-violet-500/10 disabled:opacity-50 dark:border-violet-400/30 dark:bg-violet-400/[0.06] dark:text-violet-200 dark:hover:bg-violet-400/10"
    >
      {disabled ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Plus className="size-4" />
      )}
      افزودن گروه جدید
    </button>
  );
}

/* ————— یک سطر گروه ————— */

function GroupTableRow({
  row,
  archivedView = false,
  live,
  syncTick,
  busy,
  onPatch,
  onDelete,
  onArchive,
  onRestore,
  onLearners,
}: {
  row: GroupEditorRow;
  archivedView?: boolean;
  live: boolean;
  syncTick: number;
  busy: boolean;
  onPatch: (row: GroupEditorRow, patch: GroupEditorPatch) => void | Promise<void>;
  onDelete: (row: GroupEditorRow) => void;
  onArchive: (row: GroupEditorRow) => void;
  onRestore: (row: GroupEditorRow) => void;
  onLearners?: (row: GroupEditorRow) => void;
}) {
  const days = parseDaysOfWeek(row.daysOfWeek);
  const daysLabel =
    days.length === 0
      ? "انتخاب روزها"
      : days.map((d) => WEEK_DAYS[d]?.label ?? "").join("، ");

  return (
    <>
    <TableRow
      className={cn(
        "align-middle",
        archivedView && "bg-slate-500/[0.05] dark:bg-slate-400/[0.06]"
      )}
    >
      {/* — کد گروه — */}
      <TableCell className="p-2">
        <CommitInput
          live={live}
          syncTick={syncTick}
          value={row.title}
          maxLength={60}
          aria-label={`کد گروه`}
          onCommit={(v) => void onPatch(row, { title: v })}
          className="h-9 rounded-lg text-center text-xs font-bold"
        />
      </TableCell>

      {/* — تاریخ شروع دوره — تقویم جلالی — */}
      <TableCell className="p-2">
        <JalaliDateField
          value={row.startDate}
          onChange={(v) => void onPatch(row, { startDate: v })}
          clearable
          placeholder="انتخاب تاریخ"
          ariaLabel={`تاریخ شروع دوره‌ی گروه ${row.title}`}
          className="h-9 justify-center rounded-lg text-[0.7rem]"
        />
      </TableCell>

      {/* — روزهای کلاس — چندانتخابی — */}
      <TableCell className="p-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={cn(
                "h-9 w-full rounded-lg text-[0.7rem] font-bold",
                days.length === 0 && "text-muted-foreground"
              )}
              aria-label={`روزهای کلاس گروه ${row.title}`}
            >
              <CalendarDays className="size-3.5" />
              <span className="truncate">{daysLabel}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-44">
            {WEEK_DAYS.map((d) => (
              <DropdownMenuCheckboxItem
                key={d.index}
                checked={days.includes(d.index)}
                onCheckedChange={(checked) => {
                  const next = checked
                    ? [...days, d.index]
                    : days.filter((x) => x !== d.index);
                  void onPatch(row, { daysOfWeek: daysToCsv(next) });
                }}
                // منوی چندانتخابی با هر تیک بسته نمی‌شود
                onSelect={(e) => e.preventDefault()}
                className="text-xs"
              >
                {d.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>

      {/* — ساعت کلاس — */}
      <TableCell className="p-2">
        <CommitInput
          live={live}
          syncTick={syncTick}
          type="time"
          value={row.time}
          aria-label={`ساعت کلاس گروه ${row.title}`}
          onCommit={(v) => void onPatch(row, { time: v })}
          className="mx-auto h-9 w-full rounded-lg text-center text-xs"
          inputDir="ltr"
        />
      </TableCell>

      {/* — ظرفیت — */}
      <TableCell className="p-2">
        <CommitInput
          live={live}
          syncTick={syncTick}
          type="number"
          value={String(row.capacity)}
          min={0}
          max={GROUP_CAPACITY_MAX}
          aria-label={`ظرفیت گروه ${row.title}`}
          onCommit={(v) => {
            const n = Math.max(0, Math.min(GROUP_CAPACITY_MAX, Math.round(Number(v) || 0)));
            if (n !== row.capacity) void onPatch(row, { capacity: n });
          }}
          className="h-9 w-full rounded-lg text-center text-xs tabular-nums"
        />
      </TableCell>

      {/* — عملیات: فراگیران · بایگانی · حذف — */}
      <TableCell className="p-2">
        <div className="flex items-center justify-center gap-1.5">
          {busy ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : null}
          {onLearners && row.id ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              onClick={() => onLearners(row)}
              className="relative size-9 rounded-lg text-violet-700 hover:bg-violet-500/10 hover:text-violet-800 dark:text-violet-200 dark:hover:bg-violet-400/10"
              title="لیست فراگیران این گروه"
              aria-label={`فراگیران گروه ${row.title}`}
            >
              <Users className="size-4" />
              {row.enrolledCount ? (
                <span className="absolute -top-0.5 -left-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[0.55rem] font-black leading-none text-white dark:bg-violet-400 dark:text-violet-950">
                  {faDigits(row.enrolledCount)}
                </span>
              ) : null}
            </Button>
          ) : null}
          {archivedView ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              onClick={() => onRestore(row)}
              className="size-9 rounded-lg text-slate-600 hover:bg-slate-500/10 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-400/10 dark:hover:text-slate-100"
              title="خروج از بایگانی — گروه دوباره در فرم ثبت‌نام سایت نمایش داده می‌شود"
              aria-label={`خروج از بایگانی گروه ${row.title}`}
            >
              <ArchiveRestore className="size-4" />
            </Button>
          ) : row.id ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              onClick={() => onArchive(row)}
              className="size-9 rounded-lg text-slate-600 hover:bg-slate-500/10 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-400/10 dark:hover:text-slate-100"
              title="بایگانی گروه — از فرم ثبت‌نام سایت خارج می‌شود؛ ثبت‌نام‌هایش می‌مانند"
              aria-label={`بایگانی گروه ${row.title}`}
            >
              <Archive className="size-4" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={() => onDelete(row)}
            className="size-9 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
            title="حذف گروه"
            aria-label={`حذف گروه ${row.title}`}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
    </>
  );
}

/* ————— ورودی متنی با ثبت در «بلور» در حالت زنده ————— */

function CommitInput({
  live,
  syncTick,
  value,
  onCommit,
  inputDir,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "defaultValue"> & {
  live: boolean;
  syncTick: number;
  value: string;
  onCommit: (value: string) => void;
  /** جهت خودِ input (مثلاً ltr برای ساعت) */
  inputDir?: "ltr" | "rtl";
}) {
  const [tick, setTick] = useState(0);
  if (live) {
    return (
      <Input
        key={`${value}-${tick}-${syncTick}`}
        {...props}
        dir={inputDir}
        defaultValue={value}
        onBlur={(e) => {
          const v = e.target.value;
          if (v === value) return;
          // مقدار خالیِ اجباری (کد گروه) به سرور نمی‌رود — ورودی به مقدار قبلی برمی‌گردد
          if (!v.trim() && props.type !== "time") {
            setTick((t) => t + 1);
            return;
          }
          onCommit(v);
        }}
      />
    );
  }
  return (
    <Input
      {...props}
      dir={inputDir}
      value={value}
      onChange={(e) => onCommit(e.target.value)}
    />
  );
}

/** برچسب روزهای هفته برای نمایش در جای‌های دیگر (اختیاری) */
export function groupDaysLabel(csv: string): string {
  const days = parseDaysOfWeek(csv);
  return days.length === 0
    ? ""
    : days.map((d) => WEEK_DAYS[d]?.label ?? "").join("، ");
}
