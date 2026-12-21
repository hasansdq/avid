"use client";

/**
 * فیلدهای ورودی آگاه از فرمول ریاضی — جایگزین مستقیم Textarea/Input.
 *
 *  - دکمه ƒx کنار فیلد برای درج/ویرایش فرمول (ویرایشگر MathLive).
 *  - Paste هوشمند: OMML ورد، MathML، LaTeX و عبارات خطی (3^2، √25، …)
 *    با محافظت تاریخ/تلفن/لینک/کد؛ موارد مبهم با دیالوگ تأیید.
 *  - تراشه‌های فرمول زیر فیلد: پیش‌نمایش زنده + ویرایش با کلیک مجدد.
 *
 * مقدار فیلد همان متن ساده با جداکننده‌های $...$ / $$...$$ است —
 * سازگار کامل با داده‌های قبلی و منطق ذخیره/تصحیح موجود.
 */

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  insertMathAt,
  removeMathSpan,
  replaceMathSpan,
  scanMath,
  spanAtCaret,
} from "@/lib/math/segments";
import { latexToHtml } from "@/lib/math/render";
import { processPaste, buildConfirmedText } from "@/lib/math/paste";
import type { MathCandidate } from "@/lib/math/unicode-to-latex";
import {
  mathStyleClass,
  type MathFontKey,
  type MathStyle,
} from "@/lib/math/style";
import { faDigits } from "@/lib/fa";
import { MathEditorDialog } from "./math-editor-dialog";
import { MathPasteDialog, type PasteDialogState } from "./math-paste-dialog";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import "katex/dist/katex.min.css";
import "./math.css";

type FieldElement = HTMLInputElement | HTMLTextAreaElement;

interface MathControl {
  handlePaste: (e: React.ClipboardEvent) => void;
  openInsert: () => void;
  openEdit: (spanIndex: number) => void;
  closeEditor: () => void;
  submitFormula: (latex: string, display: boolean, style: MathStyle) => void;
  removeFormula: () => void;
  editorState: EditorState;
  pasteState: PasteDialogState | null;
  setPasteState: React.Dispatch<React.SetStateAction<PasteDialogState | null>>;
}

interface EditorState {
  open: boolean;
  mode: "insert" | "edit";
  spanIndex: number;
  latex: string;
  display: boolean;
  /** فونت اختصاصی فرمول در حال ویرایش (حفظ هنگام بازنویسی) */
  font: MathFontKey | null;
  /** اندازه‌ی اختصاصی فرمول در حال ویرایش (پیکسل) */
  size: number | null;
}

function useMathControl(
  value: string,
  onChange: (v: string) => void,
  mathEnabled: boolean,
  disabled: boolean,
  ref: React.RefObject<FieldElement | null>,
): MathControl {
  const [editorState, setEditorState] = React.useState<EditorState>({
    open: false,
    mode: "insert",
    spanIndex: -1,
    latex: "",
    display: false,
    font: null,
    size: null,
  });
  const [pasteState, setPasteState] = React.useState<PasteDialogState | null>(null);

  const caretOf = () => {
    const el = ref.current;
    return el ? (el.selectionStart ?? value.length) : value.length;
  };

  const insertRaw = React.useCallback(
    (text: string) => {
      const el = ref.current;
      const start = el ? (el.selectionStart ?? value.length) : value.length;
      const end = el ? (el.selectionEnd ?? start) : start;
      const next = value.slice(0, start) + text + value.slice(end);
      onChange(next);
      const caret = start + text.length;
      window.requestAnimationFrame(() => {
        const el2 = ref.current;
        if (el2) {
          el2.focus();
          el2.setSelectionRange(caret, caret);
        }
      });
    },
    [value, onChange],
  );

  const handlePaste = React.useCallback(
    (e: React.ClipboardEvent) => {
      if (!mathEnabled || disabled) return;
      let outcome: ReturnType<typeof processPaste>;
      try {
        const cd = e.clipboardData;
        outcome = processPaste(cd.getData("text/plain"), cd.getData("text/html"));
      } catch {
        return;
      }
      if (outcome.action === "plain") return;
      e.preventDefault();
      if (outcome.action === "insert") {
        insertRaw(outcome.text);
        if (outcome.converted > 0) {
          toast.success(
            `${faDigits(outcome.converted)} عبارت ریاضی شناسایی و به فرمول تبدیل شد`,
          );
        }
      } else {
        setPasteState({ text: outcome.text, candidates: outcome.candidates });
      }
    },
    [mathEnabled, disabled, insertRaw],
  );

  const openInsert = React.useCallback(() => {
    const caret = caretOf();
    const span = spanAtCaret(value, caret);
    if (span) {
      setEditorState({
        open: true,
        mode: "edit",
        spanIndex: span.index,
        latex: span.latex,
        display: span.display,
        font: span.font,
        size: span.size,
      });
    } else {
      setEditorState({
        open: true,
        mode: "insert",
        spanIndex: -1,
        latex: "",
        display: false,
        font: null,
        size: null,
      });
    }
  }, [value]);

  const openEdit = React.useCallback(
    (spanIndex: number) => {
      const span = scanMath(value)[spanIndex];
      if (!span) return;
      setEditorState({
        open: true,
        mode: "edit",
        spanIndex,
        latex: span.latex,
        display: span.display,
        font: span.font,
        size: span.size,
      });
    },
    [value],
  );

  const closeEditor = React.useCallback(
    () => setEditorState((s) => ({ ...s, open: false })),
    [],
  );

  const submitFormula = React.useCallback(
    (latex: string, display: boolean, style: MathStyle) => {
      if (editorState.mode === "edit" && editorState.spanIndex >= 0) {
        onChange(
          replaceMathSpan(value, editorState.spanIndex, latex, display, style),
        );
      } else {
        const caret = caretOf();
        const res = insertMathAt(value, caret, latex, display, style);
        onChange(res.value);
        window.requestAnimationFrame(() => {
          const el = ref.current;
          if (el) {
            el.focus();
            el.setSelectionRange(res.caret, res.caret);
          }
        });
      }
    },
    [editorState, value, onChange],
  );

  const removeFormula = React.useCallback(() => {
    if (editorState.mode === "edit" && editorState.spanIndex >= 0) {
      onChange(removeMathSpan(value, editorState.spanIndex));
    }
  }, [editorState, value, onChange]);

  return {
    handlePaste,
    openInsert,
    openEdit,
    closeEditor,
    submitFormula,
    removeFormula,
    editorState,
    pasteState,
    setPasteState,
  };
}

/** تراشه‌های فرمول — پیش‌نمایش + ویرایش با کلیک */
function FormulaChips({
  spans,
  onEdit,
}: {
  spans: ReturnType<typeof scanMath>;
  onEdit: (idx: number) => void;
}) {
  if (!spans.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[0.6rem] font-bold text-muted-foreground">
        فرمول‌ها (برای ویرایش کلیک کنید):
      </span>
      {spans.map((s) => (
        <button
          key={s.index}
          type="button"
          onClick={() => onEdit(s.index)}
          title={
            s.font || s.size
              ? `ویرایش این فرمول — ${s.font ? "فونت اختصاصی" : ""}${s.font && s.size ? " · " : ""}${s.size ? `اندازه ${faDigits(s.size)} پیکسل` : ""}`
              : "ویرایش این فرمول"
          }
          aria-label={`ویرایش فرمول ${faDigits(s.index + 1)}`}
          className="math-chip inline-flex max-w-full items-center gap-1 rounded-lg border border-teal-500/30 bg-teal-500/[0.06] px-2 py-0.5 transition-colors hover:border-teal-500/60 dark:border-teal-400/30 dark:bg-teal-400/[0.06]"
        >
          <span
            dir="ltr"
            className={"max-w-64 overflow-x-auto " + mathStyleClass({ font: s.font, size: s.size })}
            style={s.size ? { fontSize: s.size } : undefined}
            dangerouslySetInnerHTML={{ __html: latexToHtml(s.latex, s.display, s.font) }}
          />
          <Pencil className="size-3 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

/** دیالوگ‌های مشترک */
function MathDialogs({
  ctl,
  onChange,
}: {
  ctl: MathControl;
  onChange: (v: string) => void;
}) {
  return (
    <>
      <MathEditorDialog
        open={ctl.editorState.open}
        onOpenChange={(o) => {
          if (!o) ctl.closeEditor();
        }}
        mode={ctl.editorState.mode}
        initialLatex={ctl.editorState.latex}
        initialDisplay={ctl.editorState.display}
        initialFont={ctl.editorState.font}
        initialSize={ctl.editorState.size}
        onSubmit={ctl.submitFormula}
        onDelete={ctl.editorState.mode === "edit" ? ctl.removeFormula : undefined}
      />
      <MathPasteDialog
        open={ctl.pasteState !== null}
        onOpenChange={(o) => {
          if (!o) ctl.setPasteState(null);
        }}
        state={ctl.pasteState}
        onConfirm={(finalText) => {
          onChange(finalText);
          ctl.setPasteState(null);
          toast.success("متن با فرمول‌های انتخابی درج شد");
        }}
      />
    </>
  );
}

/* ————————————————— Textarea ریاضی‌دار ————————————————— */

export interface MathTextareaProps
  extends Omit<React.ComponentProps<"textarea">, "onChange"> {
  onChange: (value: string) => void;
  /** فعال بودن قابلیت فرمول (پیش‌فرض true) */
  math?: boolean;
  /** نمایش تراشه‌های پیش‌نمایش/ویرایش (پیش‌فرض true) */
  preview?: boolean;
}

export function MathTextarea({
  math = true,
  preview = true,
  className,
  onChange,
  disabled,
  ...props
}: MathTextareaProps) {
  const value = (props.value as string) ?? "";
  const fieldRef = React.useRef<HTMLTextAreaElement | null>(null);
  const ctl = useMathControl(value, onChange, math, !!disabled, fieldRef);
  const spans = math ? scanMath(value) : [];
  return (
    <div className="w-full">
      <div className="math-field relative w-full">
        <Textarea
          {...props}
          disabled={disabled}
          ref={fieldRef}
          onChange={(e) => onChange(e.target.value)}
          onPaste={ctl.handlePaste}
          className={cn("pb-8", math && "pe-2", className)}
        />
        {math ? (
          <button
            type="button"
            onClick={ctl.openInsert}
            disabled={disabled}
            aria-label="درج یا ویرایش فرمول ریاضی"
            title="فرمول ریاضی — ویرایشگر با صفحه‌کلید ریاضی و پیش‌نمایش"
            className="math-fab absolute bottom-1.5 left-1.5 z-10 flex size-6 items-center justify-center rounded-md border border-teal-500/30 bg-background/90 text-[0.65rem] font-black text-teal-700 backdrop-blur transition-colors hover:bg-teal-500/10 disabled:opacity-40 dark:border-teal-400/30 dark:text-teal-300"
          >
            ƒx
          </button>
        ) : null}
      </div>
      {math && preview ? (
        <FormulaChips spans={spans} onEdit={ctl.openEdit} />
      ) : null}
      <MathDialogs ctl={ctl} onChange={onChange} />
    </div>
  );
}

/* ————————————————— Input تک‌خطی ریاضی‌دار ————————————————— */

export interface MathTextInputProps
  extends Omit<React.ComponentProps<"input">, "onChange"> {
  onChange: (value: string) => void;
  math?: boolean;
  preview?: boolean;
}

export function MathTextInput({
  math = true,
  preview = true,
  className,
  onChange,
  disabled,
  ...props
}: MathTextInputProps) {
  const value = (props.value as string) ?? "";
  const fieldRef = React.useRef<HTMLInputElement | null>(null);
  const ctl = useMathControl(value, onChange, math, !!disabled, fieldRef);
  const spans = math ? scanMath(value) : [];
  return (
    <div className="w-full">
      <div className="math-field relative w-full">
        <Input
          {...props}
          disabled={disabled}
          ref={fieldRef}
          onChange={(e) => onChange(e.target.value)}
          onPaste={ctl.handlePaste}
          className={cn(math && "pe-8", className)}
        />
        {math ? (
          <button
            type="button"
            onClick={ctl.openInsert}
            disabled={disabled}
            aria-label="درج یا ویرایش فرمول ریاضی"
            title="فرمول ریاضی"
            className="math-fab absolute left-1.5 top-1/2 z-10 flex size-5 -translate-y-1/2 items-center justify-center rounded-md border border-teal-500/30 bg-background/90 text-[0.6rem] font-black text-teal-700 backdrop-blur transition-colors hover:bg-teal-500/10 disabled:opacity-40 dark:border-teal-400/30 dark:text-teal-300"
          >
            ƒx
          </button>
        ) : null}
      </div>
      {math && preview ? (
        <FormulaChips spans={spans} onEdit={ctl.openEdit} />
      ) : null}
      <MathDialogs ctl={ctl} onChange={onChange} />
    </div>
  );
}
