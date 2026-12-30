"use client";

/**
 * ویرایشگر متن کلاسیک (Classic WYSIWYG) — کامپوننت مشترک کل پروژه.
 *
 * طراحی: نوار ابزار کلاسیک ثابت بالای کادر متن (مشابه ویرایشگر کلاسیک
 * وردپرس)، پشتیبانی کامل RTL/فارسی، هماهنگ با رنگ‌بندی و فونت سایت،
 * سازگار با حالت روشن/تاریک و واکنش‌گرا (موبایل/تبلت/دسکتاپ).
 *
 * امکانات: قالب‌بندی متن، فونت/اندازه/رنگ، تراز و جهت، تیترها، لیست‌ها،
 * تورفتگی، فاصله خطوط، لینک، جدول، نقل‌قول، خط جداکننده، نمادهای ویژه،
 * توان/اندیس، فرمول ریاضی (MathLive + KaTeX با ارقام فارسی)، درج تصویر
 * از سیستم آپلود پروژه، Undo/Redo، پاک‌سازی قالب‌بندی، Paste از Word با
 * حفظ ساختار، Paste متن ساده، تمام‌صفحه، شمارش کلمات/نویسه، پیش‌نمایش،
 * تغییر ارتفاع با درگ.
 *
 * ذخیره‌سازی: HTML پاک‌سازی‌شده (سمت سرور با parseRichText اعتبارسنجی
 * می‌شود). داده‌ی متنی قدیمی به‌صورت خودکار هنگام بارگذاری تبدیل می‌شود.
 */

import * as React from "react";
import {
  EditorContent,
  useEditor,
  type Editor,
} from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import {
  TextStyle,
  Color,
  FontFamily,
  FontSize,
  BackgroundColor,
  LineHeight,
} from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import {
  Table,
  TableRow,
  TableHeader,
  TableCell,
} from "@tiptap/extension-table";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import CharacterCount from "@tiptap/extension-character-count";
import { Placeholder } from "@tiptap/extensions";
import ImageExt from "@tiptap/extension-image";
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript as SuperscriptIcon,
  Subscript as SubscriptIcon,
  Baseline,
  Paintbrush,
  AlignRight,
  AlignCenter,
  AlignLeft,
  AlignJustify,
  ArrowRightToLine,
  ArrowLeftToLine,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  Link2,
  Link2Off,
  Table as TableIcon,
  Quote,
  Minus,
  Smile,
  Trash2,
  Eraser,
  ClipboardPaste,
  Eye,
  Maximize2,
  Minimize2,
  GripHorizontal,
  ImagePlus,
  Images as ImagesIcon,
  Sigma,
  Check,
  ChevronDown,
  Loader2,
  Rows3,
  Columns3,
  Merge,
  SplitSquareHorizontal,
  Heading1,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MathEditorDialog } from "@/components/math/math-editor-dialog";
import {
  MathPasteDialog,
  type PasteDialogState,
} from "@/components/math/math-paste-dialog";
import { FontStylesheets } from "@/components/font-loader";
import { latexToHtml } from "@/lib/math/render";
import { processPaste } from "@/lib/math/paste";
import {
  normalizeMathFont,
  normalizeMathSize,
  type MathFontKey,
  type MathStyle,
} from "@/lib/math/style";
import { faDigits } from "@/lib/fa";
import {
  looksLikeRichHtml,
  plainTextToRichHtml,
  renderRichHtml,
  richHtmlPlainText,
  codePointLength,
} from "@/lib/rich/rich-html";
import { cleanPastedHtml } from "@/lib/rich/word-paste";
import { uploadWithProgress } from "@/lib/upload-client";
import { useUploadUrl } from "@/components/admin/shared/upload-url-context";
import { GalleryPickerButton } from "@/components/admin/shared/gallery-picker";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";
import { cn } from "@/lib/utils";

import { MathFormula } from "./extensions/math-node";
import { RichBlockAttrs } from "./extensions/block-attrs";
import { RICH_BASE_FONTS, type RichFontOption } from "./fonts";
import { SPECIAL_CHAR_GROUPS, ZWNJ_CHAR } from "./special-chars";
import { RichContent } from "./rich-content";

import "./rich-text.css";
import "katex/dist/katex.min.css";
import "@/components/math/math.css";

/* ————————————————————————— ثابت‌های رابط کاربری ————————————————————————— */

const BLOCK_OPTIONS = [
  { value: "paragraph", label: "پاراگراف" },
  { value: "1", label: "تیتر ۱" },
  { value: "2", label: "تیتر ۲" },
  { value: "3", label: "تیتر ۳" },
  { value: "4", label: "تیتر ۴" },
  { value: "5", label: "تیتر ۵" },
  { value: "6", label: "تیتر ۶" },
] as const;

const FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40] as const;

const LINE_HEIGHTS = [
  { value: "1", label: "یک‌خطه (۱)" },
  { value: "1.4", label: "فشرده (۱٫۴)" },
  { value: "1.7", label: "معمولی (۱٫۷)" },
  { value: "2", label: "بلند (۲)" },
  { value: "2.5", label: "خیلی بلند (۲٫۵)" },
  { value: "3", label: "سفارشی (۳)" },
] as const;

/** پالت رنگ کلاسیک (متن و پس‌زمینه) */
const COLOR_PALETTE = [
  "#000000", "#374151", "#6b7280", "#9ca3af", "#d1d5db", "#f3f4f6", "#ffffff",
  "#dc2626", "#ea580c", "#d97706", "#ca8a04", "#65a30d", "#16a34a", "#0d9488",
  "#0891b2", "#2563eb", "#4f46e5", "#7c3aed", "#c026d3", "#db2777", "#e11d48",
  "#fca5a5", "#fdba74", "#fde047", "#a3e635", "#6ee7b7", "#5eead4", "#7dd3fc",
  "#a5b4fc", "#d8b4fe", "#f5d0fe", "#fbcfe8",
];

/* ————————————————————————— اجزای کوچک نوار ابزار ————————————————————————— */

function ToolBtn({
  title,
  onClick,
  active,
  disabled,
  children,
  className,
}: {
  title: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active ? true : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn("rt-btn", active && "rt-btn--active", className)}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <span className="rt-sep" aria-hidden="true" />;
}

function DdLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{children}</span>
      <ChevronDown className="size-3 shrink-0 opacity-60" />
    </span>
  );
}

function ColorGrid({
  onPick,
  onClear,
  clearLabel,
}: {
  onPick: (color: string) => void;
  onClear: () => void;
  clearLabel: string;
}) {
  return (
    <div className="space-y-2" dir="rtl">
      <button
        type="button"
        onClick={onClear}
        className="rt-dd-btn w-full justify-center"
      >
        {clearLabel}
      </button>
      <div className="rt-color-grid">
        {COLOR_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`رنگ ${c}`}
            title={c}
            onClick={() => onPick(c)}
            className="rt-color-cell"
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    </div>
  );
}

/* ————————————————————————— کامپوننت اصلی ————————————————————————— */

export interface RichTextEditorProps {
  /** مقدار فعلی (HTML غنی یا متن ساده‌ی قدیمی) */
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** ارتفاع اولیه‌ی محیط ویرایش (پیکسل) */
  minHeight?: number;
  /** سقف تعداد نویسه (شمارش بدون کدهای HTML) */
  maxChars?: number;
  disabled?: boolean;
  id?: string;
  uploadKind?: "image" | "exercise";
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
  minHeight = 200,
  maxChars,
  disabled = false,
  id,
  uploadKind = "image",
}: RichTextEditorProps) {
  const [height, setHeight] = React.useState(minHeight);
  const [fullscreen, setFullscreen] = React.useState(false);
  const [, forceUpdate] = React.useState(0);
  const bump = React.useCallback(() => forceUpdate((t) => t + 1), []);

  const editorRef = React.useRef<Editor | null>(null);
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const lastEmitted = React.useRef<string | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploadingImage, setUploadingImage] = React.useState(false);
  /** درصد بارگذاری تصویر (۰ تا ۱۰۰) — فقط حین آپلود، وگرنه null */
  const [uploadPct, setUploadPct] = React.useState<number | null>(null);
  /* آدرس API آپلود از بافت — پیش‌فرض پنل مدیریت؛ پنل استاد با Provider
     آدرس /api/teacher/upload را می‌دهد (رفع خطای ۴۰۱ آپلود تصویر استاد) */
  const uploadUrl = useUploadUrl();

  /* — دیالوگ‌ها — */
  const [mathDlg, setMathDlg] = React.useState<{
    open: boolean;
    latex: string;
    display: boolean;
    pos: number | null;
    font: MathFontKey | null;
    size: number | null;
  }>({ open: false, latex: "", display: false, pos: null, font: null, size: null });
  const [pasteDlg, setPasteDlg] = React.useState<PasteDialogState | null>(null);
  const [plainDlg, setPlainDlg] = React.useState(false);
  const [plainText, setPlainText] = React.useState("");
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [linkDlg, setLinkDlg] = React.useState<{
    open: boolean;
    href: string;
    text: string;
    newTab: boolean;
    editing: boolean;
  }>({ open: false, href: "", text: "", newTab: true, editing: false });

  /* — فونت‌های مجاز سایت — */
  const [fonts, setFonts] =
    React.useState<RichFontOption[]>(RICH_BASE_FONTS);
  React.useEffect(() => {
    let alive = true;
    fetch("/api/admin/fonts")
      .then((r) => (r.ok ? r.json() : null))
      .then((list: unknown) => {
        if (!alive || !Array.isArray(list)) return;
        const custom: RichFontOption[] = [];
        for (const f of list as Record<string, unknown>[]) {
          if (
            f &&
            typeof f.key === "string" &&
            typeof f.family === "string" &&
            !RICH_BASE_FONTS.some((b) => b.key === f.key)
          ) {
            custom.push({
              key: f.key,
              label: typeof f.label === "string" ? f.label : f.key,
              family: f.family,
              cssText: typeof f.cssText === "string" ? f.cssText : "",
            });
          }
        }
        if (custom.length) setFonts([...RICH_BASE_FONTS, ...custom]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /* — فراخوانی‌های پایدار برای تنظیمات ثابت ویرایشگر — */
  const openMathEditor = React.useCallback(
    (
      latex: string,
      display: boolean,
      pos: number,
      style: { font: MathFontKey | null; size: number | null },
    ) => {
      setMathDlg({
        open: true,
        latex,
        display,
        pos,
        font: style?.font ?? null,
        size: style?.size ?? null,
      });
    },
    [],
  );

  const insertRichText = React.useCallback((text: string) => {
    editorRef.current
      ?.chain()
      .focus()
      .insertContent(plainTextToRichHtml(text))
      .run();
  }, []);

  /* — ساخت ویرایشگر — */
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
        },
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      BackgroundColor,
      LineHeight,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Subscript,
      Superscript,
      Table.configure({ resizable: true, lastColumnResizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      ImageExt.configure({ inline: true, allowBase64: false }),
      CharacterCount.configure({
        /* سقف سخت روی نویسه اعمال نمی‌شود — شمارش UTF-16 داخلی این افزونه
         * نویسه‌های چندواحدی (ایموجی و…) را دوبار می‌شمارد؛ شمارش صحیح
         * «کدپوینت یونیکد» با هشدار قرمز و اعتبارسنجی سرور انجام می‌شود. */
      }),
      Placeholder.configure({
        placeholder: placeholder ?? "متن خود را بنویسید…",
        emptyEditorClass: "is-editor-empty",
      }),
      MathFormula.configure({
        onEdit: openMathEditor,
      }),
      RichBlockAttrs,
    ],
    content: looksLikeRichHtml(value) ? value : plainTextToRichHtml(value),
    editable: !disabled,
    editorProps: {
      attributes: {
        class: "rt-content",
        dir: "rtl",
        ...(id ? { id } : {}),
      },
      transformPastedHTML: (html) => cleanPastedHtml(html),
      handlePaste: (_view, event) => {
        if (disabled) return false;
        const cd = event.clipboardData;
        if (!cd) return false;
        const html = cd.getData("text/html");
        const text = cd.getData("text/plain");
        // HTML (Word/مرورگر) → پاک‌سازی در transformPastedHTML انجام می‌شود
        if (html && html.trim()) {
          if (cleanPastedHtml(html).trim()) return false;
          if (text.trim()) { event.preventDefault(); insertRichText(text); return true; }
          return false;
        }
        if (!text || !text.trim()) return false;
        const outcome = processPaste(text, null);
        if (outcome.action === "plain") return false;
        event.preventDefault();
        if (outcome.action === "insert") {
          insertRichText(outcome.text);
          if (outcome.converted > 0) {
            toast.success(
              `${faDigits(outcome.converted)} عبارت ریاضی شناسایی و به فرمول تبدیل شد`,
            );
          }
        } else {
          setPasteDlg({ text: outcome.text, candidates: outcome.candidates });
        }
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = normalizeHtmlOut(ed.getHTML());
      lastEmitted.current = html;
      onChangeRef.current(html);
      bump();
    },
  });

  React.useEffect(() => {
    editorRef.current = editor;
    return () => {
      if (editorRef.current === editor) editorRef.current = null;
    };
  }, [editor]);

  /* — همگام‌سازی با مقدار بیرونی (باز شدن فرم با داده‌ی دیگر) — */
  React.useEffect(() => {
    const ed = editor;
    if (!ed || ed.isDestroyed) return;
    if (value === lastEmitted.current) return;
    const next = looksLikeRichHtml(value)
      ? value
      : plainTextToRichHtml(value);
    ed.commands.setContent(next, { emitUpdate: false });
  }, [value, editor]);

  /* — فعال/غیرفعال — */
  React.useEffect(() => {
    const ed = editorRef.current;
    if (ed && !ed.isDestroyed) ed.setEditable(!disabled);
  }, [disabled, editor]);

  /* — رفرش نوار ابزار روی هر تراکنش — */
  React.useEffect(() => {
    if (!editor) return;
    const update = () => bump();
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
    };
  }, [editor, bump]);

  if (!editor) {
    return (
      <div
        className="rt-editor"
        style={{ minHeight: minHeight + 92 }}
        aria-busy="true"
      >
        <div className="flex h-full items-center justify-center gap-2 text-xs font-bold text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          در حال بارگذاری ویرایشگر…
        </div>
      </div>
    );
  }

  /* ————————————————————————— وضعیت‌های فعال ————————————————————————— */

  const textStyleAttrs = editor.getAttributes("textStyle") as {
    fontSize?: string;
    fontFamily?: string;
    lineHeight?: string;
  };
  const blockAttrs = {
    ...(editor.getAttributes("paragraph") as { dir?: string | null }),
    ...(editor.getAttributes("heading") as { dir?: string | null }),
  };
  const blockDir = blockAttrs.dir ?? "rtl";

  const currentBlockLabel = editor.isActive("heading")
    ? `تیتر ${faDigits(editor.getAttributes("heading").level ?? 1)}`
    : "پاراگراف";
  const currentSizeLabel = textStyleAttrs.fontSize
    ? `${faDigits(parseInt(textStyleAttrs.fontSize, 10) || 0)}`
    : "اندازه";
  const currentFont =
    fonts.find((f) => textStyleAttrs.fontFamily?.includes(f.family))?.label ??
    "فونت";
  const currentLineHeight = LINE_HEIGHTS.find(
    (l) => l.value === textStyleAttrs.lineHeight,
  )?.label ?? "فاصله خطوط";

  const counts = (editor.storage.characterCount ?? null) as {
    words: () => number;
    characters: () => number;
  } | null;
  const wordCount = counts?.words() ?? 0;
  /* شمارش نویسه بر پایه‌ی کدپوینت یونیکد (نه واحد UTF-16) — پشتیبانی
   * کامل UTF-8: ایموجی/نویسه‌های چندواحدی هرکدام دقیقاً یک نویسه شمرده
   * می‌شوند؛ همان روش شمارش سمت سرور (richHtmlPlainText) به کار می‌رود. */
  const charCount = codePointLength(
    richHtmlPlainText(normalizeHtmlOut(editor.getHTML())),
  );
  const overLimit = maxChars != null && charCount > maxChars;

  /* ————————————————————————— عملیات‌ها ————————————————————————— */

  const chain = () => editor.chain().focus();

  const openInsertMath = (display: boolean) => {
    const sel = editor.state.selection;
    if (sel instanceof NodeSelection && sel.node.type.name === "mathFormula") {
      setMathDlg({
        open: true,
        latex: String(sel.node.attrs.latex ?? ""),
        display: Boolean(sel.node.attrs.display),
        pos: sel.from,
        font: normalizeMathFont(sel.node.attrs.font),
        size: normalizeMathSize(sel.node.attrs.size),
      });
      return;
    }
    setMathDlg({
      open: true,
      latex: "",
      display,
      pos: null,
      font: null,
      size: null,
    });
  };

  const submitMath = (latex: string, display: boolean, style: MathStyle) => {
    if (mathDlg.pos != null) {
      chain().updateMathFormula(mathDlg.pos, latex, display, style).run();
    } else {
      chain().insertMathFormula(latex, display, style).run();
    }
    setMathDlg((s) => ({ ...s, open: false }));
  };

  const deleteMath = () => {
    if (mathDlg.pos != null) {
      chain().deleteMathFormula(mathDlg.pos).run();
    }
    setMathDlg((s) => ({ ...s, open: false }));
  };

  const openLinkDialog = () => {
    const { empty } = editor.state.selection;
    const existing = editor.getAttributes("link") as {
      href?: string;
      target?: string | null;
    };
    const selectedText = empty
      ? ""
      : editor.state.doc.textBetween(
          editor.state.selection.from,
          editor.state.selection.to,
          " ",
        );
    setLinkDlg({
      open: true,
      href: existing.href ?? "",
      text: existing.href ? selectedText : selectedText,
      newTab: existing.target === "_blank" || !existing.href,
      editing: Boolean(existing.href),
    });
  };

  const applyLink = () => {
    let href = linkDlg.href.trim();
    if (!href) {
      toast.error("آدرس لینک را وارد کنید");
      return;
    }
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href) && !href.startsWith("/") && !href.startsWith("#")) {
      href = `https://${href}`;
    }
    const { empty } = editor.state.selection;
    const isActive = editor.isActive("link");
    if (empty && !isActive && !linkDlg.text.trim()) {
      // بدون انتخاب و بدون متن → درج آدرس به‌عنوان متن لینک
      chain()
        .insertContent({
          type: "text",
          text: href,
          marks: [
            {
              type: "link",
              attrs: {
                href,
                ...(linkDlg.newTab ? { target: "_blank" } : {}),
              },
            },
          ],
        })
        .run();
    } else if (empty && !isActive) {
      chain()
        .insertContent({
          type: "text",
          text: linkDlg.text.trim(),
          marks: [
            {
              type: "link",
              attrs: {
                href,
                ...(linkDlg.newTab ? { target: "_blank" } : {}),
              },
            },
          ],
        })
        .run();
    } else {
      chain()
        .extendMarkRange("link")
        .setLink({
          href,
          ...(linkDlg.newTab ? { target: "_blank" } : {}),
        })
        .run();
    }
    setLinkDlg((s) => ({ ...s, open: false }));
  };

  const removeLink = () => {
    chain().extendMarkRange("link").unsetLink().run();
    setLinkDlg((s) => ({ ...s, open: false }));
  };

  /* — درج تصویر از سیستم آپلود پروژه — */
  const uploadImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("فقط فایل تصویری مجاز است");
      return;
    }
    setUploadingImage(true);
    setUploadPct(0);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", uploadKind);
      // آپلود با درصد پیشرفت — خطای سرور در پیام Exception می‌آید
      const data = await uploadWithProgress<{ url?: string; error?: string }>(
        uploadUrl,
        fd,
        { onProgress: (p) => setUploadPct(p.percent) }
      );
      if (data?.url) {
        chain().setImage({ src: data.url, alt: file.name }).run();
        toast.success("تصویر درج شد");
      } else {
        toast.error(data?.error ?? "بارگذاری تصویر ممکن نشد");
      }
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "خطای شبکه هنگام بارگذاری تصویر"
      );
    } finally {
      setUploadingImage(false);
      setUploadPct(null);
    }
  };

  /* — چسباندن متن ساده — */
  const pastePlainText = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        insertRichText(text);
        toast.success("متن ساده درج شد");
      } else {
        toast.info("کلیپ‌بورد خالی است");
      }
    } catch {
      setPlainText("");
      setPlainDlg(true);
    }
  };

  /* — تغییر ارتفاع با درگ — */
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const move = (ev: PointerEvent) => {
      const next = Math.max(
        140,
        Math.min(2000, Math.round(startH + (startY - ev.clientY))),
      );
      setHeight(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /* ————————————————————————— بدنه‌ی نوار ابزار ————————————————————————— */

  const toolbar = (
    <div className="rt-toolbar" role="toolbar" aria-label="ابزارهای ویرایشگر متن">
      <ToolBtn
        title="بازگشت تغییر (Undo)"
        onClick={() => chain().undo().run()}
        disabled={!editor.can().undo()}
      >
        <Undo2 className="size-4" />
      </ToolBtn>
      <ToolBtn
        title="انجام مجدد (Redo)"
        onClick={() => chain().redo().run()}
        disabled={!editor.can().redo()}
      >
        <Redo2 className="size-4" />
      </ToolBtn>

      <Sep />

      {/* نوع بلوک */}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button type="button" className="rt-dd-btn" title="نوع بلوک (پاراگراف/تیترها)">
            <Heading1 className="size-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
            <DdLabel>{currentBlockLabel}</DdLabel>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-36">
          {BLOCK_OPTIONS.map((o) => (
            <DropdownMenuItem
              key={o.value}
              onClick={() =>
                o.value === "paragraph"
                  ? chain().setParagraph().run()
                  : chain()
                      .toggleHeading({ level: Number(o.value) as 1 | 2 | 3 | 4 | 5 | 6 })
                      .run()
              }
              className={
                o.value === "paragraph"
                  ? editor.isActive("paragraph") && !editor.isActive("heading")
                    ? "bg-teal-500/10 font-bold"
                    : ""
                  : editor.isActive("heading", { level: Number(o.value) })
                    ? "bg-teal-500/10 font-bold"
                    : ""
              }
            >
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Sep />

      <ToolBtn title="ضخیم (Ctrl+B)" onClick={() => chain().toggleBold().run()} active={editor.isActive("bold")}>
        <Bold className="size-4" />
      </ToolBtn>
      <ToolBtn title="مورب (Ctrl+I)" onClick={() => chain().toggleItalic().run()} active={editor.isActive("italic")}>
        <Italic className="size-4" />
      </ToolBtn>
      <ToolBtn title="زیرخط‌دار (Ctrl+U)" onClick={() => chain().toggleUnderline().run()} active={editor.isActive("underline")}>
        <Underline className="size-4" />
      </ToolBtn>
      <ToolBtn title="خط‌خورده" onClick={() => chain().toggleStrike().run()} active={editor.isActive("strike")}>
        <Strikethrough className="size-4" />
      </ToolBtn>
      <ToolBtn title="توان (بالانویس)" onClick={() => chain().toggleSuperscript().run()} active={editor.isActive("superscript")}>
        <SuperscriptIcon className="size-4" />
      </ToolBtn>
      <ToolBtn title="اندیس (زیرنویس)" onClick={() => chain().toggleSubscript().run()} active={editor.isActive("subscript")}>
        <SubscriptIcon className="size-4" />
      </ToolBtn>

      <Sep />

      {/* فونت — فقط فونت‌های مجاز سایت */}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button type="button" className="rt-dd-btn" title="نوع فونت (فونت‌های مجاز سایت)">
            <DdLabel>{currentFont}</DdLabel>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          <DropdownMenuItem onClick={() => chain().unsetFontFamily().run()}>
            پیش‌فرض سایت
          </DropdownMenuItem>
          {fonts.map((f) => (
            <DropdownMenuItem
              key={f.key}
              onClick={() =>
                chain()
                  .setFontFamily(`${f.family}, var(--font-vazir), Tahoma, sans-serif`)
                  .run()
              }
              style={{
                fontFamily: `${f.family}, var(--font-vazir), Tahoma, sans-serif`,
              }}
            >
              {f.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* اندازه فونت */}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button type="button" className="rt-dd-btn" title="اندازه فونت">
            <DdLabel>{currentSizeLabel}</DdLabel>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-24">
          <DropdownMenuItem onClick={() => chain().unsetFontSize().run()}>
            پیش‌فرض
          </DropdownMenuItem>
          {FONT_SIZES.map((s) => (
            <DropdownMenuItem
              key={s}
              onClick={() => chain().setFontSize(`${s}px`).run()}
              className={
                textStyleAttrs.fontSize === `${s}px` ? "bg-teal-500/10 font-bold" : ""
              }
            >
              {faDigits(s)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* رنگ متن */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rt-btn"
            title="رنگ متن"
            aria-label="رنگ متن"
          >
            <Baseline className="size-4" />
            <span
              className="mx-auto -mt-2 block h-0.75 w-3.5 rounded-full bg-teal-500"
              aria-hidden="true"
            />
          </button>
        </PopoverTrigger>
        <PopoverContent dir="rtl" className="w-auto p-3" align="start">
          <p className="mb-2 text-xs font-bold text-muted-foreground">رنگ متن</p>
          <ColorGrid
            onPick={(c) => chain().setColor(c).run()}
            onClear={() => chain().unsetColor().run()}
            clearLabel="رنگ پیش‌فرض"
          />
        </PopoverContent>
      </Popover>

      {/* رنگ پس‌زمینه متن */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rt-btn"
            title="رنگ پس‌زمینه قسمتی از متن"
            aria-label="رنگ پس‌زمینه متن"
          >
            <Paintbrush className="size-4" />
            <span
              className="mx-auto -mt-2 block h-0.75 w-3.5 rounded-full bg-amber-400"
              aria-hidden="true"
            />
          </button>
        </PopoverTrigger>
        <PopoverContent dir="rtl" className="w-auto p-3" align="start">
          <p className="mb-2 text-xs font-bold text-muted-foreground">
            رنگ پس‌زمینه متن
          </p>
          <ColorGrid
            onPick={(c) => chain().setBackgroundColor(c).run()}
            onClear={() => chain().unsetBackgroundColor().run()}
            clearLabel="بدون پس‌زمینه"
          />
        </PopoverContent>
      </Popover>

      <Sep />

      <ToolBtn title="تراز راست" onClick={() => chain().setTextAlign("right").run()} active={editor.isActive({ textAlign: "right" })}>
        <AlignRight className="size-4" />
      </ToolBtn>
      <ToolBtn title="تراز وسط" onClick={() => chain().setTextAlign("center").run()} active={editor.isActive({ textAlign: "center" })}>
        <AlignCenter className="size-4" />
      </ToolBtn>
      <ToolBtn title="تراز چپ" onClick={() => chain().setTextAlign("left").run()} active={editor.isActive({ textAlign: "left" })}>
        <AlignLeft className="size-4" />
      </ToolBtn>
      <ToolBtn title="تراز دوطرفه (Justify)" onClick={() => chain().setTextAlign("justify").run()} active={editor.isActive({ textAlign: "justify" })}>
        <AlignJustify className="size-4" />
      </ToolBtn>

      <ToolBtn
        title="جهت نوشتار راست‌به‌چپ (RTL)"
        onClick={() => chain().setBlockDirection("rtl").run()}
        active={blockDir === "rtl"}
      >
        <ArrowRightToLine className="size-4" />
      </ToolBtn>
      <ToolBtn
        title="جهت نوشتار چپ‌به‌راست (LTR)"
        onClick={() => chain().setBlockDirection("ltr").run()}
        active={blockDir === "ltr"}
      >
        <ArrowLeftToLine className="size-4" />
      </ToolBtn>

      <Sep />

      <ToolBtn title="لیست نشانه‌دار" onClick={() => chain().toggleBulletList().run()} active={editor.isActive("bulletList")}>
        <List className="size-4" />
      </ToolBtn>
      <ToolBtn title="لیست شماره‌دار" onClick={() => chain().toggleOrderedList().run()} active={editor.isActive("orderedList")}>
        <ListOrdered className="size-4" />
      </ToolBtn>
      <ToolBtn title="کاهش تورفتگی" onClick={() => chain().indentBlock(-1).run()}>
        <IndentDecrease className="size-4" />
      </ToolBtn>
      <ToolBtn title="افزایش تورفتگی" onClick={() => chain().indentBlock(1).run()}>
        <IndentIncrease className="size-4" />
      </ToolBtn>

      {/* فاصله خطوط */}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button type="button" className="rt-dd-btn" title="فاصله خطوط">
            <DdLabel>{currentLineHeight}</DdLabel>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-40">
          <DropdownMenuItem onClick={() => chain().unsetLineHeight().run()}>
            پیش‌فرض
          </DropdownMenuItem>
          {LINE_HEIGHTS.map((l) => (
            <DropdownMenuItem
              key={l.value}
              onClick={() => chain().setLineHeight(l.value).run()}
              className={
                textStyleAttrs.lineHeight === l.value
                  ? "bg-teal-500/10 font-bold"
                  : ""
              }
            >
              {l.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Sep />

      <ToolBtn title="درج/ویرایش لینک" onClick={openLinkDialog} active={editor.isActive("link")}>
        <Link2 className="size-4" />
      </ToolBtn>
      <ToolBtn
        title="حذف لینک"
        onClick={() => chain().extendMarkRange("link").unsetLink().run()}
        disabled={!editor.isActive("link")}
      >
        <Link2Off className="size-4" />
      </ToolBtn>

      {/* جدول */}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="rt-btn"
            title="درج و مدیریت جدول"
            aria-label="جدول"
          >
            <TableIcon className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          <DropdownMenuItem
            onClick={() =>
              chain()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            <TableIcon className="size-4" />
            درج جدول ۳×۳ (با سطر عنوان)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => chain().addRowBefore().run()}>
            <Rows3 className="size-4" />
            افزودن سطر بالای این
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().addRowAfter().run()}>
            <Rows3 className="size-4" />
            افزودن سطر پایین این
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().addColumnBefore().run()}>
            <Columns3 className="size-4" />
            افزودن ستون سمت راست
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().addColumnAfter().run()}>
            <Columns3 className="size-4" />
            افزودن ستون سمت چپ
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => chain().toggleHeaderRow().run()}>
            <Check className="size-4" />
            سطر عنوان روشن/خاموش
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().mergeCells().run()}>
            <Merge className="size-4" />
            ادغام سلول‌ها
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().splitCell().run()}>
            <SplitSquareHorizontal className="size-4" />
            جداکردن سلول
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => chain().deleteRow().run()}>
            <Rows3 className="size-4" />
            حذف این سطر
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => chain().deleteColumn().run()}>
            <Columns3 className="size-4" />
            حذف این ستون
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => chain().deleteTable().run()}
            className="text-red-600 focus:text-red-600 dark:text-red-400"
          >
            <Trash2 className="size-4" />
            حذف کل جدول
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ToolBtn title="نقل‌قول" onClick={() => chain().toggleBlockquote().run()} active={editor.isActive("blockquote")}>
        <Quote className="size-4" />
      </ToolBtn>
      <ToolBtn title="خط جداکننده" onClick={() => chain().setHorizontalRule().run()}>
        <Minus className="size-4" />
      </ToolBtn>

      {/* نمادهای ویژه */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rt-btn"
            title="درج نماد و کاراکتر ویژه"
            aria-label="نمادهای ویژه"
          >
            <Smile className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent dir="rtl" className="w-auto p-3" align="start">
          <p className="mb-2 text-xs font-bold text-muted-foreground">
            نمادها و کاراکترهای ویژه
          </p>
          <div className="space-y-2">
            {SPECIAL_CHAR_GROUPS.map((g) => (
              <div key={g.label}>
                <p className="mb-1 text-[0.65rem] font-bold text-muted-foreground">
                  {g.label}:
                </p>
                <div className="rt-chars-grid">
                  {g.chars.map((ch, i) => (
                    <button
                      key={`${g.label}-${i}`}
                      type="button"
                      title={ch === ZWNJ_CHAR ? "درج نیم‌فاصله" : `درج ${ch}`}
                      onClick={() => chain().insertContent(ch).run()}
                    >
                      {ch === ZWNJ_CHAR ? "نیم‌فاصله" : ch}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <Sep />

      {/* فرمول ریاضی — یکپارچه با سیستم فرمول‌نویسی پروژه */}
      <ToolBtn
        title="فرمول ریاضی درون‌متنی — ویرایشگر با صفحه‌کلید ریاضی و پیش‌نمایش زنده"
        onClick={() => openInsertMath(false)}
        className="rt-btn--accent"
      >
        <span className="text-teal-700 dark:text-teal-300">ƒx</span>
      </ToolBtn>
      <ToolBtn
        title="فرمول ریاضی مستقل (در خط جدا)"
        onClick={() => openInsertMath(true)}
      >
        <Sigma className="size-4 text-teal-700 dark:text-teal-300" />
      </ToolBtn>

      <ToolBtn
        title="درج تصویر (از سیستم آپلود سایت)"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploadingImage}
      >
        {uploadingImage ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <ImagePlus className="size-4" />
        )}
      </ToolBtn>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void uploadImage(f);
        }}
      />

      {/* درج تصویر از گالری فایل‌های سایت — فقط برای مدیر کل */}
      {uploadUrl === "/api/admin/upload" ? (
        <GalleryPickerButton
          onPick={(file) => {
            chain()
              .setImage({
                src: file.url,
                alt: file.originalName || file.name || "تصویر",
              })
              .run();
            toast.success("تصویر از گالری درج شد");
          }}
          categories={["image"]}
          label=""
          size="icon"
          title="درج تصویر از گالری فایل‌های سایت"
          icon={ImagesIcon}
          className="size-8 rounded-lg p-0"
          disabled={uploadingImage}
        />
      ) : null}

      <ToolBtn title="پاک‌سازی قالب‌بندی متن" onClick={() => chain().clearNodes().unsetAllMarks().run()}>
        <Eraser className="size-4" />
      </ToolBtn>
      <ToolBtn title="چسباندن به‌صورت متن ساده" onClick={() => void pastePlainText()}>
        <ClipboardPaste className="size-4" />
      </ToolBtn>

      <Sep />

      <ToolBtn
        title="پیش‌نمایش محتوا"
        onClick={() => setPreviewOpen(true)}
      >
        <Eye className="size-4" />
      </ToolBtn>
      <ToolBtn
        title={fullscreen ? "خروج از حالت تمام‌صفحه (Esc)" : "حالت تمام‌صفحه"}
        onClick={() => setFullscreen((f) => !f)}
        active={fullscreen}
      >
        {fullscreen ? (
          <Minimize2 className="size-4" />
        ) : (
          <Maximize2 className="size-4" />
        )}
      </ToolBtn>
    </div>
  );

  /* ————————————————————————— بدنه‌ی اصلی ————————————————————————— */

  const shell = (
    <div
      className={cn("rt-editor", fullscreen && "rt-fullscreen")}
      data-disabled={disabled ? "true" : undefined}
    >
      {/* پیش‌بارگذاری @font-face فونت‌های نصب‌شده برای پیش‌نمایش در ویرایشگر */}
      <FontStylesheets cssTexts={fonts.map((f) => f.cssText ?? "")} />

      {toolbar}

      {/* نوار پیشرفت بارگذاری تصویر — نوار باریک زیر نوار ابزار، فقط حین آپلود */}
      {uploadPct !== null ? (
        <UploadProgressBar
          percent={uploadPct}
          label="در حال بارگذاری تصویر…"
          className="border-b border-border bg-muted/40 px-3 py-1.5"
        />
      ) : null}

      <EditorContent
        editor={editor}
        className="rt-scroll"
        style={fullscreen ? undefined : { height }}
      />

      <div
        className={cn("rt-statusbar", overLimit && "rt-statusbar--over")}
      >
        <span className="tabular-nums">
          {faDigits(wordCount)} کلمه · {faDigits(charCount)} نویسه
          {maxChars != null ? (
            <>
              {" "}
              (سقف: {faDigits(maxChars)})
            </>
          ) : null}
        </span>
        {overLimit ? (
          <span className="font-black">
            تعداد نویسه‌ها از سقف مجاز بیشتر شده است
          </span>
        ) : (
          <span className="opacity-70">
            ویرایشگر کلاسیک — پشتیبانی از فرمول ریاضی و Paste از Word
          </span>
        )}
      </div>

      {!fullscreen ? (
        <div
          className="rt-resize"
          role="separator"
          aria-orientation="horizontal"
          aria-label="تغییر ارتفاع محیط ویرایش"
          onPointerDown={startResize}
        >
          <GripHorizontal className="size-3.5" />
        </div>
      ) : null}

      {/* — دیالوگ فرمول ریاضی (MathLive مشترک پروژه) — */}
      <MathEditorDialog
        open={mathDlg.open}
        onOpenChange={(o) => setMathDlg((s) => ({ ...s, open: o }))}
        mode={mathDlg.pos != null ? "edit" : "insert"}
        initialLatex={mathDlg.latex}
        initialDisplay={mathDlg.display}
        initialFont={mathDlg.font}
        initialSize={mathDlg.size}
        onSubmit={submitMath}
        onDelete={mathDlg.pos != null ? deleteMath : undefined}
      />

      {/* — دیالوگ تأیید تبدیل عبارات خطی به فرمول — */}
      <MathPasteDialog
        open={pasteDlg !== null}
        onOpenChange={(o) => {
          if (!o) setPasteDlg(null);
        }}
        state={pasteDlg}
        onConfirm={(finalText) => {
          insertRichText(finalText);
          setPasteDlg(null);
          toast.success("متن با فرمول‌های انتخابی درج شد");
        }}
      />

      {/* — دیالوگ لینک — */}
      <Dialog
        open={linkDlg.open}
        onOpenChange={(o) => setLinkDlg((s) => ({ ...s, open: o }))}
      >
        <DialogContent dir="rtl" className="rounded-2xl sm:max-w-md">
          <DialogHeader className="text-right">
            <DialogTitle>
              {linkDlg.editing ? "ویرایش لینک" : "درج لینک"}
            </DialogTitle>
            <DialogDescription>
              آدرس مقصد را وارد کنید؛ لینک‌های بیرونی در تب جدید باز می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rt-link-href">آدرس لینک</Label>
              <Input
                id="rt-link-href"
                dir="ltr"
                placeholder="https://example.com"
                value={linkDlg.href}
                onChange={(e) =>
                  setLinkDlg((s) => ({ ...s, href: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyLink();
                  }
                }}
              />
            </div>
            {editor.state.selection.empty && !linkDlg.editing ? (
              <div className="space-y-2">
                <Label htmlFor="rt-link-text">متن لینک (اختیاری)</Label>
                <Input
                  id="rt-link-text"
                  dir="rtl"
                  placeholder="متن نمایشی لینک"
                  value={linkDlg.text}
                  onChange={(e) =>
                    setLinkDlg((s) => ({ ...s, text: e.target.value }))
                  }
                />
              </div>
            ) : null}
            <div className="flex items-center justify-between rounded-xl border border-border bg-foreground/[0.02] px-3 py-2.5">
              <Label htmlFor="rt-link-newtab" className="text-xs">
                باز شدن در تب جدید
              </Label>
              <Switch
                id="rt-link-newtab"
                checked={linkDlg.newTab}
                onCheckedChange={(v) => setLinkDlg((s) => ({ ...s, newTab: v }))}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            {linkDlg.editing ? (
              <Button
                type="button"
                variant="outline"
                onClick={removeLink}
                className="gap-1.5 text-red-600 dark:text-red-400"
              >
                <Link2Off className="size-4" />
                حذف لینک
              </Button>
            ) : null}
            <Button type="button" onClick={applyLink} className="gap-1.5">
              <Check className="size-4" />
              ذخیره لینک
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* — دیالوگ Paste متن ساده (fallback) — */}
      <Dialog open={plainDlg} onOpenChange={setPlainDlg}>
        <DialogContent dir="rtl" className="rounded-2xl sm:max-w-lg">
          <DialogHeader className="text-right">
            <DialogTitle>چسباندن متن ساده</DialogTitle>
            <DialogDescription>
              متن را اینجا بچسبانید (Ctrl+V) — بدون هیچ قالب‌بندی درج می‌شود.
              عبارات $فرمول$ خودکار به فرمول تبدیل می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            dir="auto"
            rows={6}
            value={plainText}
            onChange={(e) => setPlainText(e.target.value)}
            className="min-h-32"
          />
          <DialogFooter>
            <Button
              type="button"
              disabled={!plainText.trim()}
              onClick={() => {
                insertRichText(plainText);
                setPlainDlg(false);
              }}
              className="gap-1.5"
            >
              <Check className="size-4" />
              درج متن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* — پیش‌نمایش — */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent dir="rtl" className="rounded-2xl sm:max-w-2xl">
          <DialogHeader className="text-right">
            <DialogTitle>پیش‌نمایش محتوا</DialogTitle>
            <DialogDescription>
              نمایش محتوا دقیقاً مانند صفحات سایت (با فرمول‌های رندرشده)
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[65vh] overflow-y-auto rounded-xl border border-border bg-background p-4">
            <RichContent value={editor.getHTML()} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );

  return fullscreen ? (
    <Dialog open onOpenChange={(open) => { if (!open) setFullscreen(false); }}>
      <DialogContent showCloseButton={false} dir="rtl" className="flex min-h-0 flex-col gap-0 border-0 p-0"
        style={{ top: 0, left: 0, translate: "none", transform: "none", width: "100%", maxWidth: "100%", height: "100dvh", maxHeight: "100dvh", borderRadius: 0 }}
        onOpenAutoFocus={(event) => { event.preventDefault(); requestAnimationFrame(() => editor.commands.focus()); }}>
        <DialogTitle className="sr-only">ویرایشگر متن تمام‌صفحه</DialogTitle>
        <DialogDescription className="sr-only">برای خروج از حالت تمام‌صفحه از دکمه‌ی کوچک کردن استفاده کنید.</DialogDescription>
        {shell}
      </DialogContent>
    </Dialog>
  ) : shell;
}

/* ————————————————————————— ابزار ————————————————————————— */

/** خروجی خالی ویرایشگر → رشته‌ی خالی */
function normalizeHtmlOut(html: string): string {
  const t = html.trim();
  if (!t) return "";
  if (/^<p[^>]*>(<br\s*\/?>)?<\/p>$/.test(t)) return "";
  return html;
}

/** رندر پیش‌نمایش فرمول برای استفاده‌های داخلی (در صورت نیاز) */
export function renderMathPreview(latex: string, display: boolean): string {
  return latexToHtml(latex, display);
}

/** خروجی نهایی برای نمایش (پاک‌سازی + رندر فرمول) */
export function renderForDisplay(html: string): string {
  return renderRichHtml(html);
}
