"use client";

/**
 * ویرایشگر حرفه‌ای فرمول ریاضی (MathLive) — دیالوگ مشترک همه‌ی فیلدها.
 *
 *  - بارگذاری MathLive فقط هنگام باز شدن دیالوگ (dynamic import) —
 *    صفحات فاقد فرمول هیچ هزینه‌ای نمی‌پردازند.
 *  - فونت‌ها به‌صورت محلی از /mathlive/fonts ارائه می‌شوند (بدون CDN).
 *  - صفحه‌کلید مجازی ریاضی با چیدمان فارسی + چیدمان پیش‌فرض MathLive.
 *  - ورود مستقیم LaTeX + پیش‌نمایش زنده با ارقام فارسی.
 */

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { latexToHtml } from "@/lib/math/render";
import { normalizeLatexInput } from "@/lib/math/segments";
import { Keyboard, Trash2, Plus } from "lucide-react";

type KVb = {
  layouts: unknown;
  visible: boolean;
  container: HTMLElement | null;
};

let mathlivePromise: Promise<unknown> | null = null;
let configured = false;

/** چیدمان فارسی صفحه‌کلید مجازی — قالب‌های پرکاربرد برنامه‌ی درسی */
function persianLayouts(): unknown[] {
  return [
    {
      label: "فرمول‌ها",
      tooltip: "قالب‌های پرکاربرد",
      layers: [
        {
          rows: [
            ["\\frac{#0}{#1}", "\\sqrt{#0}", "\\sqrt[#0]{#1}", "#0^{#1}", "#0_{#1}", "#0^{\\circ}"],
            ["\\left(#0\\right)", "\\left|#0\\right|", "#0!", "\\pm", "\\times", "\\div"],
            ["\\sin", "\\cos", "\\tan", "\\cot", "\\log_{#0}", "\\ln"],
            ["\\lim_{#0 \\to #1}", "\\frac{d}{dx}", "\\int_{#0}^{#1}", "\\sum_{#0}^{#1}", "\\prod_{#0}^{#1}"],
            ["\\infty", "\\pi", "\\le", "\\ge", "\\ne", "\\approx"],
            ["[left]", "[right]", "[backspace]"],
          ],
        },
      ],
    },
    {
      label: "نمادها",
      tooltip: "حروف یونانی، مجموعه‌ها و ماتریس",
      layers: [
        {
          rows: [
            ["\\alpha", "\\beta", "\\gamma", "\\delta", "\\theta", "\\lambda", "\\mu", "\\sigma", "\\varphi", "\\omega"],
            ["\\Gamma", "\\Delta", "\\Sigma", "\\Omega", "\\mathbb{R}", "\\mathbb{N}", "\\mathbb{Z}", "\\mathbb{Q}"],
            ["\\to", "\\Rightarrow", "\\Leftrightarrow", "\\in", "\\notin", "\\subset", "\\subseteq", "\\cup", "\\cap"],
            ["\\forall", "\\exists", "\\emptyset", "\\vec{#0}", "\\hat{#0}", "\\overline{#0}", "\\lfloor #0 \\rfloor", "\\lceil #0 \\rceil"],
            [
              "\\begin{pmatrix}#0&#1\\\\#2&#3\\end{pmatrix}",
              "\\begin{vmatrix}#0&#1\\\\#2&#3\\end{vmatrix}",
              "\\begin{cases}#0&#\\\\#1&#\\end{cases}",
            ],
            ["[left]", "[right]", "[backspace]"],
          ],
        },
      ],
    },
    "default",
  ];
}

async function ensureMathlive() {
  if (!mathlivePromise) mathlivePromise = import("mathlive");
  const m = (await mathlivePromise) as unknown as {
    MathfieldElement: {
      fontsDirectory: string | null;
      soundsDirectory: string | null;
    };
  };
  if (!configured) {
    configured = true;
    try {
      m.MathfieldElement.fontsDirectory = "/mathlive/fonts";
      m.MathfieldElement.soundsDirectory = null;
    } catch {
      /* ignore */
    }
    try {
      const kb = getKb();
      if (kb) kb.layouts = persianLayouts();
    } catch {
      /* ignore */
    }
  }
  return m;
}

function getKb(): KVb | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { mathVirtualKeyboard?: KVb }).mathVirtualKeyboard ?? null;
}

export function MathEditorDialog({
  open,
  onOpenChange,
  mode,
  initialLatex,
  initialDisplay,
  onSubmit,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "insert" | "edit";
  initialLatex: string;
  initialDisplay: boolean;
  onSubmit: (latex: string, display: boolean) => void;
  onDelete?: () => void;
}) {
  const [ready, setReady] = React.useState(false);
  const [latex, setLatex] = React.useState(initialLatex ?? "");
  const [display, setDisplay] = React.useState(initialDisplay ?? false);
  const [tab, setTab] = React.useState<string>("editor");
  const hostRef = React.useRef<HTMLDivElement>(null);
  const kbHostRef = React.useRef<HTMLDivElement>(null);
  const fieldRef = React.useRef<HTMLElement | null>(null);
  const dialogRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setLatex(initialLatex ?? "");
    setDisplay(initialDisplay ?? false);
    setTab("editor");
    setReady(false);
    let cancelled = false;
    let field: HTMLElement | null = null;
    let menuObserver: MutationObserver | null = null;
    const onDocPointerDown = (e: PointerEvent) => {
      const root = (
        fieldRef.current as { shadowRoot?: ShadowRoot | null } | null
      )?.shadowRoot;
      if (!root) return;
      const menus = Array.from(
        root.querySelectorAll("menu.ui-menu-container")
      ).filter((m) => m.isConnected);
      if (!menus.length) return;
      const path = e.composedPath();
      // کلیک داخل هر یک از منوها/زیرمنوهای باز → نباید بسته شود
      if (menus.some((m) => path.includes(m))) return;
      const dismiss = () => {
        // بستن منو با همان مسیر داخلی MathLive (Escape روی اسکریم → hide کامل)
        const scrim = menus[0].parentElement;
        scrim?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      };
      const toggle = root.querySelector('[part="menu-toggle"]');
      if (toggle && path.includes(toggle)) {
        // دکمه‌ی همبرگری: MathLive کلیک روی تاگلِ باز را نادیده می‌گیرد؛
        // این‌جا به تاگلِ واقعی تبدیل می‌شود — رویداد بلاک می‌شود تا پس از
        // بستن، دوباره باز نشود.
        e.preventDefault();
        e.stopImmediatePropagation();
        dismiss();
        return;
      }
      dismiss();
    };

    ensureMathlive().then(() => {
      if (cancelled || !hostRef.current) return;
      try {
        field = document.createElement("math-field");
        (field as unknown as { value: string }).value = initialLatex ?? "";
        const onInput = () =>
          setLatex((field as unknown as { value: string }).value ?? "");
        field.addEventListener("input", onInput);
        fieldRef.current = field;
        const host = hostRef.current;
        host.innerHTML = "";
        host.appendChild(field);
        setReady(true);
        window.setTimeout(() => {
          try {
            (field as unknown as { focus: () => void }).focus?.();
          } catch {
            /* ignore */
          }
        }, 60);
        try {
          const kb = getKb();
          if (kb && kbHostRef.current) kb.container = kbHostRef.current;
        } catch {
          /* ignore */
        }

        // ——— ترمیم منوی داخلی MathLive (منوی همبرگری فیلد) ———
        // ۱) منو باید داخل پنجره‌ی دیالوگ بماند (به‌جای بیرون زدن از لبه‌ها)
        // ۲) با کلیک بیرون از منو بسته شود (سازوکار پیش‌فرض داخل دیالوگ کار نمی‌کند)
        const root = (field as unknown as { shadowRoot?: ShadowRoot | null })
          .shadowRoot;
        if (root) {
          menuObserver = new MutationObserver(() => {
            const content = dialogRef.current;
            if (!content) return;
            const bounds = content.getBoundingClientRect();
            const menus = Array.from(
              root.querySelectorAll<HTMLElement>("menu.ui-menu-container")
            ).filter(
              (m) =>
                m.isConnected &&
                (m.getBoundingClientRect().width || m.offsetWidth) > 0
            );
            if (!menus.length) return;

            /** جای‌گذاری قطعی در مختصات viewport — منو با popover به لایه‌ی
             *  بالا می‌رود و CB آن viewport است؛ اما استایل‌شیت MathLive
             *  «right:0; bottom:0» می‌گذارد که منو را به لبه‌ی راست/پایین
             *  صفحه می‌چسباند (باگ «منو خارج از پنجره»). با right/bottom:auto
             *  و مختصات صریح، منو دقیقاً زیر دکمه و داخل دیالوگ می‌نشیند. */
            const place = (
              menu: HTMLElement,
              targetLeft: number,
              targetTop: number
            ) => {
              const r = menu.getBoundingClientRect();
              const w = r.width || menu.offsetWidth;
              const h = r.height || menu.offsetHeight;
              menu.style.right = "auto";
              menu.style.bottom = "auto";
              const minLeft = bounds.left + 8;
              const maxLeft = Math.max(minLeft, bounds.right - 8 - w);
              const minTop = bounds.top + 8;
              const maxTop = Math.max(minTop, bounds.bottom - 8 - h);
              menu.style.left = `${Math.min(Math.max(targetLeft, minLeft), maxLeft)}px`;
              menu.style.top = `${Math.min(Math.max(targetTop, minTop), maxTop)}px`;
            };

            // منوی اصلی — دقیقاً زیر دکمه‌ی همبرگری (هم‌تراز با لبه‌ی راست آن)
            const toggle = root.querySelector<HTMLElement>(
              '[part="menu-toggle"]'
            );
            const rootMenu = menus[0];
            const rm = rootMenu.getBoundingClientRect();
            if (toggle) {
              const tr = toggle.getBoundingClientRect();
              place(rootMenu, tr.right - rm.width, tr.bottom + 4);
            } else {
              const sLeft = parseFloat(rootMenu.style.left);
              const sTop = parseFloat(rootMenu.style.top);
              place(
                rootMenu,
                Number.isFinite(sLeft) ? sLeft : rm.left,
                Number.isFinite(sTop) ? sTop : rm.top
              );
            }
            // زیرمنوها — کنار آیتمِ بازشده (سمت چپ در چیدمان راست‌به‌چپ)
            const openItems = Array.from(
              root.querySelectorAll<HTMLElement>("li.is-submenu-open")
            );
            for (let i = 1; i < menus.length; i++) {
              const item = openItems[i - 1];
              const sm = menus[i].getBoundingClientRect();
              if (item) {
                const ir = item.getBoundingClientRect();
                place(menus[i], ir.left - sm.width - 4, ir.top - 4);
              } else {
                const sLeft = parseFloat(menus[i].style.left);
                const sTop = parseFloat(menus[i].style.top);
                place(
                  menus[i],
                  Number.isFinite(sLeft) ? sLeft : sm.left,
                  Number.isFinite(sTop) ? sTop : sm.top
                );
              }
            }
          });
          menuObserver.observe(root, { childList: true, subtree: true });
          document.addEventListener("pointerdown", onDocPointerDown, true);
        }
      } catch {
        /* ignore */
      }
    });

    return () => {
      cancelled = true;
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      menuObserver?.disconnect();
      try {
        const kb = getKb();
        if (kb) {
          kb.visible = false;
          kb.container = null;
        }
      } catch {
        /* ignore */
      }
      if (fieldRef.current) {
        fieldRef.current.remove();
        fieldRef.current = null;
      }
    };
  }, [open]);

  const setLatexBoth = (v: string) => {
    setLatex(v);
    if (fieldRef.current) {
      (fieldRef.current as unknown as { value: string }).value = v;
    }
  };

  const toggleKeyboard = () => {
    const kb = getKb();
    if (!kb) return;
    try {
      if (kbHostRef.current) kb.container = kbHostRef.current;
      kb.visible = !kb.visible;
    } catch {
      /* ignore */
    }
  };

  const submit = () => {
    const clean = normalizeLatexInput(latex);
    if (!clean) return;
    onSubmit(clean, display);
    onOpenChange(false);
  };

  const previewLatex = normalizeLatexInput(latex);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={dialogRef} dir="rtl" className="max-w-2xl gap-4">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-teal-500/10 font-black text-teal-700 dark:text-teal-300">
              ƒx
            </span>
            {mode === "insert" ? "درج فرمول ریاضی" : "ویرایش فرمول ریاضی"}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="editor" className="flex-1">
              ویرایشگر ریاضی
            </TabsTrigger>
            <TabsTrigger value="latex" className="flex-1">
              ورود مستقیم LaTeX
            </TabsTrigger>
          </TabsList>
          <TabsContent value="editor" className="mt-3">
            <div className="mathlive-host-wrap relative">
              {/* میزبان خام — فرزندانش فقط با DOM API مدیریت می‌شود (بدون تعارض با React) */}
              <div className="mathlive-host" ref={hostRef} />
              {!ready ? (
                <div className="absolute inset-0 z-10 flex min-h-28 items-center justify-center rounded-xl border border-dashed bg-background/60 text-xs text-muted-foreground backdrop-blur-sm">
                  در حال آماده‌سازی ویرایشگر…
                </div>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={toggleKeyboard}
              className="mt-2 rounded-lg text-[0.7rem] font-bold"
            >
              <Keyboard className="size-3.5" />
              صفحه‌کلید مجازی ریاضی
            </Button>
            <p className="mt-1.5 text-[0.68rem] leading-5 text-muted-foreground">
              از صفحه‌کلید بالا برای کسر، رادیکال، توان، انتگرال، سیگما، ماتریس و…
              استفاده کنید؛ نیازی به دانستن LaTeX نیست. در «ورود مستقیم LaTeX» هم
              می‌توانید عبارت ساده مثل 3^2 یا sqrt(25) بنویسید.
            </p>
          </TabsContent>
          <TabsContent value="latex" className="mt-3">
            <Textarea
              dir="ltr"
              value={latex}
              onChange={(e) => setLatexBoth(e.target.value)}
              placeholder="مثال: 3^2 یا sqrt(25) یا \frac{1}{2}"
              className="min-h-24 font-mono text-left text-sm"
            />
            <p className="mt-1.5 text-[0.68rem] leading-5 text-muted-foreground">
              عبارات ساده (مثل x^2 و 1/2 و √25) به‌صورت خودکار به LaTeX تبدیل
              می‌شوند؛ خروجی استاندارد در پیش‌نمایش پایین دیده می‌شود.
            </p>
          </TabsContent>
        </Tabs>

        {/* پیش‌نمایش زنده */}
        <div className="space-y-1.5">
          <Label className="text-[0.7rem] font-bold text-muted-foreground">
            پیش‌نمایش (با ارقام فارسی — همان چیزی که کاربر می‌بیند)
          </Label>
          <div
            dir="ltr"
            className="math-preview flex min-h-14 items-center justify-center overflow-x-auto rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-3 dark:border-white/[0.08] dark:bg-white/[0.02]"
          >
            {previewLatex ? (
              <div
                className="math-preview"
                dangerouslySetInnerHTML={{
                  __html: latexToHtml(previewLatex, display),
                }}
              />
            ) : (
              <span className="text-xs text-muted-foreground" dir="rtl">
                فرمولی نوشته نشده است…
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-foreground/[0.08] px-3 py-2.5 dark:border-white/[0.08]">
          <div>
            <Label htmlFor="math-display-mode" className="text-xs font-bold">
              نمایش در خط جداگانه
            </Label>
            <p className="mt-0.5 text-[0.65rem] text-muted-foreground">
              فرمول بزرگ‌تر و وسط‌چین در یک سطر مستقل نمایش داده می‌شود.
            </p>
          </div>
          <Switch
            id="math-display-mode"
            checked={display}
            onCheckedChange={setDisplay}
          />
        </div>

        <DialogFooter className="gap-2">
          {mode === "edit" && onDelete ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onDelete();
                onOpenChange(false);
              }}
              className="rounded-lg text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="size-4" />
              حذف فرمول
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-lg"
          >
            انصراف
          </Button>
          <Button
            type="button"
            onClick={submit}
            disabled={!previewLatex}
            className="rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white hover:opacity-90"
          >
            <Plus className="size-4" />
            {mode === "insert" ? "درج فرمول" : "ذخیره فرمول"}
          </Button>
        </DialogFooter>

        {/* میزبان صفحه‌کلید مجازی — داخل خود دیالوگ */}
        <div ref={kbHostRef} className="mathlive-kb-host" />
      </DialogContent>
    </Dialog>
  );
}
