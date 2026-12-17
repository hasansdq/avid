"use client";

/**
 * ویژگی‌های بلوکی ویرایشگر غنی — جهت نوشتار (RTL/LTR) و تورفتگی پاراگراف.
 *
 *  • dir: روی پاراگراف/تیتر ذخیره می‌شود (dir="rtl" | dir="ltr") و در
 *    پاک‌سازی سرور هم مجاز است؛ جهت پیش‌فرض محتوا RTL است.
 *  • data-indent: سطح تورفتگی ۰ تا ۸ (با CSS منطقی padding-inline-start
 *    رندر می‌شود — در RTL و LTR درست کار می‌کند)
 */

import { Extension } from "@tiptap/core";

const INDENT_MIN = 0;
const INDENT_MAX = 8;

/** نودهای بلوکی که جهت/تورفتگی می‌پذیرند */
export const RICH_BLOCK_TYPES = ["paragraph", "heading"] as const;

function clampIndent(v: number): number {
  if (!Number.isFinite(v)) return INDENT_MIN;
  return Math.max(INDENT_MIN, Math.min(INDENT_MAX, Math.round(v)));
}

export const RichBlockAttrs = Extension.create({
  name: "richBlockAttrs",

  addGlobalAttributes() {
    return [
      {
        types: [...RICH_BLOCK_TYPES],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => {
              const v = element.getAttribute("dir");
              return v === "rtl" || v === "ltr" ? v : null;
            },
            renderHTML: (attributes) =>
              attributes.dir ? { dir: attributes.dir } : {},
          },
          indent: {
            default: 0,
            parseHTML: (element) =>
              clampIndent(
                parseInt(element.getAttribute("data-indent") ?? "0", 10) || 0,
              ),
            renderHTML: (attributes) =>
              attributes.indent
                ? { "data-indent": String(attributes.indent) }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setBlockDirection:
        (dir: "rtl" | "ltr") =>
        ({ state, dispatch, tr }) => {
          const { from, to } = state.selection;
          let touched = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (
              node.isBlock &&
              (RICH_BLOCK_TYPES as readonly string[]).includes(node.type.name)
            ) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, dir });
              touched = true;
            }
          });
          if (!touched) return false;
          if (dispatch) dispatch(tr.scrollIntoView());
          return true;
        },
      indentBlock:
        (delta: number) =>
        ({ state, dispatch, tr }) => {
          const { from, to } = state.selection;
          let touched = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (
              node.isBlock &&
              (RICH_BLOCK_TYPES as readonly string[]).includes(node.type.name)
            ) {
              const next = clampIndent(
                Number(node.attrs.indent ?? 0) + (delta >= 0 ? 1 : -1),
              );
              if (next !== Number(node.attrs.indent ?? 0)) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
                touched = true;
              }
            }
          });
          if (!touched) return false;
          if (dispatch) dispatch(tr.scrollIntoView());
          return true;
        },
    };
  },
});

/* ————————————————————————— تعریف تایپ دستورها ————————————————————————— */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    richBlockAttrs: {
      /** تنظیم جهت نوشتار بلوک‌های انتخاب‌شده */
      setBlockDirection: (dir: "rtl" | "ltr") => ReturnType;
      /** افزایش/کاهش تورفتگی بلوک‌های انتخاب‌شده */
      indentBlock: (delta: number) => ReturnType;
    };
  }
}
