/**
 * چرخه‌ی حیات پاسخ‌برگه‌ی آزمون — سمت سرور.
 *
 * مسئولیت‌ها (چهار اصلاح امنیتی آزمون):
 *   ۱) اسنپ‌شات تنظیمات لحظه‌ی شروع (meta) — ترتیب تصادفی سوال/گزینه، مدت
 *      آزمون و فهرست سوالات در لحظه‌ی ساخت پاسخ‌برگه ثبت می‌شود تا تغییر
 *      تنظیمات توسط مدیر حین آزمون، تصحیح را خراب نکند.
 *   ۲) مرز زمانی قطعی — سرور (نه کلاینت) تصمیم می‌گیرد پاسخ‌برگه‌ی زمان‌دار
 *      هنوز قابل ثبت است یا نه؛ پس از پایان زمان + مهلت، ثبت رد و برگه
 *      خودکار بسته می‌شود.
 *   ۳) شمار «در حال پاسخ‌دهی» — فقط برگه‌های زنده (بدون پایان و داخل مهلت)
 *      حساب می‌شوند؛ برگه‌های رهاشده‌ی منقضی هیچ‌وقت مدیر را قفل نمی‌کنند.
 *   ۴) نهایی‌سازی خودکار برگه‌ی منقضی — با پاسخ‌های ذخیره‌شده (معمولاً خالی)
 *      بسته می‌شود تا کاربر و مدیر گیر نکنند.
 */

import { readExamSnapshot } from "@/lib/exam-snapshot";
import { db } from "@/lib/db";
import {
  gradeAttempt,
  parseJsonField,
  type GradingQuestion,
  type QuestionAnswer,
  type QuestionOptions,
  type QuestionType,
} from "@/lib/exam";

/**
 * مهلت ثبت پس از پایان زمان آزمون (میلی‌ثانیه).
 * ثبت خودکارِ کلاینت ~۳ ثانیه پس از پایان زمان شلیک می‌شود؛ این مهلت
 * جای امنی برای تأخیر شبکه، بیدارشدن دستگاه از خواب و ساعتِ کجِ دستگاه
 * می‌گذارد اما پنجره‌ی «جواب دادن بعد از پایان زمان» را می‌بندد.
 */
export const EXAM_SUBMIT_GRACE_MS = 30_000;

/** ساختار اسنپ‌شات تنظیمات (ExamAttempt.meta — JSON) */
export interface AttemptMeta {
  /** نسخه‌ی ساختار */
  v?: number;
  /** ترتیب تصادفی سوالات در لحظه‌ی شروع */
  shuffleQuestions?: boolean;
  /** ترتیب تصادفی گزینه‌ها در لحظه‌ی شروع */
  shuffleOptions?: boolean;
  /** مدت آزمون (دقیقه) در لحظه‌ی شروع — ۰ = بدون محدودیت */
  durationMinutes?: number;
  /** شناسه‌ی سوالات موجود در لحظه‌ی شروع (به ترتیب اصلی) */
  questionIds?: string[];
  /**
   * شناسه‌ی آخرین سوالی که کاربر روی آن بوده (ذخیره‌ی خودکار حین آزمون) —
   * فقط برای «ادامه‌ی آزمون» خوانده می‌شود؛ بخشی از اسنپ‌شات تصحیح نیست.
   */
  lastQuestionId?: string;
  saveRevision?: number;
}

/** پارس امن اسنپ‌شات — برگه‌های قدیمی «{}» هستند و به پیش‌فرض خالی برمی‌گردند */
export function parseAttemptMeta(raw: string | null | undefined): AttemptMeta {
  if (!raw) return {};
  const parsed = parseJsonField<AttemptMeta>(raw, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

/** V12 snapshot is authoritative; meta only stores resume state and compatible flags. */
export function effectiveAttemptMeta(attempt: { meta: string; examSnapshot?: string | null }): AttemptMeta {
  const meta = parseAttemptMeta(attempt.meta);
  const snapshot = readExamSnapshot(attempt.examSnapshot);
  return snapshot ? { ...meta, durationMinutes: snapshot.durationMinutes, shuffleQuestions: snapshot.shuffleQuestions, shuffleOptions: snapshot.shuffleOptions, questionIds: snapshot.questions.map(q => q.id) } : meta;
}
/** ساخت اسنپ‌شات لحظه‌ی شروع پاسخ‌برگه */
export function buildAttemptMeta(
  exam: {
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    durationMinutes: number;
  },
  questionIds: string[]
): string {
  return JSON.stringify({
    v: 1,
    shuffleQuestions: exam.shuffleQuestions === true,
    shuffleOptions: exam.shuffleOptions === true,
    durationMinutes: Math.max(0, Math.floor(exam.durationMinutes ?? 0)),
    questionIds,
  });
}

/** مبنای پاسخ‌برگه برای محاسبه‌ی مرز زمانی */
interface AttemptTimeBase {
  startedAt: Date;
  meta: string;
  examSnapshot?: string | null;
}

interface AttemptExpiryBase extends AttemptTimeBase {
  /** undefined = انتخاب نشده (کوئری‌های فهرست) — مثل null یعنی بدون پایان */
  finishedAt?: Date | null;
}

/**
 * مرز زمانی قطعی پاسخ‌برگه (میلی‌ثانیه) — null یعنی بدون محدودیت زمانی.
 * مدتِ اسنپ‌شات لحظه‌ی شروع مبناست (مصون از تغییر مدت توسط مدیر)؛
 * برگه‌های قدیمی بدون اسنپ‌شات به مدت فعلی آزمون برمی‌گردند.
 */
export function attemptDeadlineMs(
  attempt: AttemptTimeBase,
  examDurationMinutes: number
): number | null {
  const meta = effectiveAttemptMeta(attempt);
  const minutes =
    typeof meta.durationMinutes === "number"
      ? meta.durationMinutes
      : examDurationMinutes;
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return new Date(attempt.startedAt).getTime() + minutes * 60_000;
}

/**
 * آیا پاسخ‌برگه‌ی زمان‌دار از مهلتِ ثبت گذشته است؟
 * (بدون محدودیت زمانی → هرگز منقضی نمی‌شود)
 */
export function isAttemptExpired(
  attempt: AttemptExpiryBase,
  examDurationMinutes: number,
  nowMs: number = Date.now()
): boolean {
  // بدون پایان (null یا انتخاب‌نشده) → بررسی مهلت؛ با پایان → هرگز منقضی نیست
  if (attempt.finishedAt != null) return false;
  const deadline = attemptDeadlineMs(attempt, examDurationMinutes);
  if (deadline === null) return false;
  return nowMs > deadline + EXAM_SUBMIT_GRACE_MS;
}

/** بازه‌ی زمانی پاسخ‌برگه‌های زنده‌ی یک آزمون */
interface UnfinishedAttemptRow {
  id: string;
  startedAt: Date;
  meta: string;
  examSnapshot?: string | null;
}

/**
 * شمار پاسخ‌برگه‌های «زنده» — در حال پاسخ‌دهی واقعی:
 * بدون پایان و داخل مهلت زمانی. برگه‌ی منقضیِ رهاشده زنده نیست
 * (کاربر دیگر نمی‌تواند آن را ثبت کند) و نباید ویرایش آزمون را قفل کند.
 */
export async function countLiveAttempts(
  examId: string,
  nowMs: number = Date.now()
): Promise<number> {
  const exam = await db.exam
    .findUnique({
      where: { id: examId },
      select: { durationMinutes: true },
    })
    .catch(() => null);
  if (!exam) return 0;
  const unfinished = await db.examAttempt.findMany({
    where: { examId, finishedAt: null },
    select: { id: true, startedAt: true, meta: true, examSnapshot: true, finishedAt: true },
  });
  let live = 0;
  for (const a of unfinished) {
    if (!isAttemptExpired(a, exam.durationMinutes, nowMs)) live += 1;
  }
  return live;
}

/** پیام فارسی قفل ویرایش حین برگزاری */
export function liveAttemptsLockedMessage(live: number): string {
  return `هم‌اکنون ${live} کاربر در حال پاسخ‌دهی به این آزمون است؛ تا پایان برگزاری، ویرایش سوالات و تنظیمات قفل است (فقط تغییر انتشار مجاز است).`;
}

/** خلاصه‌ی تنظیمات آزمون برای مقایسه‌ی تغییرات فرم ویرایش */
interface ExamComparableSettings {
  title: string;
  description: string;
  accessType: string;
  courseId: string | null;
  classId: string | null;
  password: string;
  durationMinutes: number;
  maxAttempts: number;
  allowBack: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showReviewResult: boolean;
  startsAt: Date | string | null;
  endsAt: Date | string | null;
  minSecondsPerQuestion: number;
  allowReviewRestart: boolean;
  /** پیوندهای چنددوره‌ای فعلی — اختیاری */
  courseLinks?: readonly { courseId: string; groupId: string | null }[];
}

/** مهر زمانی یا null — برای مقایسه‌ی امن تاریخ‌ها */
function tsOf(v: Date | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const t = new Date(v as string | Date).getTime();
  return Number.isNaN(t) ? null : t;
}

function linkKey(l: { courseId: string; groupId: string | null }): string {
  return `${l.courseId}|${l.groupId ?? ""}`;
}

/**
 * آیا در فرم ویرایش آزمون، جز «وضعیت انتشار» چیز دیگری تغییر کرده است؟
 * (برای قفل ویرایش حین برگزاری — فقط تغییر انتشار مجاز است تا مدیر بتواند
 * ورود کاربران تازه را قطع کند بی‌آنکه برگه‌های فعال را بر هم بزند)
 */
export function onlyPublicationChanged(
  current: ExamComparableSettings,
  incoming: ExamComparableSettings & {
    courses?: readonly { courseId: string; groupId: string | null }[];
  },
  /** مقایسه‌ی پیوندهای چنددوره‌ای — فرم استاد تک‌دوره است و پیوند نمی‌فرستد */
  compareCourseLinks = true
): boolean {
  const sameTime = (a: Date | string | null, b: Date | string | null) =>
    tsOf(a) === tsOf(b);

  const unchanged =
    current.title === incoming.title &&
    current.description === incoming.description &&
    current.accessType === incoming.accessType &&
    (current.courseId ?? "") === (incoming.courseId ?? "") &&
    (current.classId ?? "") === (incoming.classId ?? "") &&
    current.password === incoming.password &&
    current.durationMinutes === incoming.durationMinutes &&
    current.maxAttempts === incoming.maxAttempts &&
    current.allowBack === incoming.allowBack &&
    current.shuffleQuestions === incoming.shuffleQuestions &&
    current.shuffleOptions === incoming.shuffleOptions &&
    current.showReviewResult === incoming.showReviewResult &&
    sameTime(current.startsAt, incoming.startsAt) &&
    sameTime(current.endsAt, incoming.endsAt) &&
    current.minSecondsPerQuestion === incoming.minSecondsPerQuestion &&
    current.allowReviewRestart === incoming.allowReviewRestart;

  if (!unchanged) return false;

  // پیوندهای چنددوره‌ای — مجموعه‌ی فعلی در برابر ورودی فرم
  if (compareCourseLinks && incoming.accessType === "course") {
    const currentLinks = (current.courseLinks ?? []).map(linkKey).sort();
    const incomingLinks = (incoming.courses ?? []).map(linkKey).sort();
    if (currentLinks.length !== incomingLinks.length) return false;
    for (let i = 0; i < currentLinks.length; i++) {
      if (currentLinks[i] !== incomingLinks[i]) return false;
    }
  }
  return true;
}

/**
 * نهایی‌سازی خودکار پاسخ‌برگه‌ی منقضی — وقتی مهلتِ ثبت گذشته و کاربر
 * دیر رسیده، برگه با پاسخ‌های ذخیره‌شده (معمولاً خالی) بسته می‌شود تا
 * کاربر برای نوبت بعد آزاد شود و ویرایش آزمون هم بازگردد.
 * تاریخ پایان روی خودِ مرز زمانی ثبت می‌شود (نه لحظه‌ی دیررس).
 *
 * خروجی: true = بسته شد؛ false = قبلاً بسته شده یا یافت نشد.
 */
export async function finalizeExpiredAttempt(
  attemptId: string,
  deadlineMs: number
): Promise<boolean> {
  const attempt = await db.examAttempt
    .findUnique({ where: { id: attemptId } })
    .catch(() => null);
  if (!attempt || attempt.finishedAt !== null) return false;

  const meta = effectiveAttemptMeta(attempt);
  // سوالات فعلی آزمون — محدود به اسنپ‌شاتِ همین برگه (حذف/افزودن مدیر بی‌اثر)
  const questions = await db.examQuestion.findMany({
    where: { examId: attempt.examId },
    orderBy: { order: "asc" },
  });
  const snapshotIds = Array.isArray(meta.questionIds)
    ? new Set(meta.questionIds)
    : null;
  const sheet = readExamSnapshot(attempt.examSnapshot)?.questions ?? (snapshotIds
    ? questions.filter((q) => snapshotIds.has(q.id))
    : questions);

  const gradingQuestions: GradingQuestion[] = sheet.map((q) => ({
    id: q.id,
    type: q.type as QuestionType,
    points: q.points,
    options: parseJsonField<QuestionOptions>(q.options, {}),
    answer: parseJsonField<QuestionAnswer>(q.answer, {}),
  }));


  try {
    await db.$transaction(async (tx) => {
      // قفل ردیف — دو نهایی‌سازی هم‌زمان دور هم نزنند
      await tx.$executeRaw`UPDATE "ExamAttempt" SET "id" = "id" WHERE "id" = ${attemptId}`;
      const current = await tx.examAttempt.findUnique({
        where: { id: attemptId },
        select: { finishedAt: true, answers: true },
      });
      if (!current || current.finishedAt !== null) return;

      const files = await tx.examAnswerFile.findMany({
        where: { attemptId },
        select: { questionId: true },
      });
      const grade = gradeAttempt(
        gradingQuestions,
        parseJsonField<Record<string, unknown>>(current.answers, {}),
        new Set(files.map((f) => f.questionId))
      );
      const grades: Record<string, number> = {};
      for (const g of grade.perQuestion) grades[g.questionId] = g.earned;

      await tx.examAttempt.update({
        where: { id: attemptId },
        data: {
          finishedAt: new Date(deadlineMs),
          grades: JSON.stringify(grades),
          autoScore: grade.autoScore,
          totalPoints: grade.totalPoints,
          hasEssay: grade.hasEssay,
          score: grade.hasEssay ? null : grade.autoScore,
          scoreManual: false,
        },
      });
    });
    return true;
  } catch (error) {
    console.error("finalizeExpiredAttempt error:", error);
    return false;
  }
}
