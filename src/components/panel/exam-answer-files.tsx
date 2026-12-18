"use client";
import * as React from "react";
import { FileText, ImagePlus, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { faDigits } from "@/lib/fa";
import { cn } from "@/lib/utils";
import { answerFileUrl, type AnswerFile, type ExamUploadLimits } from "@/lib/exam-attachments";
import { UploadProgressBar } from "@/components/shared/upload-progress-bar";

export function AnswerFileGallery({ files, onRemove, disabled }: { files: AnswerFile[]; onRemove?: (id: string) => void; disabled?: boolean }) {
  if (!files.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {files.map(file => (
        <div key={file.id} className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-background">
          <a href={answerFileUrl(file.id)} target="_blank" rel="noopener noreferrer" className="block focus-visible:ring-2 focus-visible:ring-ring" title={file.name}>
            {file.mime.startsWith("image/") ?
              // Private authenticated URL: never pass through the public Next image optimizer.
              <img src={answerFileUrl(file.id)} alt={file.name} className="h-28 w-full bg-muted object-contain" loading="lazy" /> :
              <div className="flex h-28 flex-col items-center justify-center gap-1 bg-muted text-muted-foreground"><FileText className="size-8" /><span className="text-xs font-bold">PDF</span></div>}
            <span dir="auto" className="block truncate px-2 py-1.5 text-xs font-bold">{file.name}</span>
          </a>
          {onRemove && <button type="button" title="حذف فایل" aria-label={`حذف ${file.name}`} disabled={disabled} onClick={() => onRemove(file.id)}
            className="absolute left-1.5 top-1.5 flex size-8 items-center justify-center rounded-full bg-background/95 text-destructive shadow hover:bg-destructive hover:text-white disabled:opacity-50"><X className="size-4" /></button>}
        </div>
      ))}
    </div>
  );
}
export function AnswerFilePicker({ files, count, limits, busy, fileOnly, progress, onAdd, onRemove }: {
  files: AnswerFile[]; count: number; limits: ExamUploadLimits; busy: boolean; fileOnly?: boolean;
  /** درصد بارگذاری فایل پاسخ (۰ تا ۱۰۰) — null/undefined یعنی آپلودی در جریان نیست */
  progress?: number | null;
  onAdd: (files: File[]) => void; onRemove: (id: string) => void;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const full = count >= limits.maxFiles;
  return (
    <section className={cn("space-y-3 rounded-2xl border p-3 sm:p-4", fileOnly ? "border-teal-500/40 bg-teal-500/[0.06]" : "border-teal-500/20 bg-teal-500/[0.03]")}>
      <p className="text-xs font-bold leading-6 text-muted-foreground">{fileOnly ? "پاسخ این سوال فقط با فایل پذیرفته می‌شود؛ عکس پاسخ دست‌نویس یا PDF را ارسال کنید." : "می‌توانید تصویر پاسخ دست‌نویس یا PDF را به‌جای تایپ یا همراه پاسخ متنی ارسال کنید."}</p>
      <AnswerFileGallery files={files} onRemove={onRemove} disabled={busy} />
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,application/pdf,.pdf" multiple className="hidden" onChange={e => { const selected = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; if (selected.length) onAdd(selected); }} />
      <Button type="button" variant={files.length ? "outline" : "default"} disabled={busy || full} onClick={() => input.current?.click()}
        className={files.length ? "h-14 w-full rounded-xl border-dashed border-teal-500/40 text-teal-700 dark:text-teal-300" : "h-14 w-full rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 text-sm font-black text-teal-950"}>
        {busy ? <Loader2 className="size-6 animate-spin" /> : files.length ? <Plus className="size-6" /> : <ImagePlus className="size-6" />}
        {busy ? "در حال پردازش فایل..." : files.length ? "افزودن فایل" : "ارسال عکس جواب"}
      </Button>
      {typeof progress === "number" ? <UploadProgressBar percent={progress} label="در حال بارگذاری فایل پاسخ…" /> : null}
      <p className="text-[0.65rem] leading-5 text-muted-foreground">حداکثر {faDigits(limits.maxMb)} مگابایت برای هر فایل · {faDigits(count)} از {faDigits(limits.maxFiles)} فایل در کل آزمون{full ? " — ظرفیت تکمیل است." : ""}</p>
    </section>
  );
}
