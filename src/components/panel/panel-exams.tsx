"use client";

import * as React from "react";
import {
  AlertCircle,
  Award,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CloudOff,
  FileQuestion,
  Globe,
  GraduationCap,
  GripVertical,
  History,
  ImagePlus,
  Inbox,
  KeyRound,
  Link as LinkIcon,
  ListChecks,
  Loader2,
  Lock,
  Repeat,
  Timer,
  UsersRound,
  X,
  XCircle,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { faDate, faDigits } from "@/lib/fa";
import {
  countBlanks,
  tableBlankKeys,
  type MatchingOptions,
  type OrderingOptions,
  type TableFillOptions,
} from "@/lib/exam";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/math/math-text";
import { RichContent } from "@/components/rich/rich-content";
import { richTextPreview } from "@/lib/rich/rich-html";
import { MathTextarea, MathTextInput } from "@/components/math/math-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  PanelExam,
  PanelExamListResponse,
  PanelExamResult,
  PanelExamStart,
  PanelQuestionView,
  PanelReviewQuestion,
} from "@/components/panel/types";

import { AnswerFileGallery, AnswerFilePicker } from "./exam-answer-files";
import { acceptsAnswerFiles, DEFAULT_EXAM_UPLOAD_LIMITS, type AnswerFile } from "@/lib/exam-attachments";
import { ExamCountdown } from "@/components/shared/exam-countdown";
import { uploadWithProgress } from "@/lib/upload-client";
import { useKeepAwake } from "@/lib/keep-awake";

/* ————————————————— ابزارهای مشترک ————————————————— */

/** کارت شیشه‌ای هماهنگ با بقیه‌ی پنل */
const CARD =
  "rounded-2xl border border-foreground/[0.08] bg-card/85 p-4 shadow-xl shadow-black/[0.04] backdrop-blur-xl sm:p-6 dark:border-white/[0.08] dark:bg-[#08110e]/70 dark:shadow-black/20";

/** به‌هم‌ریختن قطعی (برای سوال مرتب‌کردنی) — بر اساس شناسه‌ی سوال */
function seededShuffle(length: number, seed: string): number[] {
  const idx = Array.from({ length }, (_, i) => i);
  if (length <= 1) return idx;
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  for (let i = length - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) >>> 0;
    const j = h % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  // اگر به‌هم‌ریختن تغییری نداشت (برای آرایه‌های کوچک)، جابه‌جایی اجباری
  if (idx.every((v, i) => v === i)) {
    [idx[0], idx[length - 1]] = [idx[length - 1], idx[0]];
  }
  return idx;
}

/** مقدار پیش‌فرض پاسخ کاربر برای هر نوع سوال */
function defaultAnswerFor(q: PanelQuestionView): unknown {
  switch (q.type) {
    case "fill_blank":
      return Array.from({ length: countBlanks(q.text) }, () => "");
    case "short_answer":
    case "essay":
      return "";
    case "matching": {
      const o = q.options as MatchingOptions;
      return Array.from({ length: o.left?.length ?? 0 }, () => -1);
    }
    case "ordering": {
      const o = q.options as OrderingOptions;
      return seededShuffle(o.items?.length ?? 0, q.id);
    }
    case "table_fill": {
      const o = q.options as TableFillOptions;
      const map: Record<string, string> = {};
      for (const k of tableBlankKeys(o)) map[k] = "";
      return map;
    }
    default:
      return null; // چندگزینه‌ای / درست-نادرست
  }
}

/** آیا این مقدار «پاسخ خالی» است؟ (null / رشته‌ی تهی / آرایه‌ی تهی‌ها / همه -1)
 *  برای تشخیص پیش‌نویسِ بی‌پاسخ هنگام بازیابی پاسخ‌های ذخیره‌شده‌ی سرور */
function isEmptyAnswer(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) {
    // fill_blank: آرایه‌ی رشته‌ها · matching: آرایه‌ی اندیس‌ها (پیش‌فرض -1)
    return value.every(
      (v) =>
        (typeof v === "string" && v.trim().length === 0) || v === -1
    );
  }
  if (typeof value === "object") {
    // table_fill: نقشه‌ی خانه‌ها — همه تهی؟
    return Object.values(value as Record<string, unknown>).every(
      (v) => typeof v === "string" && v.trim().length === 0
    );
  }
  return false; // عدد (چندگزینه‌ای) و… — پاسخ واقعی است
}

/** نمایش متنی پاسخ کاربر (برگه‌ی مرور) */
function describeUserAnswer(
  q: PanelQuestionView | PanelReviewQuestion,
  user: unknown
): string {
  const opts = q.options as Record<string, unknown>;
  switch (q.type) {
    case "multiple_choice": {
      const list = (opts.options as string[]) ?? [];
      return typeof user === "number" && list[user] ? list[user] : "بی‌پاسخ";
    }
    case "true_false":
      return user === "true"
        ? "درست"
        : user === "false"
          ? "نادرست"
          : "بی‌پاسخ";
    case "fill_blank":
      return Array.isArray(user)
        ? (user as string[]).map((s) => s || "—").join(" / ")
        : "بی‌پاسخ";
    case "short_answer":
    case "essay":
      return typeof user === "string" && user.trim() ? user : "بی‌پاسخ";
    case "matching": {
      const left = (opts.left as string[]) ?? [];
      const right = (opts.right as string[]) ?? [];
      if (!Array.isArray(user)) return "بی‌پاسخ";
      return (user as number[])
        .map((v, i) => `${left[i] ?? "؟"} ← ${v >= 0 ? (right[v] ?? "—") : "بی‌پاسخ"}`)
        .join("؛ ");
    }
    case "ordering": {
      const items = (opts.items as string[]) ?? [];
      if (!Array.isArray(user)) return "بی‌پاسخ";
      return (user as number[]).map((v) => items[v] ?? "؟").join(" ← ");
    }
    case "table_fill": {
      if (!user || typeof user !== "object") return "بی‌پاسخ";
      const headers = (opts.headers as string[]) ?? [];
      return Object.entries(user as Record<string, string>)
        .map(([k, v]) => {
          const c = parseInt(k.split(",")[1] ?? "0", 10);
          return `${headers[c] ?? k}: ${v || "—"}`;
        })
        .join("؛ ");
    }
    default:
      return "—";
  }
}

/** نمایش متنی پاسخ صحیح (برگه‌ی مرور) */
function describeCorrectAnswer(q: PanelReviewQuestion): string {
  if (!q.correctAnswer) return "—";
  const opts = q.options as Record<string, unknown>;
  const ans = q.correctAnswer as Record<string, unknown>;
  switch (q.type) {
    case "multiple_choice": {
      const list = (opts.options as string[]) ?? [];
      const i = (ans.answer as number) ?? 0;
      return list[i] ?? "—";
    }
    case "true_false":
      return (ans.answer as string) === "true" ? "درست" : "نادرست";
    case "fill_blank": {
      const blanks = (ans.blanks as string[][]) ?? [];
      return blanks.map((b) => b.join(" یا ")).join(" / ");
    }
    case "short_answer":
      return ((ans.accepted as string[]) ?? []).join(" یا ");
    case "essay":
      return (ans.sample as string) || "— (تشریحی — با تصحیح مدیر)";
    case "matching": {
      const left = (opts.left as string[]) ?? [];
      const right = (opts.right as string[]) ?? [];
      const pairs = (ans.pairs as number[]) ?? [];
      return pairs
        .map((v, i) => `${left[i] ?? "؟"} ← ${right[v] ?? "—"}`)
        .join("؛ ");
    }
    case "ordering": {
      const items = (opts.items as string[]) ?? [];
      return items.join(" ← ");
    }
    case "table_fill": {
      const headers = (opts.headers as string[]) ?? [];
      const cells = (ans.cells as Record<string, string[]>) ?? {};
      return Object.entries(cells)
        .map(([k, v]) => {
          const c = parseInt(k.split(",")[1] ?? "0", 10);
          return `${headers[c] ?? k}: ${v.join(" یا ")}`;
        })
        .join("؛ ");
    }
    default:
      return "—";
  }
}

/** قالب زمان شمار mm:ss */
function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${faDigits(m)}:${faDigits(String(s).padStart(2, "0"))}`;
}

/* ————————————————— رسانه‌ی سوال (تصویر/ویدئو) ————————————————— */

function QuestionMedia({
  image,
  video,
  compact = false,
}: {
  image: string;
  video: string;
  compact?: boolean;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);
  const trimmedImage = image.trim();
  const trimmedVideo = video.trim();

  const isDirectVideo =
    /^https?:\/\//i.test(trimmedVideo)
      ? /\.(mp4|webm|ogv|ogg|mov)(\?.*)?$/i.test(trimmedVideo)
      : trimmedVideo.startsWith("/uploads/") ||
        /\.(mp4|webm|ogv|ogg|mov)$/i.test(trimmedVideo);

  return (
    <div className={cn("space-y-3", compact && "space-y-2")}>
      {trimmedImage && !imgFailed ? (
        <img
          src={trimmedImage}
          alt="تصویر سوال"
          onError={() => setImgFailed(true)}
          className={cn(
            "w-auto rounded-xl border border-foreground/[0.1] dark:border-white/[0.1]",
            compact ? "max-h-40" : "max-h-64"
          )}
          style={{ maxWidth: "100%" }}
        />
      ) : null}
      {trimmedVideo ? (
        isDirectVideo ? (
          <video
            src={trimmedVideo}
            controls
            preload="metadata"
            className={cn(
              "w-full rounded-xl border border-foreground/[0.1] dark:border-white/[0.1]",
              compact ? "max-h-40" : "max-h-72"
            )}
          />
        ) : (
          <a
            href={trimmedVideo}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-700 transition-colors hover:bg-violet-500/20 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300"
          >
            <FileQuestion className="size-4" />
            تماشای ویدئو این سوال (تب جدید)
          </a>
        )
      ) : null}
    </div>
  );
}

/* ————————————————— بخش آزمون‌های پنل ————————————————— */

export function ExamsSection() {
  const [exams, setExams] = React.useState<PanelExam[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  // زمان قطعی سرور هنگام آخرین دریافت فهرست — مبنای تایمر معکوس آزمون‌های زمان‌دار
  const [serverNow, setServerNow] = React.useState(Date.now());

  // دیالوگ رمز آزمون رمزدار
  const [pwdExam, setPwdExam] = React.useState<PanelExam | null>(null);
  const [password, setPassword] = React.useState("");
  const [starting, setStarting] = React.useState(false);

  // پلیر آزمون جاری
  const [start, setStart] = React.useState<PanelExamStart | null>(null);

  const load = React.useCallback(async (): Promise<void> => {
    try {
      setLoading(true);
      const res = await fetch("/api/panel/exams", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const json = (await res.json()) as PanelExamListResponse;
      setExams(json.exams);
      setServerNow(json.serverNowMs);
    } catch {
      setExams([]);
      toast.error("دریافت آزمون‌ها ناموفق بود؛ دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** شروع آزمون (بدون رمز — آزمون آزاد/دوره) */
  async function startExam(exam: PanelExam) {
    // آزمون زمان‌داری که تایمرش همین حالا صفر شده: canStart فهرست کهنه است؛
    // سرور تصمیم نهایی را می‌گیرد (پیش از startsAt با 403 رد می‌کند).
    if (starting || (!exam.canStart && !exam.notYetOpen)) return;
    setStarting(true);
    try {
      const res = await fetch(`/api/panel/exams/${exam.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? "خطا در شروع آزمون.");
      }
      setPwdExam(null);
      setPassword("");
      setStart(data as unknown as PanelExamStart);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "خطا در شروع آزمون."
      );
    } finally {
      setStarting(false);
    }
  }

  /** شروع آزمون رمزدار — با رمز واردشده */
  async function startPasswordExam() {
    // مانند startExam — آزمون زمان‌دارِ تازه‌بازشده را رد نکن (سرور تصمیم می‌گیرد)
    if (!pwdExam || starting || (!pwdExam.canStart && !pwdExam.notYetOpen)) return;
    if (password.trim().length === 0) {
      toast.error("رمز آزمون را وارد کنید.");
      return;
    }
    setStarting(true);
    try {
      const res = await fetch(`/api/panel/exams/${pwdExam.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? "رمز آزمون اشتباه است.");
      }
      setPwdExam(null);
      setPassword("");
      setStart(data as unknown as PanelExamStart);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "رمز آزمون اشتباه است."
      );
    } finally {
      setStarting(false);
    }
  }

  const allExams = exams ?? [];

  /* ————— دسته‌بندی «پیش رو» و «گذشته» —————
   * پیش رو / در جریان: آزمون‌هایی که هنوز امکان اقدام وجود دارد — شروع
   *   نوبت جدید، شمارش معکوس تا لحظه‌ی شروع یا ادامه‌ی پاسخ‌برگه‌ی فعال.
   * گذشته و سوابق: آزمون‌هایی که کاربر دیگر نمی‌تواند در آنها نوبت جدیدی
   *   شروع کند — سقف دفعات تکمیل، پایان بازه‌ی ورود، قطع انتشار یا
   *   برداشته‌شدن عضویت دوره/کلاس. سوابق، نمره و وضعیت تصحیح محفوظ می‌ماند. */
  const isUpcoming = (e: PanelExam) =>
    e.canStart || e.activeAttempt || (e.notYetOpen && !e.historyOnly);
  const upcoming = allExams.filter(isUpcoming);
  const past = allExams.filter((e) => !isUpcoming(e));

  // گروه‌بندی آزمون‌های پیش رو بر اساس نوع دسترسی
  const courseExams = upcoming.filter((e) => e.accessType === "course");
  const openExams = upcoming.filter((e) => e.accessType === "open");
  const pwdExams = upcoming.filter((e) => e.accessType === "password");
  const classExams = upcoming.filter((e) => e.accessType === "class");

  return (
    <section aria-label="آزمون‌ها">
      <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4">
        <h2 className="flex items-center gap-2 text-base font-black text-foreground sm:text-lg">
          <ClipboardCheck className="size-5 text-teal-600 dark:text-teal-300" />
          آزمون‌ها
        </h2>
        <span className="select-none rounded-full border border-foreground/10 bg-foreground/[0.04] px-2.5 py-1 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
          {faDigits(exams?.length ?? 0)} آزمون
        </span>
      </div>

      {loading ? (
        <div className={cn(CARD, "flex items-center gap-3 py-8")}>
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
          <span className="text-sm font-bold text-muted-foreground">
            در حال دریافت آزمون‌ها...
          </span>
        </div>
      ) : !exams || exams.length === 0 ? (
        <div
          className={cn(
            CARD,
            "flex flex-col items-center gap-4 px-6 py-12 text-center"
          )}
        >
          <span className="flex size-14 items-center justify-center rounded-2xl bg-foreground/[0.04] dark:bg-white/[0.04]">
            <Inbox className="size-7 text-muted-foreground" />
          </span>
          <p className="text-base font-black text-foreground">
            آزمونی برای شما نمایش داده نمی‌شود
          </p>
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">
            با انتشار آزمون‌های آزاد، رمزدار، آزمون‌های دوره‌های شما یا آزمون‌های
            کلاس‌هایتان، این‌جا فهرست می‌شوند.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* ————— آزمون‌های پیش رو و در جریان ————— */}
          {upcoming.length > 0 ? (
            <>
              <h3 className="flex items-center gap-2 border-b border-foreground/10 pb-2 text-sm font-black text-foreground/90 dark:border-white/10">
                <CalendarClock className="size-4 text-teal-600 dark:text-teal-300" />
                آزمون‌های پیش رو و در جریان
                <span className="rounded-full border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                  {faDigits(upcoming.length)}
                </span>
              </h3>
              {courseExams.length > 0 ? (
                <ExamGroup
                  icon={GraduationCap}
                  title="آزمون‌های دوره‌های من"
                  exams={courseExams}
                  serverNowMs={serverNow}
                  starting={starting}
                  onStart={startExam}
                  onLocked={setPwdExam}
                />
              ) : null}
              {classExams.length > 0 ? (
                <ExamGroup
                  icon={UsersRound}
                  title="آزمون‌های کلاس‌های من"
                  exams={classExams}
                  serverNowMs={serverNow}
                  starting={starting}
                  onStart={startExam}
                  onLocked={setPwdExam}
                />
              ) : null}
              {openExams.length > 0 ? (
                <ExamGroup
                  icon={Globe}
                  title="آزمون‌های آزاد"
                  exams={openExams}
                  serverNowMs={serverNow}
                  starting={starting}
                  onStart={startExam}
                  onLocked={setPwdExam}
                />
              ) : null}
              {pwdExams.length > 0 ? (
                <ExamGroup
                  icon={KeyRound}
                  title="آزمون‌های رمزدار"
                  exams={pwdExams}
                  serverNowMs={serverNow}
                  starting={starting}
                  onStart={startExam}
                  onLocked={setPwdExam}
                />
              ) : null}
            </>
          ) : null}

          {/* ————— آزمون‌های گذشته و سوابق ————— */}
          {past.length > 0 ? (
            <div className="space-y-2.5">
              <h3 className="flex items-center gap-2 border-b border-foreground/10 pb-2 text-sm font-black text-foreground/90 dark:border-white/10">
                <History className="size-4 text-muted-foreground" />
                آزمون‌های گذشته و سوابق
                <span className="rounded-full border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                  {faDigits(past.length)}
                </span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {past.map((exam) => (
                  <ExamCard
                    key={exam.id}
                    exam={exam}
                    serverNowMs={serverNow}
                    starting={starting}
                    onStart={startExam}
                    onLocked={setPwdExam}
                    past
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* ————— دیالوگ رمز آزمون ————— */}
      <Dialog
        open={!!pwdExam}
        onOpenChange={(open) => {
          if (!open) {
            setPwdExam(null);
            setPassword("");
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <KeyRound className="size-5 text-amber-600 dark:text-amber-300" />
              آزمون رمزدار
            </DialogTitle>
            <DialogDescription>
              برای شرکت در «{pwdExam?.title}» رمز آزمون را وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="exam-pwd">رمز آزمون</Label>
            <Input
              id="exam-pwd"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="رمزی که از مدرس/پشتیبانی دریافت کرده‌اید"
              autoComplete="off"
              onKeyDown={(e) => {
                if (e.key === "Enter") void startPasswordExam();
              }}
            />
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              disabled={starting}
              onClick={() => void startPasswordExam()}
              className="rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:shadow-teal-400/40"
            >
              {starting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Lock className="size-4" />
              )}
              ورود به آزمون
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={starting}
              onClick={() => {
                setPwdExam(null);
                setPassword("");
              }}
              className="rounded-xl"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ————— پلیر آزمون ————— */}
      {start ? (
        <ExamPlayer
          start={start}
          onClose={() => { setStart(null); void load(); }}
          onFinished={load}
        />
      ) : null}
    </section>
  );
}

/* ————————————————— گروه آزمون‌ها ————————————————— */

function ExamGroup({
  icon: Icon,
  title,
  exams,
  serverNowMs,
  starting,
  onStart,
  onLocked,
}: {
  icon: typeof Globe;
  title: string;
  exams: PanelExam[];
  /** زمان قطعی سرور — مبنای تایمر معکوس کارت‌های زمان‌دار */
  serverNowMs: number;
  starting: boolean;
  onStart: (exam: PanelExam) => void;
  onLocked: (exam: PanelExam) => void;
}) {
  return (
    <div className="space-y-2.5">
      <h3 className="flex items-center gap-2 text-sm font-black text-foreground/90">
        <Icon className="size-4 text-muted-foreground" />
        {title}
        <span className="rounded-full border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[0.6rem] font-black text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
          {faDigits(exams.length)}
        </span>
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {exams.map((exam) => (
          <ExamCard
            key={exam.id}
            exam={exam}
            serverNowMs={serverNowMs}
            starting={starting}
            onStart={onStart}
            onLocked={onLocked}
          />
        ))}
      </div>
    </div>
  );
}

/* ————————————————— کارت آزمون ————————————————— */

function ExamCard({
  exam,
  serverNowMs,
  starting,
  onStart,
  onLocked,
  past = false,
}: {
  exam: PanelExam;
  /** زمان قطعی سرور هنگام دریافت فهرست — مبنای ساعت مقاوم و تایمر معکوس کارت */
  serverNowMs: number;
  starting: boolean;
  onStart: (exam: PanelExam) => void;
  onLocked: (exam: PanelExam) => void;
  /** کارت «گذشته» — بدون دکمه‌ی شروع؛ صرفاً سوابق، نمره و وضعیت */
  past?: boolean;
}) {
  const last = exam.myAttempts[0] ?? null;

  /* ————— آزمون زمان‌دار که لحظه‌ی شروعش هنوز نرسیده ————— */
  const startsAtMs =
    exam.startsAt !== null ? new Date(exam.startsAt).getTime() : null;
  const gated = startsAtMs !== null && exam.notYetOpen;

  // ساعت مقاوم (مبنای سرور — مصون از اختلاف ساعت دستگاه): فقط برای کارت‌های
  // زمان‌دار تیک می‌خورد؛ با صفر شدن تایمر، دکمه بدون رفرش صفحه باز می‌شود.
  const [localNow, setLocalNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!gated || startsAtMs === null) return;
    const start = performance.now();
    const tick = () => {
      const now = serverNowMs + performance.now() - start;
      // پس از رسیدن به لحظه‌ی شروع، تیک‌های بعدی چیزی را عوض نمی‌کنند
      // (بایل‌اوت ری‌اکت روی مقدار یکسان state).
      setLocalNow((prev) =>
        prev !== null && prev >= startsAtMs ? prev : now,
      );
    };
    tick();
    const iv = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [gated, startsAtMs, serverNowMs]);
  const serverNow = localNow ?? serverNowMs;
  const waiting = gated && startsAtMs !== null && serverNow < startsAtMs;

  // سقف دفعات: سرور تا پیش از زمان شروع، canStart را فقط به‌خاطر تایمر false
  // کرده است؛ شرط دفعات از روی داده‌های موجود بازسازی می‌شود تا پس از باز شدن
  // تایمر، دکمه‌ی درست (شروع/شرکت مجدد یا «سقف دفعات») نمایش داده شود.
  // پاسخ‌برگه‌ی فعال همیشه قابل ادامه است — سقف دفعات فقط «نوبت جدید» را می‌بندد.
  const finishedAttempts =
    exam.attemptCount - (exam.activeAttempt ? 1 : 0);
  const attemptsExhausted = !(
    exam.activeAttempt ||
    (finishedAttempts < exam.maxAttempts &&
      exam.attemptCount < exam.maxAttempts)
  );
  const exhausted = gated ? attemptsExhausted : !exam.canStart;
  // بازه‌ی ورود بسته شده و پاسخ‌برگه‌ی فعالی هم نیست — دکمه‌ی ورود قفل است
  const entryLocked = !gated && exam.entryClosed && !exam.canStart;

  return (
    <div className={cn(CARD, "flex flex-col gap-3 p-4 sm:p-5")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-black leading-6 text-foreground">
            <MathText as="span" value={exam.title} />
          </p>
          {exam.courseTitle ? (
            <p className="mt-1 flex items-center gap-1.5 text-[0.7rem] font-bold text-muted-foreground">
              <LinkIcon className="size-3" />
              {exam.courseTitle}
            </p>
          ) : exam.classTitle ? (
            <p className="mt-1 flex items-center gap-1.5 text-[0.7rem] font-bold text-muted-foreground">
              <UsersRound className="size-3" />
              کلاس {exam.classTitle}
            </p>
          ) : null}
        </div>
        {exam.accessType === "password" ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[0.55rem] font-black text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
            <Lock className="size-3" />
            رمزدار
          </span>
        ) : null}
      </div>

      {exam.description ? (
        <MathText as="p" value={richTextPreview(exam.description)} className="line-clamp-2 text-xs leading-6 text-muted-foreground" />
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.65rem] font-bold text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ListChecks className="size-3.5" />
          {faDigits(exam.questionCount)} سوال
        </span>
        {exam.durationMinutes > 0 ? (
          <span className="flex items-center gap-1.5">
            <Timer className="size-3.5" />
            {faDigits(exam.durationMinutes)} دقیقه
          </span>
        ) : null}
        {exam.allowBack === false ? (
          <span
            className="flex items-center gap-1.5 text-amber-600 dark:text-amber-300"
            title="در این آزمون امکان بازگشت به سوالات قبلی وجود ندارد"
          >
            <Ban className="size-3.5" />
            بدون بازگشت به سوال قبلی
          </span>
        ) : null}
        {/* پایان بازه‌ی ورود — پیش از بسته شدن، به کاربر اعلام می‌شود */}
        {exam.endsAt && !exam.entryClosed ? (
          <span
            className="flex items-center gap-1.5 text-amber-600 dark:text-amber-300"
            title="پایان بازه‌ی ورود به آزمون — پس از آن شروع نوبت جدید ممکن نیست"
          >
            <CalendarClock className="size-3.5" />
            ورود تا {faDate(exam.endsAt)}
          </span>
        ) : null}
      </div>

      {/* آخرین نتیجه — نمره با فونت درشت و رنگ متمایز */}
      {last ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-500/25 bg-teal-500/[0.05] px-3 py-2 dark:border-teal-400/20 dark:bg-teal-400/[0.04]">
          <Award className="size-5 text-teal-600 dark:text-teal-300" />
          <span className="flex items-baseline gap-1.5">
            <span className="text-xl font-black leading-none tabular-nums text-teal-600 dark:text-teal-300">
              {faDigits(last.score ?? last.autoScore)}
            </span>
            <span className="text-xs font-bold text-muted-foreground">
              از {faDigits(last.totalPoints)}
            </span>
          </span>
          <span className="text-[0.6rem] font-bold text-muted-foreground">
            آخرین شرکت: {faDate(last.finishedAt)}
          </span>
          {last.hasEssay && last.score === null ? (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[0.55rem] font-black text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
              در انتظار تصحیح تشریحی
            </span>
          ) : null}
        </div>
      ) : null}

      {/* تایمر معکوس شروع آزمون زمان‌دار — برجسته، بالای دکمه‌ی ورود */}
      {exam.startsAt && waiting ? (
        <ExamCountdown
          startsAtIso={exam.startsAt}
          serverNowMs={serverNowMs}
        />
      ) : null}

      {/* بازه‌ی ورود بسته شده — نوبت جدید ممکن نیست (در کارت گذشته، راهنمای پایین جایگزین است) */}
      {exam.entryClosed && !past ? (
        <div
          className="flex items-center gap-2 rounded-xl border border-foreground/15 bg-foreground/[0.03] px-3 py-2 text-[0.65rem] font-black leading-5 text-muted-foreground dark:border-white/15 dark:bg-white/[0.03]"
          role="note"
        >
          <CalendarClock className="size-3.5 shrink-0" />
          بازه‌ی ورود به این آزمون به پایان رسیده است؛
          {exam.activeAttempt
            ? " اما پاسخ‌برگه‌ی فعال شما باز است و می‌توانید آن را کامل کنید."
            : " دیگر نمی‌توانید نوبت جدیدی شروع کنید."}
        </div>
      ) : null}

      <p className="text-xs font-bold text-muted-foreground">
        {faDigits(exam.attemptCount)} از {faDigits(exam.maxAttempts)} نوبت شرکت
        {!past && (exhausted && !entryLocked ? " — تعداد دفعات مجاز به پایان رسیده است." : exam.activeAttempt ? " — پاسخ‌برگه‌ی فعال دارید؛ پاسخ‌های ذخیره‌شده با «ادامه آزمون» بازیابی می‌شود." : "")}
      </p>

      {/* ————— کارت گذشته: راهنمای وضعیت به‌جای دکمه‌ی اقدام ————— */}
      {past ? (
        <div
          className="mt-auto flex items-center gap-2 rounded-xl border border-foreground/15 bg-foreground/[0.03] px-3 py-2.5 text-[0.65rem] font-black leading-5 text-muted-foreground dark:border-white/15 dark:bg-white/[0.03]"
          role="note"
        >
          <History className="size-3.5 shrink-0" />
          {exam.historyOnly
            ? exam.published === false
              ? "انتشار این آزمون توسط مدیر قطع شده است؛ سوابق شرکت شما محفوظ است."
              : "دسترسی شما به این آزمون پایان یافته است؛ سوابق شرکت شما محفوظ است."
            : exam.activeAttempt
              ? "بازه‌ی ورود به پایان رسیده اما پاسخ‌برگه‌ی فعال شما باز است و می‌توانید آن را کامل کنید."
              : exam.entryClosed
                ? "بازه‌ی ورود به این آزمون به پایان رسیده است."
                : "تعداد دفعات مجاز شرکت شما در این آزمون به پایان رسیده است."}
        </div>
      ) : (
      <div className="mt-auto flex items-center gap-2">
        {waiting ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="h-10 flex-1 rounded-xl border-dashed text-xs font-black text-muted-foreground"
          >
            <CalendarClock className="size-4" />
            شروع آزمون پس از شمارش معکوس
          </Button>
        ) : entryLocked ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="h-10 flex-1 rounded-xl border-dashed text-xs font-black text-muted-foreground"
          >
            <Ban className="size-4" />
            بازه‌ی ورود به پایان رسیده
          </Button>
        ) : exam.accessType === "password" && !exam.activeAttempt ? (
          <Button
            type="button"
            disabled={starting || exhausted || exam.questionCount === 0}
            onClick={() => onLocked(exam)}
            className="h-10 flex-1 rounded-xl bg-gradient-to-l from-amber-400 to-amber-600 text-xs font-black text-amber-950 shadow-lg shadow-amber-500/20 hover:shadow-amber-400/30"
          >
            <KeyRound className="size-4" />
            {exhausted ? "سقف دفعات تکمیل شده" : "ورود با رمز"}
          </Button>
        ) : (
          <Button
            type="button"
            disabled={starting || exhausted || exam.questionCount === 0}
            onClick={() => onStart(exam)}
            className="h-10 flex-1 rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 text-xs font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:shadow-teal-400/40"
          >
            <ClipboardCheck className="size-4" />
            {exhausted ? "سقف دفعات تکمیل شده" : exam.activeAttempt ? "ادامه آزمون" : exam.myAttempts.length > 0 ? "شرکت مجدد" : "شروع آزمون"}
          </Button>
        )}
      </div>
      )}
    </div>
  );
}

/* ————————————————— پلیر آزمون (تمام‌صفحه) ————————————————— */

export function ExamPlayer({
  start,
  onClose,
  onFinished,
}: {
  start: PanelExamStart;
  onClose: () => void;
  onFinished: () => void;
}) {
  const { exam, questions } = start;
  const draftKey = `avid-exam-draft:${start.attemptId}`;
  const draft = React.useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem(draftKey) ?? "null") as { answers?: Record<string, unknown>; current?: number } | null; } catch { return null; }
  }, [draftKey]);
  // پاسخ‌های ذخیره‌شده‌ی خودکار روی سرور (ادامه‌ی آزمون پس از خروج/قطعی)
  const savedAnswers = React.useMemo(
    () => (start.savedAnswers && typeof start.savedAnswers === "object" ? start.savedAnswers : {}),
    [start.savedAnswers]
  );
  const hasRestored = Object.keys(savedAnswers).length > 0;
  const [files, setFiles] = React.useState<AnswerFile[]>(start.answerFiles ?? []);
  const [uploadBusy, setUploadBusy] = React.useState(false);
  // درصد بارگذاری فایل پاسخ (۰ تا ۱۰۰) — null یعنی آپلودی در جریان نیست
  const [uploadPct, setUploadPct] = React.useState<number | null>(null);
  const uploadLock = React.useRef(false);
  const limits = start.uploadLimits ?? DEFAULT_EXAM_UPLOAD_LIMITS;
  const filesEndpoint = `/api/panel/exams/${exam.id}/files?attemptId=${encodeURIComponent(start.attemptId)}`;
  async function addFiles(questionId: string, selected: File[]) {
    if (uploadLock.current) return;
    const remaining = Math.max(0, limits.maxFiles - files.length);
    if (selected.length > remaining) { toast.error("تعداد فایل‌های انتخابی از ظرفیت باقی‌مانده بیشتر است."); return; }
    uploadLock.current = true;
    setUploadBusy(true);
    setUploadPct(0);
    try {
      // فایل‌ها ترتیبی ارسال می‌شوند؛ درصدِ نمایشی «تجمعی» است:
      // سهم فایل‌های تمام‌شده + کسر پیشرفت فایل جاری (حتی ردشده‌ها سهم خود را
      // می‌گیرند تا در پایان همیشه به ۱۰۰٪ برسد).
      let done = 0;
      for (const file of selected) {
        if (!file.size || file.size > limits.maxMb * 1024 * 1024) { toast.error(`حجم فایل ${file.name} مجاز نیست.`); done++; continue; }
        try {
          const data = await uploadWithProgress<AnswerFile>(
            filesEndpoint + "&questionId=" + encodeURIComponent(questionId),
            file,
            {
              headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
              onProgress: (p) => setUploadPct(Math.min(100, Math.round(((done + p.percent / 100) / selected.length) * 100))),
            },
          );
          if (!data) throw new Error("ارسال فایل ناموفق بود.");
          setFiles(old => [...old, data]);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "ارسال فایل ناموفق بود.");
        }
        done++;
      }
    } catch { toast.error("ارتباط برای ارسال فایل برقرار نشد."); }
    finally { uploadLock.current = false; setUploadBusy(false); setUploadPct(null); }
  }
  async function removeFile(id: string) {
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploadBusy(true);
    try {
      const res = await fetch(filesEndpoint + "&fileId=" + encodeURIComponent(id), { method: "DELETE" });
      if (!res.ok) { const data = await res.json().catch(() => null); throw new Error(data?.error ?? "حذف فایل ناموفق بود."); }
      setFiles(old => old.filter(f => f.id !== id));
    } catch (e) { toast.error(e instanceof Error ? e.message : "حذف فایل ناموفق بود."); }
    finally { uploadLock.current = false; setUploadBusy(false); }
  }

  // سوییچ مدیر: امکان بازگشت به سوالات قبلی (پیش‌فرض روشن)
  const allowBack = exam.allowBack !== false;
  // سوییچ مدیر: امکان «مرور دوباره از سوال اول» در سوال آخر (پیش‌فرض فعال)
  const allowReviewRestart = exam.allowReviewRestart !== false;
  // حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — ۰ یعنی بدون محدودیت
  const minSeconds = Math.max(0, Math.floor(exam.minSecondsPerQuestion ?? 0));
  // حالت «مرور دوباره از سوال اول» — جابه‌جایی آزاد بین همه‌ی سوالات برای بازبینی
  const [reviewMode, setReviewMode] = React.useState(false);
  // زمانِ نخستین بازدید هر سوال — مبنای شمارش معکوس دکمه‌ی «سوال بعدی»
  const firstSeenRef = React.useRef<Map<string, number>>(new Map());
  // ثانیه‌های باقی‌مانده تا باز شدن دکمه‌ی «سوال بعدی» (۰ = آزاد)
  const [qLockLeft, setQLockLeft] = React.useState(0);
  // سوالاتی که زمان کافی روی آن‌ها گذاشته شده — آینه‌ی state‌ی نقشه‌ی بالا
  // (خواندن ref هنگام رندر ممنوع است؛ این مجموعه در هر تیک به‌روز می‌شود)
  const [unlockedIds, setUnlockedIds] = React.useState<ReadonlySet<string>>(
    () => new Set()
  );

  // پاسخ‌های کاربر — به ازای شناسه‌ی هر سوال
  // اولویت بازیابی: پیش‌نویس همین تب (تازه‌تر) > ذخیره‌ی خودکار سرور > پیش‌فرض
  const [answers, setAnswers] = React.useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {};
    for (const q of questions) {
      const draftVal =
        draft?.answers && q.id in draft.answers ? draft.answers[q.id] : undefined;
      initial[q.id] =
        draftVal !== undefined && !isEmptyAnswer(draftVal)
          ? draftVal
          : q.id in savedAnswers
            ? savedAnswers[q.id]
            : defaultAnswerFor(q);
    }
    return initial;
  });

  const [current, setCurrent] = React.useState(() => {
    // پیش‌نویس همین تب ملاک است؛ وگرنه سوال جاریِ ذخیره‌شده روی سرور
    const fromDraft = Number.isInteger(draft?.current) ? (draft!.current as number) : null;
    if (fromDraft !== null)
      return Math.min(Math.max(0, fromDraft), Math.max(0, questions.length - 1));
    const rid = start.resumeQuestionId ?? null;
    if (rid) {
      const idx = questions.findIndex((q) => q.id === rid);
      if (idx >= 0) return idx;
    }
    return 0;
  });
  const [phase, setPhase] = React.useState<"exam" | "submitting" | "result">(
    "exam"
  );
  const [result, setResult] = React.useState<PanelExamResult | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  // آخرین نسخه‌ی پاسخ‌ها برای ارسال خودکار پایان زمان
  const answersRef = React.useRef(answers);
  React.useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  /* ————— ذخیره‌ی خودکار پاسخ‌ها روی سرور —————
   * با هر جابه‌جایی بین سوالات (بعدی/قبلی/نقطه‌های ناوبری) و کمی پس از
   * آخرین تغییر پاسخ، پاسخ‌ها روی سرور ذخیره می‌شوند تا با خروج از آزمون،
   * بستن تب یا قطعی اینترنت، «ادامه‌ی آزمون» از همان‌جا ممکن بماند. */
  const [saveState, setSaveState] = React.useState<"idle" | "saving" | "saved" | "error">(
    () => (hasRestored ? "saved" : "idle")
  );
  const saveRevision = React.useRef(start.saveRevision ?? 0);
  const saveInFlight = React.useRef(false);
  const saveQueued = React.useRef(false);
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // سوال مقصد هنگام جابه‌جایی — ذخیره‌ی خودکار باید «سوالی که کاربر به آن می‌رود»
  // را ثبت کند نه سوالی که ترک می‌کند (پیش از به‌روزرسانی state شلیک می‌شود)
  const saveTargetQidRef = React.useRef<string | null>(null);
  const phaseRef = React.useRef(phase);
  React.useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const currentRef = React.useRef(current);
  React.useEffect(() => {
    currentRef.current = current;
  }, [current]);

  const saveEndpoint = `/api/panel/exams/${exam.id}/save`;

  /** ارسال پاسخ‌ها به سرور — با قفل ضد هم‌زمانی و صفِ «حین ارسال پاسخ رسید» */
  const persistAnswers = React.useCallback(async (): Promise<void> => {
    // پس از ثبت نهایی/در حال ثبت، ذخیره‌ی خودکار دیگر معنا ندارد
    if (phaseRef.current !== "exam") return;
    if (saveInFlight.current) {
      saveQueued.current = true;
      return;
    }
    saveInFlight.current = true;
    setSaveState("saving");
    try {
      const res = await fetch(saveEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: start.attemptId,
          revision: ++saveRevision.current,
          answers: answersRef.current,
          currentQuestionId:
            saveTargetQidRef.current ??
            questions[currentRef.current]?.id ??
            null,
        }),
      });
      if (!res.ok) throw new Error("save failed");
      setSaveState("saved");
    } catch {
      setSaveState("error");
    } finally {
      saveInFlight.current = false;
      if (saveQueued.current && phaseRef.current === "exam") {
        saveQueued.current = false;
        void persistAnswers();
      }
    }
  }, [saveEndpoint, start.attemptId, questions]);

  /** ذخیره‌ی با تأخیر — پس از هر تغییر پاسخ (حین تایپ مدام شلیک نشود) */
  const queueSave = React.useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void persistAnswers();
    }, 1500);
  }, [persistAnswers]);

  /** ذخیره‌ی فوری — هنگام جابه‌جایی بین سوالات یا خروج از پلیر */
  const flushSave = React.useCallback(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    void persistAnswers();
  }, [persistAnswers]);

  /** جابه‌جایی به سوال i — ذخیره‌ی فوری همراه با ثبت «سوال مقصد» تا ادامه‌ی
   *  آزمون پس از خروج دقیقاً از همان سوالی باشد که کاربر روی آن رفته است */
  const goTo = React.useCallback(
    (i: number) => {
      const target = questions[i];
      if (target) saveTargetQidRef.current = target.id;
      flushSave();
      setCurrent(i);
    },
    [questions, flushSave]
  );

  // پاک‌سازی تایمرِ در انتظار هنگام unmount
  React.useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  // بیدِ خروج از صفحه/مخفی‌شدن تب — آخرین لحظه، حتی بدون منتظر ماندن fetch
  React.useEffect(() => {
    const beacon = () => {
      if (phaseRef.current !== "exam") return;
      try {
        const blob = new Blob(
          [
            JSON.stringify({
              attemptId: start.attemptId,
              revision: ++saveRevision.current,
              answers: answersRef.current,
              currentQuestionId:
                saveTargetQidRef.current ??
                questions[currentRef.current]?.id ??
                null,
            }),
          ],
          { type: "application/json" }
        );
        navigator.sendBeacon(saveEndpoint, blob);
      } catch {
        /* best effort */
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") beacon();
    };
    window.addEventListener("pagehide", beacon);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", beacon);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [saveEndpoint, start.attemptId]);

  // بازیابی پاسخ‌های ذخیره‌شده — اطلاع‌رسانی یک‌باره در شروع ادامه‌ی آزمون
  const restoredNotified = React.useRef(false);
  React.useEffect(() => {
    if (hasRestored && !restoredNotified.current) {
      restoredNotified.current = true;
      toast.success("پاسخ‌های ذخیره‌شده‌ی شما بازیابی شد؛ ادامه دهید.");
    }
  }, [hasRestored]);

  const [submitting, setSubmitting] = React.useState(false);
  const submitLock = React.useRef(false);
  React.useEffect(() => {
    if (phase === "result") return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({ answers, current })); } catch { /* private browsing */ }
  }, [answers, current, phase, draftKey]);
  // InstallBanner is mounted outside the exam player; the attribute also handles a newly fired install event.
  React.useEffect(() => {
    document.documentElement.setAttribute("data-exam-active", "true");
    return () => document.documentElement.removeAttribute("data-exam-active");
  }, []);

  // روشن ماندن اجباری صفحه در حین آزمون — حتی بدون لمس/کلیک (Wake Lock)
  useKeepAwake(phase === "exam");

  // شمارش معکوس حداقل‌زمان هر سوال — با نخستین ورود به هر سوال آغاز می‌شود؛
  // سوال‌هایی که پیش‌تر به‌اندازه‌ی کافی روی آن‌ها وقت گذاشته شده بلافاصله آزادند
  React.useEffect(() => {
    if (phase !== "exam" || minSeconds <= 0) {
      setQLockLeft(0);
      setUnlockedIds(new Set());
      return;
    }
    const q = questions[current];
    if (!q) return;
    if (!firstSeenRef.current.has(q.id)) {
      firstSeenRef.current.set(q.id, Date.now());
    }
    const enteredAt = firstSeenRef.current.get(q.id) as number;
    const tick = () => {
      const now = Date.now();
      setQLockLeft(
        Math.max(
          0,
          Math.ceil((enteredAt + minSeconds * 1000 - now) / 1000)
        )
      );
      // مجموعه‌ی سوالات آزادشده — بدون خواندن ref هنگام رندر
      const unlocked = new Set<string>();
      for (const [qid, seen] of firstSeenRef.current) {
        if (now - seen >= minSeconds * 1000) unlocked.add(qid);
      }
      setUnlockedIds(unlocked);
    };
    tick();
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [current, phase, minSeconds, questions]);

  /** آیا رفتن به سوال i مجاز است؟ (حداقل‌زمان هر سوال + قانون بدون بازگشت)
   *  در حالت مرور (reviewMode) همه‌ی سوالات آزادند. */
  const canJumpTo = React.useCallback(
    (i: number) => {
      if (i === current) return true;
      if (reviewMode) return true;
      if (i < current) return allowBack;
      // حرکت رو به جلو با نقطه‌های ناوبری: فقط به سوالاتی که پیش‌تر دیده
      // شده و زمان کافی روی آن‌ها گذاشته شده است (ضمانت حداقل‌زمان)
      if (minSeconds > 0) {
        const target = questions[i];
        if (!target) return false;
        return unlockedIds.has(target.id);
      }
      return true;
    },
    [current, reviewMode, allowBack, minSeconds, questions, unlockedIds]
  );

  /** ثبت نهایی پاسخ‌ها */
  const submit = React.useCallback(async (): Promise<void> => {
    if (submitting || uploadLock.current || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setPhase("submitting");
    try {
      const res = await fetch(`/api/panel/exams/${exam.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: start.attemptId,
          revision: ++saveRevision.current,
          answers: answersRef.current,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? "خطا در ثبت پاسخ‌ها.");
      }
      setResult(data as unknown as PanelExamResult);
      try { sessionStorage.removeItem(draftKey); } catch { /* private browsing */ }
      setPhase("result");
      setConfirmOpen(false);
      toast.success("پاسخ‌های شما ثبت شد.");
      onFinished();
    } catch (error) {
      setPhase("exam");
      toast.error(
        error instanceof Error ? error.message : "خطا در ثبت پاسخ‌ها."
      );
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }, [exam.id, start.attemptId, submitting, onFinished, draftKey]);

  // شمارش معکوس (در صورت محدودیت زمانی) + ثبت خودکار در پایان.
  // ساعت مقاوم: اختلاف سرور/دستگاه یک‌بار محاسبه می‌شود تا ساعت کجِ دستگاه
  // تایمر را جلو/عقب نیندازد — مرز زمانی نهایی را سرور تعیین می‌کند.
  const clockOffsetRef = React.useRef(
    typeof start.serverNowMs === "number" ? start.serverNowMs - Date.now() : 0
  );
  React.useEffect(() => {
    if (exam.durationMinutes <= 0) return;
    const deadline =
      new Date(start.startedAt).getTime() +
      exam.durationMinutes * 60000 +
      3000;
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((deadline - (Date.now() + clockOffsetRef.current)) / 1000)
      );
      setSecondsLeft(left);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [exam.durationMinutes, start.startedAt]);

  React.useEffect(() => {
    if (secondsLeft === 0 && phase === "exam" && !uploadBusy) {
      toast.warning("زمان آزمون تمام شد؛ پاسخ‌ها به‌صورت خودکار ثبت شد.");
      void submit();
    }
  }, [secondsLeft, phase, submit, uploadBusy]);

  const q = questions[current];

  /** آیا این سوال پاسخ دارد؟ (برای نقطه‌های ناوبری) */
  function isAnswered(question: PanelQuestionView): boolean {
    if (files.some(f => f.questionId === question.id)) return true;
    const a = answers[question.id];
    switch (question.type) {
      case "multiple_choice":
      case "true_false":
        return a !== null && a !== undefined;
      case "fill_blank":
        return Array.isArray(a) && (a as string[]).some((s) => s.trim());
      case "short_answer":
      case "essay":
        return typeof a === "string" && a.trim().length > 0;
      case "matching":
        return (
          Array.isArray(a) && (a as number[]).some((v) => v >= 0)
        );
      case "ordering":
        return true;
      case "table_fill":
        return !!(
          a &&
          typeof a === "object" &&
          Object.values(a as Record<string, string>).some((s) => s.trim())
        );
      default:
        return false;
    }
  }

  /** تعداد سوالات بی‌پاسخ — برای پیام تأیید پایان آزمون */
  const unansweredCount = questions.filter(
    (question) => !isAnswered(question)
  ).length;

  const setAnswer = (qid: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [qid]: value }));
    // ذخیره‌ی خودکار — کمی پس از آخرین تغییر (تایپ پیوسته شلیک نکند)
    queueSave();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background">
      {/* ————— نوار بالای پلیر ————— */}
      <header className="sticky top-0 z-10 border-b border-foreground/[0.08] bg-background/95 px-4 py-3 backdrop-blur-md dark:border-white/[0.08]">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/25">
            <ClipboardCheck className="size-5 text-teal-950" strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-foreground">
              <MathText as="span" value={exam.title} />
            </p>
            <p className="text-[0.65rem] font-bold text-muted-foreground">
              {phase === "result"
                ? "برگه‌ی مرور پاسخ‌ها"
                : `سوال ${faDigits(current + 1)} از ${faDigits(questions.length)}`}
            </p>
          </div>

          {secondsLeft !== null && phase !== "result" ? (
            <span
              className={cn(
                "flex select-none items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-black tabular-nums",
                secondsLeft <= 60
                  ? "animate-pulse border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300"
                  : "border-foreground/[0.1] bg-foreground/[0.04] text-foreground dark:border-white/[0.1] dark:bg-white/[0.04]"
              )}
              role="timer"
              aria-live="off"
            >
              <Clock className="size-4" />
              {formatCountdown(secondsLeft)}
            </span>
          ) : null}

          {/* وضعیت ذخیره‌ی خودکار پاسخ‌ها روی سرور */}
          {phase === "exam" ? (
            <span
              role="status"
              title={
                saveState === "error"
                  ? "ذخیره‌ی پاسخ‌ها ناموفق بود — اتصال اینترنت را بررسی کنید؛ با بازگشت اتصال دوباره تلاش می‌شود"
                  : saveState === "saving"
                    ? "در حال ذخیره‌ی پاسخ‌ها روی سرور"
                    : "پاسخ‌های شما تا این لحظه روی سرور ذخیره شده است"
              }
              className={cn(
                "hidden select-none items-center gap-1 rounded-xl border px-2 py-1.5 text-[0.6rem] font-black sm:flex",
                saveState === "error"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                  : "border-foreground/[0.1] bg-foreground/[0.04] text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.04]"
              )}
            >
              {saveState === "saving" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : saveState === "error" ? (
                <CloudOff className="size-3.5" />
              ) : (
                <CheckCircle2 className="size-3.5" />
              )}
              {saveState === "error"
                ? "ذخیره نشد"
                : saveState === "saving"
                  ? "در حال ذخیره"
                  : "ذخیره شد"}
            </span>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              // پیش از خروج، پاسخ‌ها تا همین لحظه ذخیره می‌شوند
              flushSave();
              onClose();
            }}
            disabled={uploadBusy || submitting}
            aria-label="بستن آزمون"
            className="size-9 shrink-0 rounded-xl text-muted-foreground"
          >
            <X className="size-5" />
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {phase === "result" && result ? (
          /* ————— نتیجه و مرور ————— */
          <ExamResultView result={result} questions={questions} />
        ) : phase === "submitting" ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <Loader2 className="size-10 animate-spin text-teal-600 dark:text-teal-300" />
            <p className="text-sm font-black text-foreground">
              در حال ثبت پاسخ‌ها...
            </p>
          </div>
        ) : (
          /* ————— سوال جاری ————— */
          <div className="flex flex-col gap-5">
            {/* نقطه‌های ناوبری */}
            <div className="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="رفتن به سوال">
              {questions.map((question, i) => {
                const pastBlocked = !allowBack && !reviewMode && i < current;
                const jumpBlocked = !pastBlocked && !canJumpTo(i);
                return (
                  <button
                    key={question.id}
                    type="button"
                    disabled={pastBlocked || jumpBlocked}
                    onClick={() => {
                      // پیش از جابه‌جایی، پاسخِ همین سوال ذخیره می‌شود
                      goTo(i);
                    }}
                    aria-label={`سوال ${faDigits(i + 1)}`}
                    aria-current={i === current ? "true" : undefined}
                    aria-disabled={pastBlocked || jumpBlocked || undefined}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-lg text-xs font-black tabular-nums transition-all",
                      i === current
                        ? "bg-gradient-to-br from-teal-400 to-emerald-600 text-teal-950 shadow-md shadow-teal-500/25"
                        : isAnswered(question)
                          ? "bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300"
                          : "bg-foreground/[0.05] text-muted-foreground dark:bg-white/[0.05]",
                      (pastBlocked || jumpBlocked) &&
                        "cursor-not-allowed opacity-45"
                    )}
                  >
                    {faDigits(i + 1)}
                  </button>
                );
              })}
            </div>

            {/* اطلاع‌رسانی: آزمون بدون بازگشت */}
            {!allowBack && !reviewMode ? (
              <p className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.65rem] font-black leading-5 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
                <Ban className="size-3.5 shrink-0" />
                در این آزمون امکان بازگشت به سوالات قبلی وجود ندارد؛ پاسخ هر
                سوال را با دقت ثبت کنید.
              </p>
            ) : null}

            {/* اطلاع‌رسانی: حالت مرور دوباره از سوال اول */}
            {reviewMode ? (
              <p className="flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-[0.65rem] font-black leading-5 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300">
                <Repeat className="size-3.5 shrink-0" />
                حالت مرور پاسخ‌ها — سوالات را از ابتدا بازبینی و اصلاح کنید؛ در
                پایان، «ثبت نهایی پاسخ‌ها» را بزنید.
              </p>
            ) : null}

            {/* اطلاع‌رسانی: حداقل زمان هر سوال */}
            {minSeconds > 0 && qLockLeft > 0 && !reviewMode ? (
              <p
                className="flex items-center gap-1.5 rounded-xl border border-foreground/[0.1] bg-foreground/[0.03] px-3 py-2 text-[0.65rem] font-black leading-5 text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.03]"
                role="status"
                aria-live="polite"
              >
                <Timer className="size-3.5 shrink-0 animate-pulse" />
                برای رفتن به سوال بعدی، {faDigits(qLockLeft)} ثانیه روی این سوال
                بمانید.
              </p>
            ) : null}

            <QuestionView
              index={current}
              question={q}
              value={answers[q.id]}
              onChange={(value) => setAnswer(q.id, value)}
            />

            {acceptsAnswerFiles(q.type) && <AnswerFilePicker files={files.filter(f => f.questionId === q.id)} count={files.length} limits={limits} busy={uploadBusy} fileOnly={(q.options as Record<string, unknown>).fileOnly === true} progress={uploadPct} onAdd={selected => void addFiles(q.id, selected)} onRemove={id => void removeFile(id)} />}
            {/* ناوبری قبلی/بعدی + مرور مجدد + ثبت نهایی */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {allowBack || reviewMode ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={current === 0}
                  onClick={() => goTo(Math.max(0, current - 1))}
                  className="rounded-xl"
                >
                  <ChevronRight className="size-4" />
                  سوال قبلی
                </Button>
              ) : null}
              {current < questions.length - 1 ? (
                <Button
                  type="button"
                  disabled={minSeconds > 0 && qLockLeft > 0}
                  onClick={() => {
                    // ذخیره‌ی پاسخ‌ها هنگام رفتن به سوال بعدی — پیش‌نیاز ادامه‌ی آزمون
                    goTo(Math.min(questions.length - 1, current + 1));
                  }}
                  className="rounded-xl bg-gradient-to-l from-teal-400 to-emerald-500 font-black text-teal-950 shadow-lg shadow-teal-500/25 hover:shadow-teal-400/40"
                >
                  {/* شمارش معکوس حداقل‌زمان روی خود دکمه‌ی بعدی */}
                  {minSeconds > 0 && qLockLeft > 0 ? (
                    <span className="flex items-center gap-1.5 tabular-nums" aria-live="polite">
                      <Timer className="size-4 animate-pulse" />
                      {faDigits(qLockLeft)}
                    </span>
                  ) : null}
                  سوال بعدی
                  <ChevronLeft className="size-4" />
                </Button>
              ) : null}
              {/* مرور دوباره از سوال اول — در سوال آخر (سوییچ مدیر، پیش‌فرض فعال) */}
              {current === questions.length - 1 &&
              allowReviewRestart &&
              !reviewMode ? (
                <Button
                  type="button"
                  onClick={() => {
                    setReviewMode(true);
                    goTo(0);
                  }}
                  className="rounded-xl bg-gradient-to-l from-violet-400 to-violet-600 font-black text-violet-950 shadow-lg shadow-violet-500/25 hover:shadow-violet-400/40"
                >
                  <Repeat className="size-4" />
                  مرور دوباره از سوال اول
                </Button>
              ) : null}
              <Button
                type="button"
                disabled={uploadBusy}
                onClick={() => setConfirmOpen(true)}
                className="ms-auto rounded-xl bg-gradient-to-l from-violet-400 to-violet-600 font-black text-violet-950 shadow-lg shadow-violet-500/25 hover:shadow-violet-400/40"
              >
                <ClipboardCheck className="size-4" />
                ثبت نهایی پاسخ‌ها
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* ————— تأیید پایان آزمون ————— */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent dir="rtl" className="max-w-sm rounded-2xl">
          <DialogHeader className="text-right">
            <DialogTitle className="text-base">پایان آزمون</DialogTitle>
          </DialogHeader>

          <div className="space-y-2 text-right">
            {unansweredCount > 0 ? (
              <p className="flex items-center gap-2 text-sm font-bold leading-6 text-foreground">
                <AlertCircle
                  className="size-4 shrink-0 text-amber-500"
                  aria-hidden
                />
                <span>
                  شما به{" "}
                  <span className="font-black tabular-nums text-amber-600 dark:text-amber-300">
                    {faDigits(unansweredCount)}
                  </span>{" "}
                  سوال پاسخ نداده‌اید.
                </span>
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm font-bold leading-6 text-foreground">
                <CheckCircle2
                  className="size-4 shrink-0 text-teal-500"
                  aria-hidden
                />
                <span>شما به همه‌ی سوالات پاسخ داده‌اید.</span>
              </p>
            )}

            <p className="text-sm font-black leading-6 text-foreground">
              آیا می‌خواهید آزمون پایان یابد؟
            </p>
          </div>

          <DialogDescription className="text-xs leading-5">
            پس از پایان آزمون امکان ویرایش پاسخ‌ها وجود ندارد.
          </DialogDescription>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className="rounded-xl bg-gradient-to-l from-violet-400 to-violet-600 font-black text-violet-950 shadow-lg shadow-violet-500/25"
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              بله
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl"
            >
              خیر
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ————————————————— نمایش یک سوال + ورودی پاسخ ————————————————— */

function QuestionView({
  index,
  question,
  value,
  onChange,
}: {
  index: number;
  question: PanelQuestionView;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const opts = question.options as Record<string, unknown>;
  // فقط فایل پاسخ — کادر پاسخ متنی برای کاربر مخفی است (سوییچ مدیر)
  const fileOnly = opts.fileOnly === true;

  return (
    <div className={cn(CARD, "space-y-4")}>
      {/* متن سوال */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.05] text-sm font-black tabular-nums text-foreground dark:bg-white/[0.05]">
            {faDigits(index + 1)}
          </span>
          <span className="text-[0.65rem] font-black text-muted-foreground">
            {faDigits(question.points)} نمره
          </span>
        </div>

        {question.type === "fill_blank" ? (
          fileOnly ? (
            // فقط فایل: متن سوال به‌صورت ساده (بدون کادرهای جای خالی)
            <div className="text-sm font-bold leading-7 text-foreground">
              <RichContent value={question.text} />
            </div>
          ) : (
            <FillBlankInput
              text={question.text}
              values={Array.isArray(value) ? (value as string[]) : []}
              onChange={(next) => onChange(next)}
            />
          )
        ) : (
          <div className="text-sm font-bold leading-7 text-foreground">
            <RichContent value={question.text} />
          </div>
        )}

        <QuestionMedia image={question.image} video={question.video} />
      </div>

      {/* ورودی پاسخ بر اساس نوع */}
      {question.type === "multiple_choice" ? (
        <div className="space-y-2" role="radiogroup" aria-label="گزینه‌ها">
          {((opts.options as string[]) ?? []).map((option, i) => {
            const active = value === i;
            // تصویر اختیاری گزینه — کنار/زیر متن همان گزینه (گزینه‌ی تصویری)
            const rawImages = opts.images;
            const optImage =
              Array.isArray(rawImages) &&
              typeof (rawImages as unknown[])[i] === "string"
                ? ((rawImages as unknown[])[i] as string).trim()
                : "";
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(i)}
                className={cn(
                  "exam-mc-option flex w-full items-start gap-3 rounded-2xl border p-3.5 text-right transition-all",
                  active
                    ? "border-teal-500/50 bg-teal-500/[0.07] shadow-sm shadow-teal-500/10 dark:border-teal-400/50 dark:bg-teal-400/[0.06]"
                    : "border-foreground/[0.12] bg-foreground/[0.02] hover:border-teal-500/30 dark:border-white/[0.12] dark:bg-white/[0.02] dark:hover:border-teal-400/30",
                  optImage && "items-stretch"
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-all",
                    active
                      ? "mt-0.5 border-teal-500 bg-gradient-to-br from-teal-400 to-emerald-500 dark:border-teal-400"
                      : "mt-0.5 border-foreground/30 bg-card dark:border-white/30"
                  )}
                >
                  {active ? (
                    <CheckCircle2 className="size-3 text-teal-950" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <RichContent
                    as="span"
                    value={option}
                    className="block text-sm font-bold leading-6 text-foreground"
                  />
                  {optImage ? <OptionImage src={optImage} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {question.type === "true_false" ? (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              { v: "true", label: "درست" },
              { v: "false", label: "نادرست" },
            ] as const
          ).map((opt) => {
            const active = value === opt.v;
            return (
              <button
                key={opt.v}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(opt.v)}
                className={cn(
                  "rounded-2xl border py-4 text-base font-black transition-all",
                  active
                    ? "border-teal-500/50 bg-teal-500/[0.07] text-teal-700 shadow-sm shadow-teal-500/10 dark:border-teal-400/50 dark:bg-teal-400/[0.06] dark:text-teal-300"
                    : "border-foreground/[0.12] bg-foreground/[0.02] text-foreground hover:border-teal-500/30 dark:border-white/[0.12] dark:bg-white/[0.02] dark:hover:border-teal-400/30"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {question.type === "short_answer" ? (
        fileOnly ? (
          <FileOnlyHint />
        ) : (
          <div className="space-y-2">
            <Label htmlFor={`sa-${question.id}`}>پاسخ کوتاه شما</Label>
            {opts.allowMath ? (
              <MathTextInput
                id={`sa-${question.id}`}
                value={typeof value === "string" ? value : ""}
                onChange={(v) => onChange(v)}
                placeholder="پاسخ خود را بنویسید..."
              />
            ) : (
              <Input
                id={`sa-${question.id}`}
                value={typeof value === "string" ? value : ""}
                onChange={(e) => onChange(e.target.value)}
                placeholder="پاسخ خود را بنویسید..."
              />
            )}
          </div>
        )
      ) : null}

      {question.type === "essay" ? (
        fileOnly ? (
          <FileOnlyHint />
        ) : (
          <div className="space-y-2">
            <Label htmlFor={`es-${question.id}`}>پاسخ تشریحی شما</Label>
            {opts.allowMath ? (
              <MathTextarea
                id={`es-${question.id}`}
                value={typeof value === "string" ? value : ""}
                onChange={(v) => onChange(v)}
                placeholder="پاسخ خود را کامل بنویسید؛ با دکمه‌ی ƒx می‌توانید فرمول ریاضی درج کنید."
                className="min-h-36"
              />
            ) : (
              <Textarea
                id={`es-${question.id}`}
                value={typeof value === "string" ? value : ""}
                onChange={(e) => onChange(e.target.value)}
                placeholder="پاسخ خود را کامل بنویسید؛ پس از ثبت، توسط مدرس تصحیح می‌شود..."
                className="min-h-36"
              />
            )}
          </div>
        )
      ) : null}

      {question.type === "matching" ? (
        <MatchingInput
          left={((opts.left as string[]) ?? [])}
          right={((opts.right as string[]) ?? [])}
          values={Array.isArray(value) ? (value as number[]) : []}
          onChange={(next) => onChange(next)}
        />
      ) : null}

      {question.type === "ordering" ? (
        <OrderingInput
          items={((opts.items as string[]) ?? [])}
          values={Array.isArray(value) ? (value as number[]) : []}
          onChange={(next) => onChange(next)}
        />
      ) : null}

      {question.type === "table_fill" ? (
        <TableFillInput
          options={opts as unknown as TableFillOptions}
          values={
            value && typeof value === "object" && !Array.isArray(value)
              ? (value as Record<string, string>)
              : {}
          }
          onChange={(next) => onChange(next)}
        />
      ) : null}
      {question.type === "fill_blank" && fileOnly ? <FileOnlyHint /> : null}
    </div>
  );
}

/** راهنمای «فقط فایل پاسخ» — جایگزین کادر متنی سوال */
function FileOnlyHint() {
  return (
    <p className="flex items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/[0.06] px-3 py-2.5 text-xs font-black leading-6 text-teal-700 dark:border-teal-400/25 dark:bg-teal-400/[0.06] dark:text-teal-300">
      <ImagePlus className="size-4 shrink-0" />
      پاسخ این سوال فقط از طریق ارسال فایل (عکس یا PDF) پذیرفته می‌شود — از
      دکمه‌ی «ارسال عکس جواب» در پایین استفاده کنید.
    </p>
  );
}

/** تصویر گزینه‌ی چهارگزینه‌ای — زیر متن همان گزینه */
function OptionImage({ src }: { src: string }) {
  const [failed, setFailed] = React.useState(false);
  if (failed || !src) return null;
  return (
    <img
      src={src}
      alt="تصویر گزینه"
      onError={() => setFailed(true)}
      loading="lazy"
      className="mt-2 w-auto max-h-44 rounded-xl border border-foreground/[0.1] dark:border-white/[0.1]"
      style={{ maxWidth: "100%" }}
    />
  );
}

/* ————————————————— ورودی جای خالی (داخل متن) ————————————————— */

function FillBlankInput({
  text,
  values,
  onChange,
}: {
  text: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const parts = text.split(/_{3,}/);
  return (
    <p className="text-sm font-bold leading-9 text-foreground">
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          <RichContent as="span" value={part} />
          {i < parts.length - 1 ? (
            <input
              type="text"
              value={values[i] ?? ""}
              onChange={(e) => {
                const next = Array.from(
                  { length: parts.length - 1 },
                  (_, j) => (j === i ? e.target.value : values[j] ?? "")
                );
                onChange(next);
              }}
              placeholder="پاسخ"
              aria-label={`جای خالی ${faDigits(i + 1)}`}
              className="mx-1 inline-block w-32 rounded-lg border-0 border-b-2 border-teal-500/50 bg-teal-500/[0.06] px-2 py-0.5 text-center text-sm font-black text-foreground outline-none transition-colors focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25 dark:border-teal-400/50 dark:bg-teal-400/[0.06]"
            />
          ) : null}
        </React.Fragment>
      ))}
    </p>
  );
}

/* ————————————————— ورودی وصل‌کردنی ————————————————— */

function MatchingInput({
  left,
  right,
  values,
  onChange,
}: {
  left: string[];
  right: string[];
  values: number[];
  onChange: (next: number[]) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[0.7rem] font-bold text-muted-foreground">
        برای هر آیتم ستون اول، گزینه‌ی درست ستون دوم را انتخاب کنید.
      </p>
      <div className="space-y-2">
        {left.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <RichContent
              as="span"
              value={l}
              className="min-w-0 flex-1 rounded-xl border border-foreground/[0.1] bg-foreground/[0.02] px-3 py-2.5 text-sm font-bold leading-6 text-foreground dark:border-white/[0.1] dark:bg-white/[0.02]"
            />
            <Select
              value={values[i] !== undefined && values[i] >= 0 ? String(values[i]) : ""}
              onValueChange={(v) => {
                const next = Array.from(
                  { length: left.length },
                  (_, j) => (j === i ? parseInt(v, 10) : values[j] ?? -1)
                );
                onChange(next);
              }}
            >
              <SelectTrigger dir="rtl" className="w-40 shrink-0">
                <SelectValue placeholder="انتخاب..." />
              </SelectTrigger>
              <SelectContent>
                {right.map((r, j) => (
                  <SelectItem key={j} value={String(j)}>
                    <RichContent as="span" value={r} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ————————————————— ورودی مرتب‌کردنی ————————————————— */

/** ردیف مرتب‌کردنی — قابل جابه‌جایی با کشیدن دستگیره یا دکمه‌های بالا/پایین */
function OrderingRow({
  id,
  pos,
  label,
  total,
  onMove,
}: {
  id: number;
  pos: number;
  label: string;
  total: number;
  onMove: (index: number, delta: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties | undefined = transform
    ? {
        transform: CSS.Translate.toString(transform),
        transition: transition ?? undefined,
      }
    : undefined;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-2 rounded-xl border border-foreground/[0.1] bg-foreground/[0.02] p-2 dark:border-white/[0.1] dark:bg-white/[0.02]",
        isDragging && "relative z-20 opacity-80 ring-2 ring-teal-500/50"
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.05] text-xs font-black tabular-nums text-foreground dark:bg-white/[0.05]">
        {faDigits(pos + 1)}
      </span>
      <RichContent
        as="span"
        value={label}
        className="min-w-0 flex-1 truncate text-sm font-bold text-foreground"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => onMove(pos, -1)}
        disabled={pos === 0}
        aria-label="انتقال به بالا"
        className="size-8 text-muted-foreground"
      >
        <ChevronUp className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => onMove(pos, 1)}
        disabled={pos === total - 1}
        aria-label="انتقال به پایین"
        className="size-8 text-muted-foreground"
      >
        <ChevronDown className="size-4" />
      </Button>
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        aria-label="جابه‌جایی این آیتم با کشیدن"
        title="بکشید و در جای درست رها کنید"
        className="flex size-8 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
    </li>
  );
}

function OrderingInput({
  items,
  values,
  onChange,
}: {
  items: string[];
  values: number[];
  onChange: (next: number[]) => void;
}) {
  const sensors = useSensors(
    // فاصله‌ی ۵ پیکسل برای متمایز شدن از کلیک روی دکمه‌ها
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  function move(index: number, delta: number) {
    const next = [...values];
    const j = index + delta;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    onChange(next);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = values.indexOf(Number(active.id));
    const to = values.indexOf(Number(over.id));
    if (from < 0 || to < 0) return;
    onChange(arrayMove(values, from, to));
  }

  return (
    <div className="space-y-2">
      <p className="text-[0.7rem] font-bold text-muted-foreground">
        ترتیب درست را با کشیدن و رها کردن آیتم‌ها (یا دکمه‌های بالا/پایین) بچینید.
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={values}
          strategy={verticalListSortingStrategy}
        >
          <ul className="space-y-2">
            {values.map((itemIndex, pos) => (
              <OrderingRow
                key={itemIndex}
                id={itemIndex}
                pos={pos}
                label={items[itemIndex] ?? "—"}
                total={values.length}
                onMove={move}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

/* ————————————————— ورودی پرکردن جدول ————————————————— */

function TableFillInput({
  options,
  values,
  onChange,
}: {
  options: TableFillOptions;
  values: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  const { headers, rows } = options;
  return (
    <div className="space-y-2">
      <p className="text-[0.7rem] font-bold text-muted-foreground">
        خانه‌های خالی جدول را پر کنید.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-foreground/[0.1] dark:border-white/[0.1]">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-foreground/[0.04] dark:bg-white/[0.04]">
              {headers.map((h, c) => (
                <th
                  key={c}
                  className="px-3 py-2 text-center text-xs font-black text-muted-foreground"
                >
                  <RichContent value={h} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr
                key={r}
                className="border-t border-foreground/[0.07] dark:border-white/[0.07]"
              >
                {row.map((cell, c) => {
                  const key = `${r},${c}`;
                  const blank = !cell || !cell.trim();
                  return (
                    <td key={c} className="p-1.5">
                      {blank ? (
                        <input
                          type="text"
                          value={values[key] ?? ""}
                          onChange={(e) =>
                            onChange({ ...values, [key]: e.target.value })
                          }
                          aria-label={`خانه ${faDigits(r + 1)},${faDigits(c + 1)}`}
                          placeholder="—"
                          className="w-full min-w-24 rounded-lg border border-dashed border-teal-500/40 bg-teal-500/[0.04] px-2 py-1.5 text-center text-sm font-bold text-foreground outline-none transition-colors focus:ring-2 focus:ring-teal-500/25 dark:border-teal-400/40 dark:bg-teal-400/[0.03]"
                        />
                      ) : (
                        <RichContent
                          as="span"
                          value={cell}
                          className="block px-2 py-1.5 text-center font-bold text-muted-foreground"
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ————————————————— نمایش نتیجه و مرور ————————————————— */

function ExamResultView({
  result,
  questions,
}: {
  result: PanelExamResult;
  questions: PanelQuestionView[];
}) {
  const pct = result.autoMax > 0
    ? Math.round((result.autoScore / result.autoMax) * 100)
    : 0;
  // سوییچ مدیر — نمایش یا عدم نمایش درست/نادرست و نمره‌ی هر سوال در مرور
  const showResult = result.showReviewResult !== false;

  return (
    <div className="flex flex-col gap-5">
      {/* کارت نمره */}
      <div className={cn(CARD, "flex flex-col items-center gap-4 py-8 text-center")}>
        <span
          className={cn(
            "flex size-20 items-center justify-center rounded-full bg-gradient-to-br shadow-xl",
            pct >= 70
              ? "from-emerald-400 to-teal-600 shadow-emerald-500/25"
              : pct >= 50
                ? "from-amber-400 to-amber-600 shadow-amber-500/25"
                : "from-rose-400 to-rose-600 shadow-rose-500/25"
          )}
        >
          <Award className="size-10 text-white" strokeWidth={2.2} />
        </span>
        <div>
          <p className="text-2xl font-black tabular-nums text-foreground">
            {faDigits(result.hasEssay ? result.autoScore : (result.score ?? result.autoScore))}{" "}
            از {faDigits(result.totalPoints)}
          </p>
          <p className="mt-1 text-xs font-bold text-muted-foreground">
            {result.hasEssay
              ? `نمره‌ی سوالات عینی (خودکار) — سوالات تشریحی پس از تصحیح مدرس اعلام می‌شود`
              : `درصد سوالات عینی: ${faDigits(pct)}٪`}
          </p>
        </div>
        {result.hasEssay && result.score === null ? (
          <p className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[0.7rem] font-bold text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
            <AlertCircle className="size-4 shrink-0" />
            این آزمون دارای پاسخ نیازمند تصحیح مدرس است؛ نمره‌ی نهایی پس از تصحیح در همین بخش
            نمایش داده می‌شود.
          </p>
        ) : null}
      </div>

      {/* برگه‌ی مرور سوال به سوال */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-black text-foreground">
          <ListChecks className="size-4 text-teal-600 dark:text-teal-300" />
          مرور پاسخ‌ها
        </h3>
        {result.review.map((item, i) => {
          const question = questions.find((question2) => question2.id === item.id);
          const correct = item.correct;
          // در انتظار تصحیح مدرس — پرچم سرور؛ برای داده‌ی قدیمی correct===null
          const awaiting = item.pendingReview ?? correct === null;
          // بدون نمایش نتیجه: نشان درست/نادرست مخفی، قاب خنثی، بدون نمره‌ی هر سوال
          const neutral = !showResult && !awaiting;
          return (
            <div
              key={item.id}
              className={cn(
                CARD,
                "space-y-3 p-4 sm:p-5",
                neutral && "border-foreground/[0.08] dark:border-white/[0.08]",
                showResult && correct === true &&
                  "border-emerald-500/30 dark:border-emerald-400/25",
                showResult && correct === false && "border-red-500/30 dark:border-red-400/25",
                awaiting &&
                  "border-amber-500/30 dark:border-amber-400/25"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.05] text-xs font-black tabular-nums text-foreground dark:bg-white/[0.05]">
                    {faDigits(i + 1)}
                  </span>
                  {awaiting ? (
                    <Badge3 correct={null} label="در انتظار تصحیح مدرس" />
                  ) : showResult ? (
                    <Badge3
                      correct={correct}
                      label={correct === true ? "درست" : "نادرست"}
                    />
                  ) : null}
                </div>
                {showResult || awaiting ? (
                  <span className="shrink-0 text-[0.65rem] font-black text-muted-foreground">
                    {faDigits(item.earned)} از {faDigits(item.points)} نمره
                  </span>
                ) : (
                  <span className="shrink-0 text-[0.65rem] font-black text-muted-foreground">
                    {faDigits(item.points)} نمره
                  </span>
                )}
              </div>

              {item.type === "fill_blank" && question ? (
                <FillBlankInput
                  text={item.text}
                  values={Array.isArray(item.userAnswer) ? (item.userAnswer as string[]) : []}
                  onChange={() => undefined}
                />
              ) : (
                <div className="text-sm font-bold leading-7 text-foreground">
                  <RichContent value={item.text} />
                </div>
              )}

              {item.image || item.video ? (
                <QuestionMedia image={item.image} video={item.video} compact />
              ) : null}

              <div className="space-y-1.5 rounded-xl bg-foreground/[0.03] p-3 text-xs leading-6 dark:bg-white/[0.03]">
                <p className="text-foreground">
                  <span className="font-black">پاسخ شما: </span>
                  <MathText as="bdi" value={describeUserAnswer(item, item.userAnswer)} />
                </p>
                <AnswerFileGallery files={item.answerFiles ?? []} />
                {result.showCorrectAnswers && item.correctAnswer !== null ? <p className="text-muted-foreground">
                  <span className="font-black">پاسخ صحیح: </span>
                  <MathText as="bdi" value={describeCorrectAnswer(item)} />
                </p> : <p className="text-muted-foreground">پاسخ صحیح پس از آخرین نوبت مجاز نمایش داده می‌شود.</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** نشان درست/نادرست/تشریحی */
function Badge3({
  correct,
  label,
}: {
  correct: boolean | null;
  label: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex select-none items-center gap-1 rounded-full px-2 py-0.5 text-[0.6rem] font-black",
        correct === true
          ? "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
          : correct === false
            ? "bg-red-500/15 text-red-700 dark:bg-red-400/15 dark:text-red-300"
            : "bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
      )}
    >
      {correct === true ? (
        <CheckCircle2 className="size-3" />
      ) : correct === false ? (
        <XCircle className="size-3" />
      ) : (
        <Clock className="size-3" />
      )}
      {label}
    </span>
  );
}
