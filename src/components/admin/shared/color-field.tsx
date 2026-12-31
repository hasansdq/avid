"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";

/** رنگ hex آیا معتبر است (برای نمایش رنگ‌گیر) */
function isHexColor(v: string): boolean {
  return /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v.trim());
}

/**
 * فیلد انتخاب رنگ — رنگ‌گیر + ورودی متنی.
 * مقادیر غیر hex (مثل rgba) هم پذیرفته می‌شوند؛ رنگ‌گیر فقط برای hex فعال است.
 */
export function ColorField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const hex = isHexColor(value);
  // مقدار قابل نمایش در رنگ‌گیر — اگر ورودی hex نبود، رنگ خنثی
  const pickerValue = useMemo(
    () => (hex ? value.slice(0, 7) : "#000000"),
    [hex, value]
  );

  return (
    <div className="space-y-1.5">
      <span className="block text-[0.7rem] font-bold text-muted-foreground">
        {label}
      </span>
      <div className="flex items-center gap-2">
        <label
          className={cn(
            "relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-border shadow-sm",
            !hex && "opacity-60"
          )}
          style={{ background: hex ? value : "transparent" }}
          title={hex ? "انتخاب رنگ" : "فقط رنگ hex قابل انتخاب با رنگ‌گیر است"}
        >
          <input
            type="color"
            value={pickerValue}
            onChange={(e) => onChange(e.target.value)}
            disabled={!hex}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={`${label} — رنگ‌گیر`}
          />
        </label>
        <input
          type="text"
          dir="ltr"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={40}
          spellCheck={false}
          className="h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 font-mono text-xs text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          aria-label={`${label} — مقدار رنگ`}
        />
      </div>
      {hint ? (
        <p className="text-[0.65rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
