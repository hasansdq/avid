"use client";

/**
 * قابلیت‌های جدول‌های پنل مدیریت — خط جداکننده‌ی نازک بین ستون‌ها و تغییر
 * عرض ستون با کشیدن خط مرزی.
 *
 * روش: بدون تزریق گره‌ی DOM (تا با رندر مجدد React تداخل نداشته باشد) — روی
 * هر «th» ناحیه‌ی مرزیِ سمت انتهای خط (در RTL: لبه‌ی چپ) با pointerdown شناسایی
 * می‌شود؛ با شروع کشیدن، چیدمان جدول «fixed» و عرض همه‌ی ستون‌ها صریح می‌شود،
 * سپس ستونِ کشیده‌شده تغییر می‌کند و ستون مجاور آن را جبران می‌کند تا عرض کل
 * جدول ثابت بماند (اگر ستون مجاور به حداقل برسد، جدیل بزرگ‌تر می‌شود و کانتینر
 * اسکرول افقی می‌گیرد). عرض‌ها در localStorage (به ازای مسیر + متن سرستون‌ها)
 * ذخیره و پس از باز شدن دوباره اعمال می‌شوند.
 */

import { createContext, useEffect, useRef } from "react";

/** فعال‌سازی قابلیت‌ها برای همه‌ی جدول‌های داخل اینProvider (پنل مدیریت) */
export const TableFeaturesContext = createContext(false);

const MIN_COL = 56;
const EDGE_PX = 7;
const TOUCH_EDGE_PX = 18;
const STORE_PREFIX = "avid.colwidths:";

type Th = HTMLTableHeaderCellElement;

function headerCells(table: HTMLTableElement): Th[] {
  return Array.from(table.querySelectorAll<Th>("thead tr:first-child th"));
}

function isRtl(table: HTMLTableElement): boolean {
  return getComputedStyle(table).direction === "rtl";
}

function storageKey(table: HTMLTableElement): string {
  const heads = headerCells(table).map((th) =>
    (th.textContent ?? "").replace(/[۰-۹٠-٩0-9]/g, "").trim()
  );
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  return `${STORE_PREFIX}${path}:${heads.join("|")}`;
}

/** قفل چیدمان — همه‌ی ستون‌ها عرض صریح می‌گیرند و جدول عرض ثابت */
function lockColumns(table: HTMLTableElement, ths: Th[], widths: number[]) {
  table.style.tableLayout = "fixed";
  ths.forEach((th, i) => {
    th.style.width = `${widths[i]}px`;
  });
  table.style.width = `${widths.reduce((a, b) => a + b, 0)}px`;
  table.setAttribute("data-columns-locked", "");
}

export function useColumnResize<T extends HTMLTableElement>(enabled: boolean) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const table = ref.current;
    if (!table || !enabled) return;

    table.setAttribute("data-resizable-table", "");
    let raf = 0;

    /** اعمال عرض‌های ذخیره‌شده (فقط وقتی تعداد ستون‌ها یکی باشد) */
    let finishDrag: (() => void) | undefined;
    const restore = () => {
      if (finishDrag) return;
      const ths = headerCells(table);
      if (ths.length < 2) return;
      try {
        const raw = window.localStorage.getItem(storageKey(table));
        if (!raw) return;
        const widths: unknown = JSON.parse(raw);
        if (
          !Array.isArray(widths) ||
          widths.length !== ths.length ||
          // عرض ذخیره‌شده‌ی معتبر: عدد مثبت منطقی (ستون‌های باریک مثل آیکون ۴۰px)
          !widths.every((w) => typeof w === "number" && w >= 24 && w <= 4000)
        ) {
          return;
        }
        table.style.tableLayout = "fixed";
        ths.forEach((th, i) => {
          th.style.width = `${(widths as number[])[i]}px`;
        });
        table.setAttribute("data-columns-locked", "");
      } catch {
        /* localStorage در دسترس نیست */
      }
    };

    /** نزدیکی نشانگر به خط مرزی انتهای ستون */
    const edgeDistance = (e: { clientX: number; pointerType: string }, th: Th) => {
      const rect = th.getBoundingClientRect();
      const edge = isRtl(table) ? rect.left : rect.right;
      const zone = e.pointerType === "touch" ? TOUCH_EDGE_PX : EDGE_PX;
      return { near: Math.abs(e.clientX - edge) <= zone, zone };
    };

    const setHover = (th: Th | null) => {
      if (table.hasAttribute("data-resizing")) return;
      headerCells(table).forEach((c, i, arr) => {
        const on = c === th && i < arr.length - 1;
        if (on) c.setAttribute("data-resize-hover", "");
        else c.removeAttribute("data-resize-hover");
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as Element | null;
      const th = target?.closest?.("th") as Th | null;
      if (!th || !table.contains(th)) {
        setHover(null);
        return;
      }
      const { near } = edgeDistance(e, th);
      th.style.cursor = near ? "col-resize" : "";
      setHover(near ? th : null);
    };

    const onPointerLeave = () => setHover(null);

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as Element | null;
      const th = target?.closest?.("th") as Th | null;
      if (!th || !table.contains(th)) return;
      const ths = headerCells(table);
      const i = ths.indexOf(th);
      // آخرین ستون (لبه‌ی بیرونی جدول) دستگیره ندارد
      if (i < 0 || i === ths.length - 1) return;
      const { near } = edgeDistance(e, th);
      if (!near) return;
      e.preventDefault();

      const rtl = isRtl(table);
      const widths = ths.map((c) => c.getBoundingClientRect().width);
      lockColumns(table, ths, widths);
      const baseTotal = widths.reduce((a, b) => a + b, 0);
      const startX = e.clientX;
      const startW = widths[i];
      const nb = ths[i + 1];
      const nbStart = widths[i + 1];
      let moved = false;

      if (finishDrag) return;
      setHover(null);
      table.setAttribute("data-resizing", "");
      th.setAttribute("data-resizing-col", "");
      const prevSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";

      const onMove = (ev: PointerEvent) => {
        const delta = rtl ? startX - ev.clientX : ev.clientX - startX;
        const newW = Math.max(MIN_COL, startW + delta);
        const actual = newW - startW;
        th.style.width = `${newW}px`;
        let nbW = nbStart - actual;
        let extra = 0;
        if (nbW < MIN_COL) {
          extra = MIN_COL - nbW;
          nbW = MIN_COL;
        }
        nb.style.width = `${nbW}px`;
        table.style.width = `${baseTotal + extra}px`;
        moved = true;
      };

      const onUp = () => {
        finishDrag = undefined;
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("blur", onUp);
        window.removeEventListener("pointermove", onMove);
        table.removeAttribute("data-resizing");
        th.removeAttribute("data-resizing-col");
        document.body.style.userSelect = prevSelect;
        document.body.style.cursor = prevCursor;
        if (moved) {
          try {
            window.localStorage.setItem(
              storageKey(table),
              JSON.stringify(headerCells(table).map((c) => Math.round(parseFloat(c.style.width) || 0)))
            );
          } catch {
            /* ذخیره‌سازی در دسترس نیست */
          }
        }
      };

      finishDrag = onUp;
      window.addEventListener("blur", onUp);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
      window.addEventListener("pointercancel", onUp, { once: true });
    };

    // بازگردانی عرض‌ها پس از چیدمان اولیه + هنگام تغییر سرستون‌ها
    raf = requestAnimationFrame(restore);
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(restore);
    });
    observer.observe(table, { childList: true, subtree: true });

    table.addEventListener("pointerdown", onPointerDown);
    table.addEventListener("pointermove", onPointerMove);
    table.addEventListener("pointerleave", onPointerLeave);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      finishDrag?.();
      table.removeEventListener("pointerdown", onPointerDown);
      table.removeEventListener("pointermove", onPointerMove);
      table.removeEventListener("pointerleave", onPointerLeave);
      table.removeAttribute("data-resizable-table");
    };
  }, [enabled]);

  return ref;
}
