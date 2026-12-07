"use client";

import * as React from "react";
import { Cake, Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JalaliCalendar } from "@/components/ui/jalali-calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  ageFromBirthDate,
  MAX_AGE_YEARS,
  parseBirthDate,
  toBirthDateString,
} from "@/lib/age";
import { toGregorian, toJalali } from "@/lib/jalali";
import { faDate, faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";

/**
 * JalaliBirthField — انتخاب «تاریخ تولد» از تقویم جلالی شمسی.
 *
 * تفاوت با JalaliDateField:
 *  • روزهای آینده غیرفعال‌اند (تولد نمی‌تواند در آینده باشد) و سقف سن ۱۲۰ سال است.
 *  • انتخاب سریع سال تولد با منوی سال — چون تولد معمولاً سال‌ها عقب‌تر است،
 *    نمای تقویم وقتی مقداری انتخاب نشده با سالِ حدودیِ پیش‌فرض باز می‌شود.
 *  • سنِ دقیقِ محاسبه‌شده از تاریخ تولد کنار دکمه و در پاورقی نمایش داده
 *    می‌شود («۱۴ سال» — سالِ کامل‌شده).
 *
 * مقدار سیمی: رشته‌ی «YYYY-MM-DD» میلادی یا «» (خالی).
 */

export function JalaliBirthField({
  id,
  value,
  onChange,
  placeholder = "انتخاب تاریخ تولد...",
  /** نمایش دکمه‌ی «پاک کردن» برای فیلدهای اختیاری */
  clearable = false,
  /** سالِ شروع تقویم وقتی مقداری انتخاب نشده (حدودی‌ترین سن رایج مخاطب) */
  defaultAge = 15,
  className,
  ariaLabel,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  clearable?: boolean;
  defaultAge?: number;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const parsed = React.useMemo(() => parseBirthDate(value), [value]);
  const age = React.useMemo(() => ageFromBirthDate(value), [value]);

  // بازه‌ی مجاز: از ۱۲۰ سال پیش تا امروز
  const today = React.useMemo(() => new Date(), []);
  const minDate = React.useMemo(() => {
    const d = new Date(today);
    d.setFullYear(d.getFullYear() - MAX_AGE_YEARS);
    return d;
  }, [today]);

  // نمای تقویم (ماه/سال جلالی) — همیشه کنترل‌شده از این‌جا:
  //  • مقدار از قبل انتخاب شده → همان ماهِ مقدار
  //  • خالی → سال حدودیِ پیش‌فرض (مثلاً ۱۵ سال پیش)
  // منوی «سال تولد» و دکمه‌های پیمایش همین نما را جابه‌جا می‌کنند بدون این‌که
  // مقدار انتخابی تغییر کند.
  const [probeJ, setProbeJ] = React.useState(() => {
    if (parsed) {
      const j = toJalali(parsed);
      return { jy: j.jy, jm: j.jm, jd: j.jd };
    }
    return {
      jy: toJalali(today).jy - defaultAge,
      jm: 1,
      jd: 1,
    };
  });
  // مقدار از بیرون عوض شد (مثلاً پاک شد یا اولین انتخاب) → نما دنبال می‌کند
  React.useEffect(() => {
    if (!parsed) return;
    const j = toJalali(parsed);
    setProbeJ((prev) =>
      prev.jy === j.jy && prev.jm === j.jm ? prev : { jy: j.jy, jm: j.jm, jd: j.jd }
    );
  }, [parsed]);
  const probeDate = React.useMemo(
    () => toGregorian(probeJ.jy, probeJ.jm, probeJ.jd),
    [probeJ]
  );

  // سال‌های منوی انتخاب سریع (جدید → قدیم)
  const yearOptions = React.useMemo(() => {
    const current = toJalali(today).jy;
    const list: number[] = [];
    for (let y = current; y >= current - MAX_AGE_YEARS; y -= 1) list.push(y);
    return list;
  }, [today]);

  function pick(date: Date) {
    // نمای خالی را روی ماه انتخابی نگه می‌داریم تا باز شدن بعدی همان‌جا باشد
    const j = toJalali(date);
    setProbeJ({ jy: j.jy, jm: j.jm, jd: j.jd });
    onChange(toBirthDateString(date));
    setOpen(false);
  }

  function clear() {
    onChange("");
    setOpen(false);
  }

  /** سال منو → پرش نمای تقویم به همان سال (ماهِ نما حفظ می‌شود؛ مقدار تغییر نمی‌کند) */
  function jumpYear(jy: number) {
    setProbeJ((prev) => ({ jy, jm: prev.jm, jd: 1 }));
  }

  const label = parsed ? faDate(parsed) : placeholder;
  const selectYear = probeJ.jy;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={ariaLabel ?? label}
          title={label}
          className={cn(
            "flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-input bg-foreground/[0.03] px-3 text-sm font-bold text-foreground transition-colors hover:border-teal-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 disabled:opacity-50 dark:bg-white/[0.04] dark:hover:border-teal-400/40",
            parsed ? "text-foreground" : "text-muted-foreground/70",
            className
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Cake className="size-4 shrink-0 text-teal-600 dark:text-teal-300" />
            <span className="truncate">{label}</span>
          </span>
          {parsed && age != null ? (
            <span className="flex shrink-0 select-none items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[0.6rem] font-black text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
              {faDigits(age)} سال
            </span>
          ) : clearable ? (
            <Eraser
              className="size-3.5 shrink-0 text-muted-foreground/60"
              aria-hidden
            />
          ) : null}
        </button>
      </PopoverTrigger>

      <PopoverContent
        dir="rtl"
        align="start"
        className="w-auto rounded-2xl p-3"
      >
        {/* — انتخاب سریع سال تولد — */}
        <div className="mb-2 flex items-center gap-2 border-b border-foreground/[0.07] pb-2 dark:border-white/[0.07]">
          <label
            htmlFor={`birth-year-${id ?? "field"}`}
            className="shrink-0 text-[0.65rem] font-black text-muted-foreground"
          >
            سال تولد
          </label>
          <select
            id={`birth-year-${id ?? "field"}`}
            value={String(selectYear)}
            onChange={(e) => jumpYear(Number(e.target.value))}
            className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs font-black text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {faDigits(y)}
              </option>
            ))}
          </select>
        </div>

        <JalaliCalendar
          value={parsed ?? today}
          min={minDate}
          max={today}
          onChange={pick}
          view={probeJ}
          onViewChange={(v) => setProbeJ(v)}
        />

        {/* — پاورقی — */}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-2 dark:border-white/[0.07]">
          <p className="min-w-0 truncate text-[0.65rem] font-black text-muted-foreground">
            {parsed
              ? `${faDate(parsed)}${age != null ? ` — ${faDigits(age)} سال` : ""}`
              : placeholder}
          </p>
          {clearable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clear}
              disabled={!parsed}
              className="h-7 shrink-0 rounded-lg px-2.5 text-[0.65rem] font-bold"
            >
              <Eraser className="size-3" />
              پاک کردن
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
