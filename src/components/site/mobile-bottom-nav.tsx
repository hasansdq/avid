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
 * MobileBottomNav — منوی پایین اپلیکیشن به سبک «Curved Bottom Navigation»
 *
 * مشخصات ظاهری (بر پایه‌ی مستندات رایج این سبک — ارتفاع ۷۵ تا ۷۶، دکمه‌ی
 * شناور مرکزی، منحنی‌های نرم cubic):
 *  • بدنه‌ی منو با «لبه‌ی بالایی منحنی» و «فرورفتگی مرکزی» (Curved Notch).
 *    شکل با SVG (مسیر cubic-bezier) ترسیم می‌شود و با اندازه‌گیری عرض واقعی
 *    منو، فرورفتگی همیشه دایره‌ای می‌ماند.
 *  • دکمه‌ی مرکزی برجسته: آیتمی که در «جایگاه وسط» (sortOrder=2) قرار دارد
 *    به‌صورت دایره‌ی گرادیانی در فرورفتگی و کمی بالاتر از سطح منو رندر
 *    می‌شود — به‌طور پیش‌فرض «تماس با ما» با آیکون تماس تلفنی و
 *    لینک استاندارد tel: است. همه‌ی دکمه‌ها (حتی دکمه‌ی وسط) از ماژول
 *    «تنظیمات منوی موبایل» قابل جابجایی و ویرایش‌اند: متن، لینک و آیکون
 *    (کلید رجیستری یا SVG آپلودی).
 *  • منو در پایین همه‌ی صفحات اصلی ثابت است (fixed)؛ فقط در اتاق کلاس
 *    آنلاین (/stream/…) و صفحه‌ی تکی دوره (/course/… — که نوار ثبت‌نام
 *    مخصوص خودش را دارد) نمایش داده نمی‌شود.
 *  • فضای امن پایین (iOS notch) رعایت می‌شود و هر گزینه سطح لمسی ≥ ۴۴px دارد.
 */

/* ————— ابعاد استاندارد (px) ————— */
const BAR_H = 76; // ارتفاع بدنه‌ی منو (بدون فضای امن پایین)
const EDGE = 16; // خط لبه‌ی بالایی در دو انتها
const HUMP = 2; // اوج برآمدگی‌های کنار فرورفتگی
const NOTCH_R = 37; // شعاع فرورفتگی مرکزی (Curved Notch)
const CORNER = 28; // شعاع گوشه‌های نرم
const BTN = 60; // قطر دکمه‌ی مرکزی
const CENTER_GAP = 98; // عرض جای خالی مرکزی برای دکمه
const ROW_H = 64; // ارتفاع ردیف گزینه‌ها (از پایین بدنه)

/**
 * مسیر SVG بدنه‌ی منو — از گوشه‌ی بالا-راست (RTL) آغاز، با منحنی‌های نرم به
 * سمت مرکز بالا می‌رود، در فرورفتگی نیم‌دایره‌ای فرو می‌نشیند و سپس به
 * گوشه‌ی مقابل می‌رسد؛ گوشه‌های بدنه نرم (CORNER) هستند.
 * وقتی notched=false (بدون دکمه‌ی مرکزی)، فقط یک برآمدگی ملایم مرکزی رسم می‌شود.
 */
function barPath(w: number, notched: boolean): string {
  const cx = w / 2;
  const r = CORNER;
  const h = BAR_H;
  const e = EDGE;
  const p = HUMP;
  const top = notched
    ? [
        `M ${r} ${e}`,
        `C ${cx - 150} ${e} ${cx - 104} ${p} ${cx - NOTCH_R - 30} ${p}`,
        `C ${cx - NOTCH_R - 12} ${p} ${cx - NOTCH_R} ${e - 6} ${cx - NOTCH_R} ${e}`,
        `A ${NOTCH_R} ${NOTCH_R} 0 0 0 ${cx + NOTCH_R} ${e}`,
        `C ${cx + NOTCH_R} ${e - 6} ${cx + NOTCH_R + 12} ${p} ${cx + NOTCH_R + 30} ${p}`,
        `C ${cx + 104} ${p} ${cx + 150} ${e} ${w - r} ${e}`,
      ].join(" ")
    : [
        `M ${r} ${e}`,
        `C ${cx - 130} ${e} ${cx - 70} ${p} ${cx} ${p}`,
        `C ${cx + 70} ${p} ${cx + 130} ${e} ${w - r} ${e}`,
      ].join(" ");
  return [
    top,
    `Q ${w} ${e} ${w} ${e + r}`,
    `V ${h - r}`,
    `Q ${w} ${h} ${w - r} ${h}`,
    `H ${r}`,
    `Q 0 ${h} 0 ${h - r}`,
    `V ${e + r}`,
    `Q 0 ${e} ${r} ${e}`,
    "Z",
  ].join(" ");
}

/** ماسک CSS با همان مسیر — برای لایه‌ی شیشه‌ای (backdrop-blur) دقیقاً در شکل منو */
function shapeMask(d: string, w: number): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${BAR_H}' ` +
    `preserveAspectRatio='none'><path d='${d}' fill='black'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** آیکون آیتم — کلید رجیستری (lucide) یا فایل SVG/تصویر آپلودی */
function NavIcon({
  icon,
  className,
  strokeWidth,
}: {
  icon: string;
  className?: string;
  strokeWidth?: number;
}) {
  if (mobileNavIconIsUrl(icon)) {
    return (
      <img
        src={icon}
        alt=""
        aria-hidden
        className={cn("object-contain", className)}
        draggable={false}
      />
    );
  }
  const Comp = getMobileNavIcon(icon);
  return <Comp className={className} strokeWidth={strokeWidth} />;
}

export function MobileBottomNav({ items }: { items: MobileNavItemData[] }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  // صفحاتی که منوی پایین در آن‌ها نمایش داده نمی‌شود
  const isStreamRoom = pathname.startsWith("/stream");
  const isCoursePage = pathname.startsWith("/course/");

  // — چیدمان منو: مرتب بر اساس جایگاه؛ آیتمِ جایگاه وسط = دکمه‌ی برجسته —
  const sorted = React.useMemo(
    () =>
      [...items]
        .filter((i) => i.href.trim() !== "" || i.slot === "call")
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [items]
  );
  const centerItem = sorted.find(
    (i) => i.sortOrder === 2 && i.href.trim() !== ""
  );
  const sideItems = sorted.filter(
    (i) => i !== centerItem && i.href.trim() !== ""
  );
  // نیمه‌ی اول کنارِ فرورفتگی، نیمه‌ی دوم بعد از آن (۴ آیتم → ۲+۲)
  const firstCount = Math.ceil(sideItems.length / 2);
  const notched = !!centerItem;

  // عرض واقعی بدنه‌ی منو — تا مسیر منحنی و فرورفتگی بدون کشیدگی ترسیم شود
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(360);
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () =>
      setWidth(Math.max(280, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** آیا این آیتم برای مسیر جاری فعال است؟ */
  function isActive(item: MobileNavItemData): boolean {
    const kind = mobileNavHrefKind(item.href);
    if (kind !== "internal") return false;
    const href = item.href;
    return href === "/" ? pathname === "/" : pathname.startsWith(href);
  }

  /** در صفحه‌ی اول: کلیک روی «خانه» به‌جای جابه‌جایی، به بالای صفحه اسکرول می‌کند */
  function handleClick(e: React.MouseEvent<HTMLAnchorElement>, item: MobileNavItemData) {
    if (
      isHome &&
      item.href === "/" &&
      item.sortOrder !== 2
    ) {
      e.preventDefault();
      window.scrollTo({ behavior: "smooth", top: 0 });
    }
  }

  function renderItem(item: MobileNavItemData) {
    const active = isActive(item);
    const kind = mobileNavHrefKind(item.href);
    const className = cn(
      "group flex h-full min-w-0 flex-1 flex-col items-center justify-end pb-2 outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 rounded-2xl",
      !active && "transition-colors"
    );
    const inner = (
      <>
        <span className="relative flex size-9 items-center justify-center">
          {/* نشانگر فعال — دایره‌ی گرادیانی با انیمیشن نرم (ease-out) */}
          <span
            aria-hidden
            className={cn(
              "absolute inset-0 rounded-full bg-gradient-to-l from-teal-400 to-emerald-500 shadow-md shadow-teal-500/30 transition-all duration-300 ease-out dark:from-teal-300 dark:to-emerald-400",
              active ? "scale-100 opacity-100" : "scale-50 opacity-0"
            )}
          />
          <NavIcon
            icon={item.icon}
            className={cn(
              "relative size-[1.15rem] transition-colors duration-300",
              mobileNavIconIsUrl(item.icon)
                ? active
                  ? "opacity-100"
                  : "opacity-75 group-hover:opacity-100"
                : active
                  ? "text-teal-950"
                  : "text-muted-foreground group-hover:text-foreground group-active:text-foreground"
            )}
            strokeWidth={active ? 2.6 : 2.2}
          />
        </span>
        <span
          className={cn(
            "mt-0.5 w-full truncate text-center text-[0.6rem] leading-4 transition-colors duration-300",
            active
              ? "font-black text-teal-700 dark:text-teal-300"
              : "font-semibold text-muted-foreground"
          )}
        >
          {item.label}
        </span>
      </>
    );

    // لینک تماس یا لینک خارجی → <a> ساده
    if (kind === "tel" || kind === "external") {
      return (
        <a
          key={item.slot}
          href={item.href}
          onClick={(e) => handleClick(e, item)}
          aria-label={item.label}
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
  }

  if (isStreamRoom || isCoursePage) return null;

  // — پنل کاربران: همین منو با ظاهر تختِ هم‌رنگ پنل (بدون منوی تکراری)؛
  //   آیتم‌ها، مسیرها و شماره‌ی تماس همان تنظیمات فعلی منوی موبایل است —
  if (pathname === "/panel") {
    return <PanelBottomBar items={sorted.filter((i) => i.href.trim() !== "")} />;
  }

  const d = barPath(width, notched);
  const mask = shapeMask(d, width);

  /** دکمه‌ی برجسته‌ی وسط — در فرورفتگی منحنی، با حاشیه‌ی نازک هم‌رنگ تم */
  function renderCenter(item: MobileNavItemData) {
    const kind = mobileNavHrefKind(item.href);
    const className =
      "group absolute left-1/2 z-10 -translate-x-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60";
    const style = { top: EDGE - BTN / 2, width: BTN, height: BTN };
    const inner = (
      <>
        {/* هاله‌ی نرم زیر دکمه */}
        <span
          aria-hidden
          className="absolute inset-0 scale-125 rounded-full bg-teal-500/35 blur-lg transition-transform duration-300 ease-out dark:bg-teal-400/25"
        />
        <span
          className={cn(
            "relative flex size-full items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-lg shadow-teal-500/40 transition-transform duration-300 ease-out group-hover:scale-105 group-active:scale-95 dark:from-teal-300 dark:to-emerald-400",
            // حاشیه‌ی نازک (۳px) با رنگ تم — فیروزه‌ای سایت
            "ring-[3px] ring-teal-500/80 dark:ring-teal-300/80"
          )}
        >
          <NavIcon icon={item.icon} className="size-6" strokeWidth={2.4} />
        </span>
      </>
    );
    if (kind === "internal") {
      return (
        <Link
          href={item.href}
          aria-label={item.label}
          title={item.label}
          className={className}
          style={style}
        >
          {inner}
        </Link>
      );
    }
    return (
      <a
        href={item.href}
        aria-label={item.label}
        title={item.label}
        {...(kind === "external" ? { target: "_blank", rel: "noreferrer" } : {})}
        className={className}
        style={style}
      >
        {inner}
      </a>
    );
  }

  return (
    <nav
      aria-label="منوی موبایل"
      className="fixed inset-x-0 bottom-0 z-[46] mx-auto w-full max-w-full md:hidden"
    >
      <div className="mx-auto w-full max-w-md px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]">
        <div
          ref={boxRef}
          className="relative"
          style={{ height: BAR_H, direction: "ltr" }}
        >
          {/* ————— لایه‌ی ۱: بدنه با سایه‌ی نرم (drop-shadow در همان شکل منحنی) ————— */}
          <svg
            aria-hidden
            className="absolute inset-0 h-full w-full overflow-visible text-background/95 dark:text-[#050b09]/95"
            style={{ filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.20))" }}
            viewBox={`0 0 ${width} ${BAR_H}`}
            preserveAspectRatio="none"
          >
            <path d={d} fill="currentColor" />
          </svg>

          {/* ————— لایه‌ی ۲: شیشه‌ی مات (backdrop-blur) دقیقاً در شکل منو ————— */}
          <div
            aria-hidden
            className="absolute inset-0 bg-white/55 backdrop-blur-xl dark:bg-white/[0.045]"
            style={{
              WebkitMaskImage: mask,
              maskImage: mask,
              WebkitMaskSize: "100% 100%",
              maskSize: "100% 100%",
              WebkitMaskRepeat: "no-repeat",
              maskRepeat: "no-repeat",
            }}
          />

          {/* ————— لایه‌ی ۳: خط لبه‌ی ظریف روی منحنی ————— */}
          <svg
            aria-hidden
            className="absolute inset-0 h-full w-full overflow-visible text-foreground/[0.08] dark:text-white/[0.1]"
            viewBox={`0 0 ${width} ${BAR_H}`}
            preserveAspectRatio="none"
          >
            <path d={d} fill="none" stroke="currentColor" strokeWidth={1.25} />
          </svg>

          {/* ————— ردیف گزینه‌ها: نیمه‌ی اول · جای مرکزی · نیمه‌ی دوم ————— */}
          <div
            className="absolute inset-x-0 bottom-0 flex items-stretch"
            style={{ height: ROW_H, direction: "rtl" }}
          >
            {sideItems.slice(0, firstCount).map(renderItem)}
            <span aria-hidden className="shrink-0" style={{ width: CENTER_GAP }} />
            {sideItems.slice(firstCount).map(renderItem)}
          </div>

          {/* ————— دکمه‌ی برجسته‌ی وسط — در فرورفتگی، کمی بالاتر از سطح منو ————— */}
          {centerItem ? renderCenter(centerItem) : null}
        </div>
      </div>
    </nav>
  );
}

/**
 * PanelBottomBar — نوار پایین تختِ صفحه‌ی پنل کاربران (/panel).
 *
 * همان آیتم‌های منوی موبایل (متن، مسیر، آیکون و شماره‌ی تماس از تنظیمات فعلی)
 * با ظاهر هم‌رنگ تم پنل: حاشیه‌ی ۱ پیکسل، زمینه‌ی کارت، ارتفاع ۶۴px و احترام به
 * فضای امن پایین (iOS). آیتمِ مسیر فعال (/panel) با رنگ برند پنل برجسته می‌شود.
 * این شاخه در خودِ MobileBottomNav رندر می‌شود تا منوی تکراری ساخته نشود.
 */
function PanelBottomBar({ items }: { items: MobileNavItemData[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="منوی موبایل"
      className="fixed inset-x-0 bottom-0 z-[46] border-t border-border bg-card/95 backdrop-blur-md md:hidden"
    >
      <div
        className="mx-auto flex w-full max-w-md items-stretch px-2 pt-1.5"
        style={{
          height: "calc(64px + env(safe-area-inset-bottom, 0px))",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.375rem)",
        }}
      >
        {items.map((item) => {
          const kind = mobileNavHrefKind(item.href);
          const active =
            kind === "internal" &&
            (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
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
                <NavIcon
                  icon={item.icon}
                  className={cn(
                    "size-5 transition-colors duration-300",
                    mobileNavIconIsUrl(item.icon)
                      ? active
                        ? "opacity-100"
                        : "opacity-75 group-hover:opacity-100"
                      : active
                        ? "text-panel-brand"
                        : "text-muted-foreground group-hover:text-foreground"
                  )}
                  strokeWidth={active ? 2.4 : 2}
                />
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
  );
}
