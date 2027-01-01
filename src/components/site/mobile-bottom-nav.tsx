"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  getMobileNavIcon,
  mobileNavHrefKind,
  mobileNavIconIsUrl,
  type MobileNavItemData,
} from "@/lib/mobile-nav";
import { cn } from "@/lib/utils";

/**
 * MobileBottomNav — منوی پایین موبایلِ سراسری سایت
 *
 * ظاهر در تمام سایت یکپارچه است و همان نوار پایینِ تختِ پنل کاربران (/panel)
 * است: حاشیه‌ی بالایی نازک، زمینه‌ی کارت با blur، ارتفاع ۶۴px + فضای امن
 * iOS و آیتم‌های مسیر فعال با رنگ برند. متن، مسیر و آیکون آیتم‌ها از ماژول
 * «تنظیمات منوی موبایل» خوانده می‌شود (شماره‌ی تماس، لینک‌های داخلی/خارجی).
 *
 * فضای زیر منو: همین کامپوننت (وقتی نمایش داده می‌شود) یک استایل درون‌خطی
 * تزریق می‌کند که به body در موبایل «ارتفاع منو + حاشیه‌ی تنفس» padding-bottom
 * می‌دهد؛ بنابراین هیچ محتوایی در هیچ صفحه‌ای زیر منو پنهان نمی‌شود و صفحات
 * نیازی به padding اختصاصی برای منو ندارند.
 *
 * منو در /stream/* (اتاق کلاس آنلاین) و /course/* (نوار ثبت‌نام اختصاصی دوره)
 * نمایش داده نمی‌شود.
 */

/** ارتفاع بدنه‌ی منو (px) — بدون فضای امن پایین */
const BAR_H = 64;

export function MobileBottomNav({ items }: { items: MobileNavItemData[] }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  // صفحاتی که منوی پایین در آن‌ها نمایش داده نمی‌شود
  const isStreamRoom = pathname.startsWith("/stream");
  const isCoursePage = pathname.startsWith("/course/");

  // — آیتم‌های دارای مسیر (آیتم خالی حذف می‌شود)، مرتب بر اساس جایگاه —
  const sorted = React.useMemo(
    () =>
      [...items]
        .filter((i) => i.href.trim() !== "")
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [items]
  );

  /** آیا این آیتم برای مسیر جاری فعال است؟ */
  function isActive(item: MobileNavItemData): boolean {
    const kind = mobileNavHrefKind(item.href);
    if (kind !== "internal") return false;
    const href = item.href;
    return href === "/" ? pathname === "/" : pathname.startsWith(href);
  }

  /** در صفحه‌ی اول: کلیک روی «خانه» به‌جای جابه‌جایی، به بالای صفحه اسکرول می‌کند */
  function handleClick(e: React.MouseEvent<HTMLAnchorElement>, item: MobileNavItemData) {
    if (isHome && item.href === "/") {
      e.preventDefault();
      window.scrollTo({ behavior: "smooth", top: 0 });
    }
  }

  if (isStreamRoom || isCoursePage) return null;

  return (
    <>
      {/* تضمین فضای خالی زیر منو در تمام صفحات موبایل — بدون نیاز به padding صفحه‌به‌صفحه */}
      <style
        dangerouslySetInnerHTML={{
          __html: `@media (max-width: 767px){body{padding-bottom:calc(env(safe-area-inset-bottom,0px) + ${BAR_H + 8}px)}}`,
        }}
      />
      <nav
        aria-label="منوی موبایل"
        className="fixed inset-x-0 bottom-0 z-[46] border-t border-border bg-card/95 backdrop-blur-md md:hidden"
      >
        <div
          className="mx-auto flex w-full max-w-md items-stretch px-2 pt-1.5"
          style={{
            height: `calc(${BAR_H}px + env(safe-area-inset-bottom, 0px))`,
            paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.375rem)",
          }}
        >
          {sorted.map((item) => {
            const kind = mobileNavHrefKind(item.href);
            const active = isActive(item);
            const className = cn(
              "group flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
              !active && "transition-colors"
            );
            const inner = (
              <>
                <span
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full transition-colors duration-300",
                    active && "bg-panel-btn/15"
                  )}
                >
                  {mobileNavIconIsUrl(item.icon) ? (
                    <img
                      src={item.icon}
                      alt=""
                      aria-hidden
                      className={cn(
                        "size-5 object-contain transition-opacity duration-300",
                        active ? "opacity-100" : "opacity-75 group-hover:opacity-100"
                      )}
                      draggable={false}
                    />
                  ) : (
                    (() => {
                      const Icon = getMobileNavIcon(item.icon);
                      return (
                        <Icon
                          className={cn(
                            "size-5 transition-colors duration-300",
                            active
                              ? "text-panel-brand"
                              : "text-muted-foreground group-hover:text-foreground"
                          )}
                          strokeWidth={active ? 2.4 : 2}
                        />
                      );
                    })()
                  )}
                </span>
                <span
                  className={cn(
                    "w-full truncate text-center text-[0.6rem] leading-4 transition-colors duration-300",
                    active
                      ? "font-black text-panel-brand"
                      : "font-semibold text-muted-foreground"
                  )}
                >
                  {item.label}
                </span>
              </>
            );

            if (kind === "tel" || kind === "external") {
              return (
                <a
                  key={item.slot}
                  href={item.href}
                  onClick={(e) => handleClick(e, item)}
                  aria-label={item.label}
                  title={item.label}
                  {...(kind === "external"
                    ? { target: "_blank", rel: "noreferrer" }
                    : {})}
                  className={className}
                >
                  {inner}
                </a>
              );
            }
            return (
              <Link
                key={item.slot}
                href={item.href}
                onClick={(e) => handleClick(e, item)}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className={className}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
