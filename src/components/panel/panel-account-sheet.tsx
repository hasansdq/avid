"use client";

import * as React from "react";
import {
  CalendarClock,
  GraduationCap,
  IdCard,
  Loader2,
  LogOut,
  Pencil,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { faDate, faDigits } from "@/lib/fa";
import type { PanelUser } from "@/components/panel/types";

/**
 * PanelAccountSheet — پنجره‌ی «جزئیات حساب» که با لمس کارت حساب باز می‌شود.
 *
 *  • موبایل (<sm): شیت پایین‌کشیدنی با دستگیره‌ی بالا، احترام به فضای امن پایین
 *  • دسکتاپ (≥sm): دیالوگ وسط‌چین
 *
 * محتوا در هر دو حالت یکی است: نام و نقش، شمارهٔ تلفن، تاریخ عضویت، کد ملی
 * (با ویرایش)، دکمه‌ی زیرمجموعه‌ها (در صورت وجود) و خروج از حساب.
 */

/** آیا نمایشگر در عرض دسکتاپ است؟ — برای انتخاب دیالوگ/شیت */
function useIsDesktop(): boolean {
  const [desktop, setDesktop] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

const ROW =
  "flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-3";

function DetailRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={ROW}>
      <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-muted-foreground">
        <span className="shrink-0 text-panel-brand">{icon}</span>
        <span className="select-none">{label}</span>
      </span>
      <span className="min-w-0 text-left text-sm font-bold text-foreground">
        {children}
      </span>
    </div>
  );
}

function AccountDetailsBody({
  user,
  nationalId,
  onEditNationalId,
  onLogout,
  loggingOut,
  subordinatesButton,
}: {
  user: PanelUser;
  nationalId: string | null;
  onEditNationalId: () => void;
  onLogout: () => void;
  loggingOut: boolean;
  subordinatesButton: React.ReactNode;
}) {
  const fullName = `${user.firstName} ${user.lastName}`.trim() || "کاربر";
  return (
    <div className="flex flex-col gap-2">
      {/* نام + نشان‌ها */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {user.role === "teacher" ? (
            <span className="inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-2.5 py-0.5 text-[0.65rem] font-black text-panel-brand">
              <GraduationCap className="size-3" />
              استاد
            </span>
          ) : null}
          <span className="inline-flex select-none items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[0.65rem] font-black text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
            <ShieldCheck className="size-3" />
            شماره تاییدشده
          </span>
        </div>
        {subordinatesButton}
      </div>

      <DetailRow
        icon={<Phone className="size-4" />}
        label="شماره تلفن"
      >
        <span dir="ltr" className="tabular-nums">
          {faDigits(user.phone)}
        </span>
      </DetailRow>

      <DetailRow
        icon={<CalendarClock className="size-4" />}
        label="تاریخ عضویت"
      >
        {faDate(user.createdAt)}
      </DetailRow>

      {/* کد ملی + ویرایش */}
      <DetailRow icon={<IdCard className="size-4" />} label="کد ملی">
        <span className="flex items-center gap-2">
          <span dir="ltr" className="tabular-nums">
            {nationalId ? faDigits(nationalId) : "ثبت نشده"}
          </span>
          <button
            type="button"
            onClick={onEditNationalId}
            aria-label="ویرایش کد ملی"
            title="ویرایش کد ملی"
            className="flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:border-panel-brand/50 hover:text-panel-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Pencil className="size-3.5" />
          </button>
        </span>
      </DetailRow>

      {/* خروج */}
      <Button
        type="button"
        variant="outline"
        onClick={onLogout}
        disabled={loggingOut}
        className="mt-2 h-11 w-full rounded-xl border-red-500/30 bg-red-500/[0.06] text-sm font-black text-red-600 transition-colors hover:bg-red-500/10 dark:border-red-400/30 dark:bg-red-400/[0.08] dark:text-red-300 dark:hover:bg-red-400/15"
      >
        {loggingOut ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <LogOut className="size-4" />
        )}
        خروج از حساب
      </Button>
    </div>
  );
}

export function PanelAccountSheet({
  open,
  onOpenChange,
  user,
  nationalId,
  onEditNationalId,
  onLogout,
  loggingOut,
  subordinatesButton,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: PanelUser;
  nationalId: string | null;
  onEditNationalId: () => void;
  onLogout: () => void;
  loggingOut: boolean;
  subordinatesButton: React.ReactNode;
}) {
  const desktop = useIsDesktop();
  const fullName = `${user.firstName} ${user.lastName}`.trim() || "کاربر";

  /** ویرایش کد ملی — شیت بسته می‌شود تا دیالوگ ویرایش باز شود */
  const handleEditNid = () => {
    onOpenChange(false);
    // یک فریم صبر: بستن شیت و باز شدن دیالوگ ویرایش هم‌زمان نشوند
    requestAnimationFrame(() => onEditNationalId());
  };

  const body = (
    <AccountDetailsBody
      user={user}
      nationalId={nationalId}
      onEditNationalId={handleEditNid}
      onLogout={onLogout}
      loggingOut={loggingOut}
      subordinatesButton={subordinatesButton}
    />
  );

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          dir="rtl"
          className="max-w-md gap-4 rounded-[20px] border-border bg-dialog p-6 [&>button]:rounded-full [&>button]:text-muted-foreground"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-black text-foreground">
              {fullName}
            </DialogTitle>
            <DialogDescription className="text-xs leading-6">
              جزئیات حساب کاربری شما
            </DialogDescription>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        dir="rtl"
        side="bottom"
        className="mx-auto max-w-md rounded-t-[20px] border-border bg-dialog px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] [&>button]:top-3 [&>button]:left-3"
      >
        {/* دستگیره‌ی بالا — نشانگر کشیدنی بودن */}
        <span
          aria-hidden
          className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-border"
        />
        <SheetHeader className="pb-1">
          <SheetTitle className="text-base font-black text-foreground">
            {fullName}
          </SheetTitle>
          <SheetDescription className="text-xs leading-6">
            جزئیات حساب کاربری شما
          </SheetDescription>
        </SheetHeader>
        {body}
      </SheetContent>
    </Sheet>
  );
}
