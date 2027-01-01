"use client";

import type { LucideIcon } from "lucide-react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { faDigits } from "@/lib/fa";

/**
 * PanelStatsSidebar — سایدبار آماری سمت راست پنل کاربر (فقط دسکتاپ)
 *
 * در نسخه‌ی دسکتاپ، کارت‌های آماریِ قابل کلیک (دوره‌ها، تکالیف، آزمون‌ها،
 * گواهینامه‌ها، پرداخت‌ها و…) به‌صورت «لیستی» در این سایدبار نمایش داده
 * می‌شوند؛ همان جایگاهی که در پنل مدیر کل هست. ارتفاع و چیدمان هر آیتم
 * دقیقاً مطابق آیتم‌های سایدبار پنل مدیر است:
 *   px-3 py-2.5 + text-sm → ارتفاع ۴۰px، آیکون ۴.۵، عنوان، شمارنده در انتها.
 *
 * آیتم فعال: زمینه‌ی کم‌رنگ + نوار نشانگر در لبه‌ی شروع (مطابق پنل مدیر) و
 * آیکونِ هم‌رنگ همان بخش. در موبایل رندر نمی‌شود (کارت‌های ردیفی جایگزین‌اند).
 */

export interface PanelStatsSidebarItem {
  key: string;
  label: string;
  icon: LucideIcon;
  /** رنگ اختصاصی بخش (hex) — برای آیکون و حالت فعال */
  color: string;
  /** شمارنده — null = در حال دریافت، "error" = خطا، عدد = مقدار */
  count: number | null | "error";
}

export function PanelStatsSidebar({
  items,
  active,
  onSelect,
  ariaLabel = "بخش‌های پنل کاربر",
  className,
}: {
  items: PanelStatsSidebarItem[];
  active: string;
  onSelect: (key: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <aside className={cn("md:sticky md:top-20 md:self-start", className)} aria-label={ariaLabel}>
      <nav
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-col gap-1 rounded-[20px] border border-border bg-card p-2"
      >
        {items.map((item) => {
          const isActive = active === item.key;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(item.key)}
              className={cn(
                "group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "text-accent-foreground"
                  : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
              )}
              style={
                isActive
                  ? { backgroundColor: `color-mix(in srgb, ${item.color} 12%, transparent)` }
                  : undefined
              }
            >
              {isActive ? (
                <span
                  aria-hidden
                  className="absolute inset-y-1.5 start-0 w-0.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
              ) : null}
              <Icon
                aria-hidden
                className={cn("size-4.5 shrink-0 transition-colors")}
                style={{ color: isActive ? item.color : undefined }}
                strokeWidth={2}
              />
              <span className="min-w-0 flex-1 truncate text-start">{item.label}</span>
              <span
                className={cn(
                  "shrink-0 text-sm font-black tabular-nums",
                  isActive ? "" : "text-muted-foreground"
                )}
                style={isActive ? { color: item.color } : undefined}
              >
                {item.count === null ? (
                  <Loader2 className="size-4 animate-spin opacity-60" />
                ) : item.count === "error" ? (
                  <span title="خطا در دریافت اطلاعات">—</span>
                ) : (
                  faDigits(item.count)
                )}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
