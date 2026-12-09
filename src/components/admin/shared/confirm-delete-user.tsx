"use client";

import { useState } from "react";
import { Archive, Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

/** روش حذف کاربر — normal: حفظ ثبت‌نام‌ها (روش کنونی) | complete: پاک‌سازی کامل */
export type UserDeleteMode = "normal" | "complete";

/**
 * دیالوگ حذف دوسطحیِ کاربر — مدیر پیش از حذف، یکی از دو روش را انتخاب
 * می‌کند (کارت‌های رادیویی) و سپس تایید می‌کند:
 *
 *  • «حذف معمولی» → روش کنونی: حساب حذف می‌شود ولی اطلاعات کاربر
 *    (ثبت‌نام‌ها و مشخصات رکوردها) در دیتابیس حفظ می‌شود.
 *  • «حذف کامل» → حساب و همه‌ی ثبت‌نام‌های او برای همیشه پاک می‌شود؛
 *    با ثبت‌نام مجدد با همان شماره موبایل هیچ داده‌ی قبلی نمی‌بیند و
 *    باید همه‌چیز را از نو وارد کند.
 *
 * فرزند (children) دکمه‌ی راه‌انداز است تا آیکن‌باتن‌های جدول‌ها به آن
 * سپرده شوند (همان الگوی ConfirmDelete).
 */
export function ConfirmDeleteUser({
  title,
  name,
  isTeacher = false,
  onConfirm,
  children,
}: {
  /** عنوان دیالوگ — مثلاً «حذف کاربر» یا «حذف استاد» */
  title: string;
  /** نام نمایشی کاربر برای جمله‌ی توضیح */
  name: string;
  /** حساب استاد — دارایی‌هایش (دوره/کلاس/استریم) در هر دو روش می‌مانند */
  isTeacher?: boolean;
  onConfirm: (mode: UserDeleteMode) => Promise<unknown> | unknown;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<UserDeleteMode>("normal");
  const [pending, setPending] = useState(false);

  function select(next: UserDeleteMode) {
    if (!pending) setMode(next);
  }

  async function handleConfirm(event: React.MouseEvent) {
    // جلوگیری از بسته‌شدن خودکار دیالوگ — تا پایان عملیات باز می‌ماند
    // و فقط با موفقیت (setOpen(false) در انتها) بسته می‌شود
    event.preventDefault();
    if (pending) return;
    setPending(true);
    let success = true;
    try {
      await onConfirm(mode);
    } catch {
      success = false;
    } finally {
      setPending(false);
    }
    if (success) {
      setOpen(false);
      // انتخاب بعدی همیشه از «معمولی» شروع شود
      setMode("normal");
    }
  }

  const options: {
    value: UserDeleteMode;
    label: string;
    description: string;
    icon: React.ReactNode;
  }[] = [
    {
      value: "normal",
      label: "حذف معمولی",
      description:
        "به روش کنونی — حساب کاربری حذف می‌شود ولی اطلاعات کاربر (ثبت‌نام‌ها و مشخصات رکوردها) در دیتابیس حفظ می‌شود.",
      icon: <Archive className="size-4 shrink-0" />,
    },
    {
      value: "complete",
      label: "حذف کامل",
      description:
        "اطلاعات کاربر کاملاً حذف می‌شود — حساب، ثبت‌نام‌ها، دوره‌های قبلی، اقساط و حضور و غیاب. اگر با همان شماره موبایل دوباره ثبت‌نام کند، هیچ داده‌ی قبلی نمی‌بیند و باید همه‌چیز را از نو وارد کند.",
      icon: <Trash2 className="size-4 shrink-0" />,
    },
  ];

  return (
    <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent dir="rtl" className="max-w-md rounded-2xl">
        <AlertDialogHeader className="text-right sm:text-right">
          <AlertDialogTitle className="text-base">{title}</AlertDialogTitle>
          <AlertDialogDescription className="leading-6">
            روش حذف «{name}» را انتخاب کنید:
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div
          role="radiogroup"
          aria-label="روش حذف کاربر"
          className="grid gap-2.5"
        >
          {options.map((opt) => {
            const selected = mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={pending}
                onClick={() => select(opt.value)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border-2 p-3 text-right transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  selected
                    ? "border-destructive/60 bg-destructive/[0.06]"
                    : "border-border hover:border-destructive/30 hover:bg-muted/40"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2",
                    selected
                      ? "border-destructive"
                      : "border-muted-foreground/40"
                  )}
                >
                  {selected ? (
                    <span className="size-1.5 rounded-full bg-destructive" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-black text-foreground">
                    {opt.icon}
                    {opt.label}
                  </span>
                  <span className="mt-1 block text-xs font-medium leading-5 text-muted-foreground">
                    {opt.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {isTeacher ? (
          <AlertDialogDescription className="text-[0.7rem] leading-5">
            دوره‌ها، کلاس‌ها و استریم‌های ساخته‌شده‌ی این استاد در هر دو
            روش باقی می‌مانند (بدون مالکِ استاد).
          </AlertDialogDescription>
        ) : null}

        <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <AlertDialogAction
            dir="rtl"
            onClick={handleConfirm}
            disabled={pending}
            className="bg-destructive/90 font-bold text-white hover:bg-destructive"
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "complete" ? (
              <Trash2 className="size-4" />
            ) : (
              <Archive className="size-4" />
            )}
            {mode === "complete" ? "حذف کامل" : "حذف معمولی"}
          </AlertDialogAction>
          <AlertDialogCancel dir="rtl" disabled={pending}>
            انصراف
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
