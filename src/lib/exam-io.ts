/**
 * اعتبارسنجی ورودی‌های آزمون — مشترک بین روت‌های ادمین
 * (ایجاد/ویرایش آزمون و ذخیره‌ی سوالات). خروجی یا داده‌ی پاک یا
 * پیام خطای فارسی (رشته) است.
 */

import { bool, float, int, str } from "@/lib/api-helpers";
import {
  countBlanks,
  isExamAccessType,
  isQuestionType,
  type QuestionType,
} from "@/lib/exam";
import {
  looksLikeRichHtml,
  parseRichText,
  richHtmlToPlainText,
} from "@/lib/rich/rich-html";

/* ---------------- آزمون (ایجاد/ویرایش) ---------------- */

/** پیوند چنددوره‌ای آزمون — دوره + گروه زمانی اختیاری (null = تمام فراگیران دوره) */
export interface ExamCourseTarget {
  courseId: string;
  groupId: string | null;
}

export interface ExamInput {
  title: string;
  description: string;
  accessType: string;
  courseId: string | null;
  classId: string | null;
  /** پیوندهای چنددوره‌ای (accessType=course) — خالی یعنی آزمون تک‌دوره‌ی قدیمی */
  courses: ExamCourseTarget[];
  password: string;
  durationMinutes: number;
  maxAttempts: number;
  allowBack: boolean;
  /** ترتیب تصادفی سوالات برای هر کاربر (seed = پاسخ‌برگه) */
  shuffleQuestions: boolean;
  /** ترتیب تصادفی گزینه‌های چهارگزینه‌ای برای هر کاربر (بدون تغییر پاسخ صحیح) */
  shuffleOptions: boolean;
  /** نمایش درست/نادرست در برگه‌ی مرور پاسخ‌ها */
  showReviewResult: boolean;
  /** زمان شروع زمان‌دار آزمون — null = فعال بلافاصله */
  startsAt: Date | null;
  /** پایان بازه‌ی ورود به آزمون — null = بدون محدودیت پایانی */
  endsAt: Date | null;
  /** حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — ۰ = بدون محدودیت */
  minSecondsPerQuestion: number;
  /** امکان «مرور دوباره از سوال اول» در سوال آخر (پیش‌فرض فعال) */
  allowReviewRestart: boolean;
  /** آزمون اجباری — گذراندن آزمون در بازه‌ی زمانی مشخص‌شده الزامی است */
  mandatory: boolean;
  published: boolean;
}

/** پارس بدنه‌ی ایجاد/ویرایش آزمون — رشته‌ی برگشتی یعنی خطا */
export function parseExamInput(body: unknown): ExamInput | string {
  if (!body || typeof body !== "object") return "داده‌ی ارسالی معتبر نیست.";
  const b = body as Record<string, unknown>;

  const title = str(b.title);
  if (title.length < 2) return "عنوان آزمون حداقل ۲ نویسه است.";

  const accessType = str(b.accessType) || "open";
  if (!isExamAccessType(accessType))
    return "نوع دسترسی آزمون معتبر نیست (دوره / کلاس / آزاد / رمزدار).";

  let courseId: string | null = null;
  if (accessType === "course") {
    courseId = str(b.courseId) || null;
  }

  // — پیوندهای چنددوره‌ای (اختیاری؛ accessType=course) —
  // courses: [{courseId, groupId?}] — انتخاب چند دوره/گروه زمانی؛ خالی یا
  // ارسال‌نشده یعنی همان رفتار قدیمی تک‌دوره (فقط courseId).
  const courses: ExamCourseTarget[] = [];
  if (accessType === "course" && Array.isArray(b.courses)) {
    const seen = new Set<string>();
    for (const item of b.courses) {
      if (!item || typeof item !== "object")
        return "فهرست دوره‌های آزمون معتبر نیست.";
      const c = item as Record<string, unknown>;
      const cid = str(c.courseId);
      if (!cid) return "شناسه‌ی دوره‌ی انتخاب‌شده معتبر نیست.";
      const gidRaw = c.groupId;
      const gid =
        gidRaw === undefined || gidRaw === null || gidRaw === ""
          ? null
          : str(gidRaw) || null;
      if (gidRaw !== undefined && gidRaw !== null && gidRaw !== "" && !gid)
        return "شناسه‌ی گروه زمانی معتبر نیست.";
      const dedupe = `${cid}:${gid ?? ""}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      courses.push({ courseId: cid, groupId: gid });
    }
    if (courses.length === 0)
      return "حداقل یک دوره (یا گروه زمانی) برای آزمون دوره انتخاب کنید.";
    // سازگاری: courseId = اولین پیوند (نمایش ستون دوره و رفتار قدیمی)
    courseId = courses[0].courseId;
  }

  if (accessType === "course" && !courseId)
    return "آزمون دوره باید به یک دوره متصل باشد.";

  // آزمون کلاس — فقط اعضای همان کلاس آن را می‌بینند و می‌توانند باز کنند
  let classId: string | null = null;
  if (accessType === "class") {
    classId = str(b.classId) || null;
    if (!classId) return "آزمون کلاس باید به یک کلاس متصل باشد.";
  }

  let password = str(b.password);
  if (accessType === "password" && password.length < 3)
    return "رمز آزمون رمزدار حداقل ۳ نویسه است.";

  const durationMinutes = int(b.durationMinutes, 0);
  const rawAttempts = b.maxAttempts === undefined ? 1 : b.maxAttempts;
  const maxAttempts = (typeof rawAttempts === "number" || (typeof rawAttempts === "string" && rawAttempts.trim() !== "")) ? Number(rawAttempts) : NaN;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100) return "تعداد دفعات مجاز آزمون باید بین ۱ تا ۱۰۰ باشد.";

  // توضیح آزمون — متن غنی (HTML پاک‌سازی‌شده یا متن ساده‌ی قدیمی)
  const description = parseRichText(b.description, {
    field: "توضیح آزمون",
    max: 4000,
  });
  if (!description.ok) return description.error;

  // زمان شروع زمان‌دار (اختیاری) — ISO قطعی UTC از تقویم شمسی؛ خالی = بلافاصله
  const startsRaw = str(b.startsAt);
  let startsAt: Date | null = null;
  if (startsRaw) {
    const d = new Date(startsRaw);
    if (Number.isNaN(d.getTime()))
      return "تاریخ/ساعت شروع آزمون معتبر نیست.";
    startsAt = d;
  }

  // پایان بازه‌ی ورود (اختیاری) — خالی = بدون محدودیت پایانی؛
  // باید بعد از زمان شروع باشد (اگر شروع تعیین شده)
  const endsRaw = str(b.endsAt);
  let endsAt: Date | null = null;
  if (endsRaw) {
    const d = new Date(endsRaw);
    if (Number.isNaN(d.getTime()))
      return "تاریخ/ساعت پایان بازه‌ی ورود معتبر نیست.";
    endsAt = d;
  }
  if (bool(b.mandatory, false) && !endsAt)
    return "برای آزمون اجباری، تاریخ و ساعت پایان بازه را تعیین کنید.";
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime())
    return "پایان بازه‌ی ورود باید بعد از زمان شروع آزمون باشد.";

  // حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — پیش‌فرض ۵؛ ۰ = بدون محدودیت
  const minSecondsPerQuestion = Math.max(
    0,
    Math.min(3600, int(b.minSecondsPerQuestion, 5))
  );

  return {
    title,
    description: description.value,
    accessType,
    courseId,
    classId,
    courses,
    password: accessType === "password" ? password : "",
    durationMinutes,
    maxAttempts,
    allowBack: bool(b.allowBack, true),
    shuffleQuestions: bool(b.shuffleQuestions, false),
    shuffleOptions: bool(b.shuffleOptions, false),
    showReviewResult: bool(b.showReviewResult, true),
    startsAt,
    endsAt,
    minSecondsPerQuestion,
    allowReviewRestart: bool(b.allowReviewRestart, true),
    mandatory: bool(b.mandatory, false),
    published: bool(b.published, true),
  };
}

/* ---------------- سوالات (ذخیره‌ی گروهی) ---------------- */

export interface QuestionRow {
  id?: string;
  type: string;
  text: string;
  image: string;
  video: string;
  points: number;
  options: string; // JSON
  answer: string; // JSON
  order: number;
}

const nonEmptyStr = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;

function strArray(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const item of v) {
    if (!nonEmptyStr(item)) return null;
    out.push(item);
  }
  return out;
}

/** پارس و اعتبارسنجی لیست سوالات — رشته‌ی برگشتی یعنی خطا */
export function parseQuestionsInput(body: unknown): QuestionRow[] | string {
  if (!body || typeof body !== "object") return "داده‌ی ارسالی معتبر نیست.";
  const raw = (body as Record<string, unknown>).questions;
  if (!Array.isArray(raw) || raw.length === 0)
    return "حداقل یک سوال برای آزمون لازم است.";
  if (raw.length > 200) return "حداکثر ۲۰۰ سوال برای هر آزمون مجاز است.";

  const rows: QuestionRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const q = raw[i] as Record<string, unknown>;
    const n = i + 1;
    const label = `سوال ${n}`;

    const type = str(q.type);
    if (!isQuestionType(type)) return `${label}: نوع سوال معتبر نیست.`;
    const t = type as QuestionType;

    // متن سوال — متن غنی (HTML پاک‌سازی‌شده) برای همه‌ی انواع؛ به‌جز
    // جای‌خالی که منطق تفکیک ___ به متن ساده نیاز دارد → HTML به متن
    // ساده (با $فرمول$) تبدیل می‌شود تا جای‌خالی‌ها سالم بمانند.
    let text: string;
    if (t === "fill_blank") {
      const rawText = str(q.text);
      text = looksLikeRichHtml(rawText)
        ? richHtmlToPlainText(rawText)
        : rawText;
    } else {
      const parsedText = parseRichText(q.text, {
        field: `${label}: متن سوال`,
        max: 8000,
      });
      if (!parsedText.ok) return parsedText.error;
      text = parsedText.value;
    }
    if (!nonEmptyStr(looksLikeRichHtml(text) ? richHtmlToPlainText(text) : text) && t !== "table_fill")
      return `${label}: متن سوال خالی است.`;

    const points = float(q.points, 1);
    if (points <= 0) return `${label}: نمره‌ی سوال باید مثبت باشد.`;

    const image = str(q.image);
    const video = str(q.video);
    const options = (q.options ?? {}) as Record<string, unknown>;
    const answer = (q.answer ?? {}) as Record<string, unknown>;

    switch (t) {
      case "multiple_choice": {
        // گزینه‌ی خالیِ مانده بین گزینه‌های پر — پیام دقیق‌تر از «حداقل دو گزینه»
        const rawOptions = options.options;
        if (
          Array.isArray(rawOptions) &&
          rawOptions.filter(nonEmptyStr).length >= 2 &&
          rawOptions.some((o) => !nonEmptyStr(o))
        )
          return `${label}: گزینه‌های خالی را حذف کنید یا متن همه‌ی گزینه‌ها را کامل کنید.`;
        const opts = strArray(options.options);
        if (!opts || opts.length < 2)
          return `${label}: حداقل دو گزینه‌ی غیرخالی لازم است.`;
        const ans = (answer as { answer?: unknown }).answer;
        if (typeof ans !== "number" || ans < 0 || ans >= opts.length)
          return `${label}: گزینه‌ی صحیح انتخاب نشده است.`;
        // تصویر اختیاری هر گزینه — هم‌اندازه‌ی گزینه‌ها می‌شود (کوتاه‌تر = تکمیل با "")
        const rawImages = options.images;
        let images: string[] | null = null;
        if (Array.isArray(rawImages)) {
          images = opts.map(
            (_, i) =>
              typeof rawImages[i] === "string" ? (rawImages[i] as string).trim() : ""
          );
        }
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify(
            images && images.some((s) => s)
              ? { options: opts, images }
              : { options: opts }
          ),
          answer: JSON.stringify({ answer: Math.round(ans) }),
          order: n,
        });
        break;
      }
      case "true_false": {
        const ans = (answer as { answer?: unknown }).answer;
        if (ans !== "true" && ans !== "false")
          return `${label}: پاسخ صحیح (درست/نادرست) انتخاب نشده است.`;
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({}),
          answer: JSON.stringify({ answer: ans }),
          order: n,
        });
        break;
      }
      case "fill_blank": {
        const blanksCount = countBlanks(text);
        if (blanksCount === 0)
          return `${label}: متن سوال جای خالی باید شامل نشانگر ___ باشد.`;
        const blanksRaw = (answer as { blanks?: unknown }).blanks;
        if (!Array.isArray(blanksRaw) || blanksRaw.length !== blanksCount)
          return `${label}: برای هر ${blanksCount} جای خالی، پاسخ‌های مجاز تعریف کنید.`;
        const blanks: string[][] = [];
        for (const accepted of blanksRaw) {
          const arr = strArray(accepted);
          if (!arr || arr.length === 0)
            return `${label}: هر جای خالی حداقل به یک پاسخ مجاز نیاز دارد.`;
          blanks.push(arr);
        }
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({ fileOnly: bool(options.fileOnly, false) }),
          answer: JSON.stringify({ blanks }),
          order: n,
        });
        break;
      }
      case "short_answer": {
        const accepted = strArray((answer as { accepted?: unknown }).accepted);
        if (!accepted || accepted.length === 0)
          return `${label}: حداقل یک پاسخ صحیح لازم است (پاسخ‌های مجاز با | جدا شوند).`;
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({ allowMath: bool(options.allowMath, false), fileOnly: bool(options.fileOnly, false) }),
          answer: JSON.stringify({ accepted }),
          order: n,
        });
        break;
      }
      case "essay": {
        // پاسخ نمونه (راهنمای تصحیح) — متن غنی پاک‌سازی‌شده
        const rawSample = (answer as { sample?: unknown }).sample;
        const parsedSample = parseRichText(rawSample, {
          field: `${label}: پاسخ نمونه`,
          max: 8000,
        });
        if (!parsedSample.ok) return parsedSample.error;
        const sample = parsedSample.value;
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({ allowMath: bool(options.allowMath, false), fileOnly: bool(options.fileOnly, false) }),
          answer: JSON.stringify({ sample }),
          order: n,
        });
        break;
      }
      case "matching": {
        const left = strArray(options.left);
        const right = strArray(options.right);
        if (!left || left.length < 2)
          return `${label}: حداقل دو آیتم سمت چپ لازم است.`;
        if (!right || right.length < 2)
          return `${label}: حداقل دو آیتم سمت راست لازم است.`;
        const pairs = (answer as { pairs?: unknown }).pairs;
        if (!Array.isArray(pairs) || pairs.length !== left.length)
          return `${label}: پاسخ صحیح هر آیتم چپ تعیین نشده است.`;
        for (const p of pairs) {
          if (typeof p !== "number" || p < 0 || p >= right.length)
            return `${label}: جفت‌کردن صحیح کامل نیست.`;
        }
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({ left, right }),
          answer: JSON.stringify({ pairs: pairs.map((p) => Math.round(p)) }),
          order: n,
        });
        break;
      }
      case "ordering": {
        const items = strArray(options.items);
        if (!items || items.length < 2)
          return `${label}: حداقل دو آیتم برای مرتب‌کردن لازم است.`;
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify({ items }),
          answer: JSON.stringify({}),
          order: n,
        });
        break;
      }
      case "table_fill": {
        const headers = strArray(options.headers);
        if (!headers || headers.length === 0)
          return `${label}: حداقل یک ستون برای جدول لازم است.`;
        const rowsRaw = options.rows;
        if (!Array.isArray(rowsRaw) || rowsRaw.length === 0)
          return `${label}: حداقل یک ردیف برای جدول لازم است.`;
        const table: string[][] = [];
        for (const row of rowsRaw) {
          if (!Array.isArray(row) || row.length !== headers.length)
            return `${label}: تعداد خانه‌های هر ردیف جدول باید با ستون‌ها برابر باشد.`;
          table.push(row.map((cell) => (typeof cell === "string" ? cell : "")));
        }
        // خانه‌های خالی → باید پاسخ مجاز داشته باشند
        const cellsRaw = (answer as { cells?: unknown }).cells;
        const cells =
          cellsRaw && typeof cellsRaw === "object" && !Array.isArray(cellsRaw)
            ? (cellsRaw as Record<string, unknown>)
            : {};
        const tableObj = { headers, rows: table };
        const blankKeys: string[] = [];
        table.forEach((row, r) =>
          row.forEach((cell, c) => {
            if (!cell || !cell.trim()) blankKeys.push(`${r},${c}`);
          })
        );
        for (const key of blankKeys) {
          const accepted = strArray(cells[key]);
          if (!accepted || accepted.length === 0)
            return `${label}: برای هر خانه‌ی خالی جدول حداقل یک پاسخ مجاز لازم است.`;
        }
        const cleanCells: Record<string, string[]> = {};
        for (const key of blankKeys) {
          cleanCells[key] = strArray(cells[key]) ?? [];
        }
        rows.push({
          type, text, image, video, points,
          options: JSON.stringify(tableObj),
          answer: JSON.stringify({ cells: cleanCells }),
          order: n,
        });
        break;
      }
    }
  }
  const usedIds = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const id = raw[i]?.id;
    if (id === undefined || id === null || id === "") continue;
    if (typeof id !== "string" || id.length > 100 || usedIds.has(id)) return "شناسه‌ی سؤال معتبر نیست.";
    usedIds.add(id);
    rows[i].id = id;
  }
  return rows;
}

/**
 * پارس و اعتبارسنجی «یک» سوال (ثبت لحظه‌ای هر سوال در ادیتور سوالات) —
 * از همان منطق اعتبارسنجی لیست استفاده می‌کند؛ n = جایگاه واقعی سوال در
 * فهرست (فقط برای شماره‌ی پیام خطا). رشته‌ی برگشتی یعنی خطا.
 */
export function parseOneQuestion(
  q: unknown,
  n: number
): QuestionRow | string {
  const res = parseQuestionsInput({ questions: [q] });
  if (typeof res === "string") {
    // «سوال 1:» پیشوند پیام‌های خطا با شماره‌ی واقعی سوال جایگزین می‌شود
    return res.replace(/^سوال\s*\d+\s*:/, `سوال ${n}:`);
  }
  return res[0];
}
