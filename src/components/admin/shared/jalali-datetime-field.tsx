"use client";

import * as React from "react";
import { CalendarDays, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { JalaliCalendar } from "@/components/ui/jalali-calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  JALALI_MONTHS,
  toJalali,
  toGregorian,
  jalaliMonthLength,
} from "@/lib/jalali";
import {
  utcToTehranParts,
  tehranPartsToUtc,
  type JalaliDateTimeParts,
} from "@/lib/promo-banner";
import { cn } from "@/lib/utils";

/**
 * JalaliDateTimeField — انتخابگر تاریخ و ساعت به وقت تهران (جلالی).
 *
 *  • مقدار سیمی ISO UTC قطعی است (زمان‌بندی بنر تخفیف).
 *  • نمایش: تاریخ جلالی از تقویم + input ساعت (HH:MM).
 *  • تبدیل با آفست ثابت تهران (+03:30) — مرز روز و سال جلالی دقیق.
 *  • ویرایش: تاریخ ذخیره‌شده دوباره به شمسی/تهران نمایش داده می‌شود.
 */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toFaDigits(s: string): string {
  return s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/** اجزای جلالی از ISO UTC */
function partsFromIso(iso: string | null | undefined): JalaliDateTimeParts | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return utcToTehranParts(d);
}

export function JalaliDateTimeField({
  id,
  value,
  onChange,
  label,
  className,
  error,
  onClear,
  clearLabel = "حذف زمان‌بندی",
}: {
  id?: string;
  /** ISO UTC قطعی — خالی یعنی انتخاب‌نشده */
  value: string;
  /** مقدار جدید (ISO UTC) — رشته‌ی خالی یعنی پاک‌شده */
  onChange: (iso: string) => void;
  label?: string;
  className?: string;
  error?: string | null;
  /** اگر داده شود، دکمه‌ی حذف زمان‌بندی (لغو و فعال‌سازی آنی) نمایش داده می‌شود */
  onClear?: () => void;
  /** متن دکمه‌ی حذف زمان‌بندی */
  clearLabel?: string;
}) {
  const parts = partsFromIso(value);
  const [timeDraft, setTimeDraft] = React.useState(() =>
    parts ? `${pad2(parts.hour)}:${pad2(parts.minute)}` : ""
  );

  // هم‌گام‌سازی نمایش ساعت با مقدار بیرونی (مثلاً بعد از باز شدن دیالوگ ویرایش)
  React.useEffect(() => {
    const p = partsFromIso(value);
    setTimeDraft(p ? `${pad2(p.hour)}:${pad2(p.minute)}` : "");
  }, [value]);

  const dateStr = parts
    ? `${toFaDigits(String(parts.jd))} ${JALALI_MONTHS[parts.jm - 1]} ${toFaDigits(String(parts.jy))}`
    : "";

  /** اعمال اجزای جلالی + ساعت (متن input) → ISO UTC */
  function applyParts(
    base: { jy: number; jm: number; jd: number },
    time: string
  ) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    const hour = match ? Math.min(23, Number(match[1])) : 0;
    const minute = match ? Math.min(59, Number(match[2])) : 0;
    // اعتبار روز ماه
    if (base.jd < 1 || base.jd > jalaliMonthLength(base.jy, base.jm)) {
      onChange("");
      return;
    }
    onChange(tehranPartsToUtc({ ...base, hour, minute }).toISOString());
  }

  /** انتخاب تاریخ جدید از تقویم (Date میلادی نیمه‌شب محلی) + حفظ ساعت فعلی */
  function handleDatePick(date: Date) {
    const j = toJalali(date);
    applyParts({ jy: j.jy, jm: j.jm, jd: j.jd }, timeDraft);
  }

  function handleTimeChange(next: string) {
    setTimeDraft(next);
    if (parts) {
      applyParts({ jy: parts.jy, jm: parts.jm, jd: parts.jd }, next);
    }
  }

  return (
    <div className="space-y-2">
      {label ? (
        <label htmlFor={id} className="text-sm font-bold text-foreground">
          {label}
        </label>
      ) : null}
      <div className="flex items-center gap-2">
        {/* انتخابگر تاریخ جلالی */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              id={id}
              variant="outline"
              className={cn(
                "h-10 flex-1 justify-start rounded-xl text-xs font-bold",
                !dateStr && "text-muted-foreground",
                className
              )}
            >
              <CalendarDays className="size-4 text-teal-600 dark:text-teal-300" />
              {dateStr || "انتخاب تاریخ..."}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <JalaliCalendar
              value={parts ? toGregorian(parts.jy, parts.jm, parts.jd) : new Date()}
              onChange={handleDatePick}
            />
          </PopoverContent>
        </Popover>

        {/* ساعت تهران */}
        <div className="relative">
          <Clock className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="time"
            dir="ltr"
            value={timeDraft}
            onChange={(e) => handleTimeChange(e.target.value)}
            className="h-10 w-[6.5rem] rounded-xl pr-8 text-xs"
            aria-label="ساعت به وقت تهران"
          />
        </div>

        {/* حذف زمان‌بندی — لغو شروع زمان‌دار و فعال‌سازی آنی آزمون */}
        {onClear && value ? (
          <Button
            type="button"
            variant="outline"
            onClick={onClear}
            title={clearLabel}
            aria-label={clearLabel}
            className="h-10 shrink-0 rounded-xl border-destructive/30 px-2.5 text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <X className="size-3.5" />
            <span className="hidden sm:inline">{clearLabel}</span>
          </Button>
        ) : null}
      </div>
      <p className="text-[0.65rem] leading-5 text-muted-foreground">
        تاریخ و ساعت به وقت تهران (IRST) انتخاب و به‌صورت قطعی ذخیره می‌شود.
      </p>
      {error ? (
        <p className="text-[0.7rem] font-bold text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
