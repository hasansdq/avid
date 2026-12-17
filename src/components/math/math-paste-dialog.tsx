"use client";

/**
 * دیالوگ تأیید تبدیل عبارت‌های مبهم هنگام Paste.
 * کاربر برای هر نامزد «فرمول» یا «متن» را انتخاب می‌کند و نتیجه را
 * در پیش‌نمایش زنده می‌بیند.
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
import { latexToHtml } from "@/lib/math/render";
import { buildConfirmedText } from "@/lib/math/paste";
import type { MathCandidate } from "@/lib/math/unicode-to-latex";
import { MathText } from "./math-text";
import { cn } from "@/lib/utils";
import { ListChecks, X, Sigma } from "lucide-react";

export interface PasteDialogState {
  text: string;
  candidates: MathCandidate[];
}

export function MathPasteDialog({
  open,
  onOpenChange,
  state,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: PasteDialogState | null;
  onConfirm: (finalText: string) => void;
}) {
  const [flags, setFlags] = React.useState<boolean[]>([]);

  React.useEffect(() => {
    if (state) setFlags(state.candidates.map(() => true));
  }, [state]);

  if (!state) {
    return <Dialog open={false} onOpenChange={onOpenChange} />;
  }

  const { text, candidates } = state;
  const count = candidates.length;

  const toggle = (i: number) =>
    setFlags((f) => f.map((v, j) => (j === i ? !v : v)));

  const result = buildConfirmedText(text, candidates, flags);

  // قطعات متن/نامزد برای نمایش تعاملی
  const pieces: Array<
    | { type: "text"; value: string }
    | { type: "candidate"; idx: number }
  > = [];
  let pos = 0;
  candidates.forEach((c, idx) => {
    if (c.start > pos) pieces.push({ type: "text", value: text.slice(pos, c.start) });
    pieces.push({ type: "candidate", idx });
    pos = c.end;
  });
  if (pos < text.length) pieces.push({ type: "text", value: text.slice(pos) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-2xl gap-4">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2">
            <Sigma className="size-5 text-teal-600 dark:text-teal-300" />
            عبارت‌های ریاضی شناسایی شد
          </DialogTitle>
        </DialogHeader>

        <p className="text-xs leading-6 text-muted-foreground">
          در متن چسبانده‌شده {count > 0 ? "چند " : ""}
          عبارت با ساختار ریاضی تشخیص داده شد. برای هر مورد مشخص کنید که
          <b className="text-foreground"> «فرمول»</b> تبدیل شود یا
          <b className="text-foreground"> «متن»</b> بماند:
        </p>

        {/* متن تعاملی */}
        <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-foreground/[0.08] bg-foreground/[0.02] p-3 text-sm leading-8 dark:border-white/[0.08] dark:bg-white/[0.02]">
          {pieces.map((p, i) =>
            p.type === "text" ? (
              <span key={i}>{p.value}</span>
            ) : (
              <button
                key={i}
                type="button"
                onClick={() => toggle(p.idx)}
                aria-pressed={flags[p.idx]}
                title={flags[p.idx] ? "تبدیل به فرمول (کلیک: تبدیل به متن)" : "متن ساده (کلیک: تبدیل به فرمول)"}
                className={cn(
                  "mx-0.5 inline-flex max-w-full items-center gap-1 rounded-lg border px-1.5 py-0.5 align-middle transition-colors",
                  flags[p.idx]
                    ? "border-teal-500/60 bg-teal-500/10 text-foreground dark:border-teal-400/50 dark:bg-teal-400/10"
                    : "border-foreground/20 bg-foreground/[0.04] text-muted-foreground line-through decoration-foreground/30 dark:border-white/20 dark:bg-white/[0.04]",
                )}
              >
                {flags[p.idx] ? (
                  <span dir="ltr" className="math-chip max-w-64 overflow-x-auto" dangerouslySetInnerHTML={{ __html: latexToHtml(candidates[p.idx].latex, false) }} />
                ) : (
                  <span dir="auto">{candidates[p.idx].text}</span>
                )}
              </button>
            ),
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFlags(candidates.map(() => true))}
            className="rounded-lg text-[0.7rem] font-bold"
          >
            <ListChecks className="size-3.5" />
            همه به فرمول
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFlags(candidates.map(() => false))}
            className="rounded-lg text-[0.7rem] font-bold"
          >
            <X className="size-3.5" />
            همه به متن ساده
          </Button>
        </div>

        {/* پیش‌نمایش نتیجه */}
        <div className="space-y-1.5">
          <p className="text-[0.7rem] font-bold text-muted-foreground">
            پیش‌نمایش نتیجه:
          </p>
          <div className="max-h-40 overflow-y-auto rounded-xl border border-foreground/[0.08] p-3 text-sm leading-7 dark:border-white/[0.08]">
            <MathText value={result} />
          </div>
        </div>

        <DialogFooter className="gap-2">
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
            onClick={() => onConfirm(result)}
            className="rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white hover:opacity-90"
          >
            درج در متن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
