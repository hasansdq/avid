"use client";

import { cn } from "@/lib/utils";

/**
 * فیلد عددی با اسلایدر + ورودی — برای اندازه‌ها، شفافیت‌ها و درصدها.
 * مقدار همیشه صحیح (گام ۱) است.
 */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  unit = "px",
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit?: string;
  step?: number;
  hint?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="space-y-1.5">
      <span className="block text-[0.7rem] font-bold text-muted-foreground">
        {label}
      </span>
      <div className="flex items-center gap-2.5">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-foreground/10 accent-primary"
          aria-label={`${label} — اسلایدر`}
        />
        <div className="flex shrink-0 items-center gap-1">
          <input
            type="number"
            dir="ltr"
            min={min}
            max={max}
            value={value}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onChange(clamp(n));
            }}
            className={cn(
              "h-8 w-16 rounded-lg border border-input bg-transparent px-1.5 text-center font-mono text-xs text-foreground",
              "focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            )}
            aria-label={`${label} — مقدار`}
          />
          <span className="w-6 text-[0.65rem] font-bold text-muted-foreground">
            {unit}
          </span>
        </div>
      </div>
      {hint ? (
        <p className="text-[0.65rem] leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
