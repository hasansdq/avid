"use client";

/**
 * نود فرمول ریاضی برای ویرایشگر غنی — یکپارچه با سیستم فرمول‌نویسی پروژه.
 *
 *  • ذخیره‌سازی: <span data-math="1" data-display="0|1">LaTeX</span>
 *    (همان ساختاری که در دیتابیس و نمایش RichContent استفاده می‌شود)
 *  • نمایش زنده با KaTeX (ارقام فارسی، رندر محلی)
 *  • کلیک روی فرمول → ویرایش با ویرایشگر MathLive (دیالوگ مشترک پروژه)
 *  • تایپ $…$ یا $$…$$ در انتهای عبارت → تبدیل خودکار به فرمول
 *  • Paste از Word (OMML) و متن $…$ در لایه‌ی word-paste مدیریت می‌شود
 */

import { Node, InputRule, mergeAttributes } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { latexToHtml } from "@/lib/math/render";
import {
  mathStyleClass,
  normalizeMathFont,
  normalizeMathSize,
  splitMathStyle,
  type MathFontKey,
  type MathStyle,
} from "@/lib/math/style";
import { cn } from "@/lib/utils";
import * as React from "react";

export interface MathFormulaOptions {
  /** باز کردن ویرایشگر فرمول هنگام کلیک روی نود (به‌همراه تنظیمات نمایش) */
  onEdit: (
    latex: string,
    display: boolean,
    pos: number,
    style: { font: MathFontKey | null; size: number | null },
  ) => void;
}

/** ریجکس امن تایپ $…$ (lookbehind در مرورگرهای قدیمی در دسترس نیست) */
const inlineMathInputRe = (() => {
  try {
    return new RegExp("(?<!\\$)\\$([^$\\n]+)\\$(?!\\$)$");
  } catch {
    return null;
  }
})();

const displayMathInputRe = /\$\$([^$\n]+)\$\$$/;

/** نکته‌های تبدیل در تایپ — همان معیارهای پارسر متن پروژه (بدون فاصله در لبه‌ها) */
function validInlineLatex(latex: string): boolean {
  return latex.length > 0 && !/^\s|\s$/.test(latex) && !latex.includes("$");
}

/* ————————————————————————— نمایش نود ————————————————————————— */

function MathNodeView({ node, selected, extension, getPos }: NodeViewProps) {
  const parsed = splitMathStyle(String(node.attrs.latex ?? ""));
  const latex = parsed.latex;
  const display = Boolean(node.attrs.display);
  const font = normalizeMathFont(node.attrs.font ?? parsed.style.font);
  const size = normalizeMathSize(node.attrs.size ?? parsed.style.size);
  const options = extension.options as MathFormulaOptions;
  return (
    <NodeViewWrapper
      as="span"
      dir="ltr"
      title="فرمول ریاضی — برای ویرایش کلیک کنید"
      className={cn(
        "rt-math",
        display && "rt-math--display",
        selected && "rt-math--selected",
        mathStyleClass({ font, size }),
      )}
      style={size ? { fontSize: size } : undefined}
      onClick={(e) => {
        e.preventDefault();
        const pos = typeof getPos === "function" ? getPos() : undefined;
        if (typeof pos === "number")
          options.onEdit(latex, display, pos, { font, size });
      }}
      dangerouslySetInnerHTML={{ __html: latexToHtml(latex, display, font) }}
    />
  );
}

/* ————————————————————————— تعریف نود ————————————————————————— */

export const MathFormula = Node.create<MathFormulaOptions>({
  name: "mathFormula",
  group: "inline",
  inline: true,
  atom: true,
  draggable: true,

  addOptions() {
    return {
      onEdit: () => {},
    };
  },

  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (el) => el.textContent ?? "",
      },
      display: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-display") === "1",
        renderHTML: () => ({}), // در تگِ بیرونی ساخته می‌شود
      },
      /** فونت اختصاصی فرمول (sans/mono/bold — null = پیش‌فرض) */
      font: {
        default: null,
        parseHTML: (el) => normalizeMathFont(el.getAttribute("data-font")),
        renderHTML: () => ({}),
      },
      /** اندازه‌ی اختصاصی برحسب پیکسل (null = توارث از متن) */
      size: {
        default: null,
        parseHTML: (el) => normalizeMathSize(el.getAttribute("data-size")),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-math]",
        getAttrs: (el) => {
          const node = el as HTMLElement;
          const { latex, style } = splitMathStyle(node.textContent ?? "");
          return {
            latex,
            display: node.getAttribute("data-display") === "1",
            font: normalizeMathFont(node.getAttribute("data-font") ?? style.font),
            size: normalizeMathSize(node.getAttribute("data-size") ?? style.size),
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const font = normalizeMathFont(node.attrs.font);
    const size = normalizeMathSize(node.attrs.size);
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-math": "1",
        "data-display": node.attrs.display ? "1" : "0",
        ...(font ? { "data-font": font } : {}),
        ...(size ? { "data-size": String(size) } : {}),
      }),
      node.attrs.latex,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathNodeView);
  },

  addInputRules() {
    const rules: InputRule[] = [
      new InputRule({
        find: displayMathInputRe,
        handler: ({ state, range, match, chain }) => {
          void state;
          const latex = (match[1] ?? "").trim();
          if (!latex || latex.includes("$")) return;
          chain()
            .deleteRange(range)
            .insertContent({
              type: this.name,
              attrs: { ...splitMathStyle(latex).style, latex: splitMathStyle(latex).latex, display: true },
            })
            .run();
        },
      }),
    ];
    if (inlineMathInputRe) {
      rules.push(
        new InputRule({
          find: inlineMathInputRe,
          handler: ({ state, range, match, chain }) => {
            void state;
            const latex = (match[1] ?? "");
            if (!validInlineLatex(latex)) return;
            chain()
              .deleteRange(range)
              .insertContent({
                type: this.name,
                attrs: { ...splitMathStyle(latex).style, latex: splitMathStyle(latex).latex.trim(), display: false },
              })
              .run();
          },
        }),
      );
    }
    return rules;
  },

  addCommands() {
    return {
      insertMathFormula:
        (latex: string, display: boolean, style?: MathStyle | null) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              latex,
              display,
              font: normalizeMathFont(style?.font),
              size: normalizeMathSize(style?.size),
            },
          }),
      updateMathFormula:
        (
          pos: number,
          latex: string,
          display: boolean,
          style?: MathStyle | null,
        ) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || node.type.name !== this.name) return false;
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              latex,
              display,
              font: normalizeMathFont(style?.font),
              size: normalizeMathSize(style?.size),
            });
          }
          return true;
        },
      deleteMathFormula:
        (pos: number) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || node.type.name !== this.name) return false;
          if (dispatch) tr.delete(pos, pos + node.nodeSize);
          return true;
        },
    };
  },
});

/* ————————————————————————— تعریف تایپ دستورها ————————————————————————— */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mathFormula: {
      /** درج فرمول ریاضی در محل مکان‌نما (به‌همراه تنظیمات نمایش) */
      insertMathFormula: (
        latex: string,
        display: boolean,
        style?: MathStyle | null,
      ) => ReturnType;
      /** به‌روزرسانی فرمول موجود در جایگاه pos */
      updateMathFormula: (
        pos: number,
        latex: string,
        display: boolean,
        style?: MathStyle | null,
      ) => ReturnType;
      /** حذف فرمول موجود در جایگاه pos */
      deleteMathFormula: (pos: number) => ReturnType;
    };
  }
}
