/**
 * انواع مشترک پنل کاربر — مطابق قرارداد تاییدشده‌ی APIهای /api/panel/*
 * (تاریخ‌ها به‌صورت رشته‌ی ISO از JSON می‌آیند)
 */

import type {
  QuestionAnswer,
  QuestionOptions,
  QuestionType,
} from "@/lib/exam";

import type { AnswerFile, ExamUploadLimits } from "@/lib/exam-attachments";

export type PanelInstallmentStatus = "pending" | "paid" | "overdue";
export type PanelPaymentMethod = "cash" | "installment";
export type PanelPaymentStatus = "pending" | "paid" | "failed";

/** قسط — GET /api/panel/me → enrollments[].installments[] (مرتب بر اساس index صعودی) */
export interface PanelInstallment {
  id: string;
  index: number;
  amount: number;
  dueDate: string;
  status: PanelInstallmentStatus;
  paidAt: string | null;
  note: string | null;
  createdAt: string;
}

/** جلسه‌ی حضور و غیاب کاربر — GET /api/panel/me → enrollments[].attendance.sessions[] */
export interface PanelAttendanceSession {
  /** شماره‌ی جلسه (۱ تا N) */
  index: number;
  /** جلسه‌ی در حال برگزاری (فعال) */
  active: boolean;
  /** تاریخ برگزاری جلسه (ISO) — null یعنی بدون تاریخ */
  heldAt: string | null;
  /** null یعنی حضور/غیاب این جلسه هنوز ثبت نشده است */
  present: boolean | null;
}

/** حضور و غیاب ثبت‌نام — GET /api/panel/me → enrollments[].attendance */
export interface PanelAttendance {
  /** تعداد کل جلسات دوره (از تعریف دوره) */
  courseSessions: number;
  /** جلسات ثبت‌شده (برگزارشده/فعال/برنامه‌ریزی‌شده) مرتب بر شماره‌ی جلسه */
  sessions: PanelAttendanceSession[];
}

/** ثبت‌نام دوره همراه اقساط — GET /api/panel/me → enrollments[] (مرتب createdAt نزولی) */
export interface PanelEnrollment {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  course: string;
  /** شناسه‌ی دوره‌ی متناظر (با تطبیق عنوان) — null یعنی دوره حذف/یافت نشد */
  courseId: string | null;
  /** تصویر جلد دوره‌ی متناظر — برای کارت عمودی دوره در پنل؛ null یعنی بدون تصویر */
  courseImageUrl?: string | null;
  status: string; // new | contacted | enrolled | archived
  /** چه کسی در دوره ثبت‌نام شده؟ — self = خودِ کاربر | other = شخص دیگر (مثلاً فرزند) */
  registrantType: string;
  /** نام فرد حاضر در کلاس (y) — فقط وقتی registrantType=other */
  attendeeFirstName: string | null;
  attendeeLastName: string | null;
  /** نسبت فرد ثبت‌نام‌شونده با ثبت‌نام‌کننده (مثلاً: فرزندم) */
  attendeeRelation: string | null;
  /** عضویت در «لیست فراگیران» دوره — true یعنی پرداخت انجام شده (نقدی/اقساطی) یا مدیر افزوده است؛ فقط فراگیران دوره را در پنل می‌بینند */
  learnerList: boolean;
  groupTitle: string | null;
  paymentMethod: PanelPaymentMethod | null;
  paymentAmount: number | null;
  paymentStatus: PanelPaymentStatus;
  paymentGateway: string | null;
  paymentRefId: string | null;
  paidAt: string | null;
  /** کد تخفیف اعمال‌شده (در صورت استفاده) */
  discountCode: string | null;
  /** مبلغ تخفیف (تومان) */
  discountAmount: number | null;
  /** معدل کارآموز در این دوره (۰ تا ۲۰) — null یعنی هنوز ثبت نشده */
  grade: number | null;
  /** دوره‌ی متناظر توسط مدیر «پایان یافته» اعلام شده — true یعنی دوره تمام شده است */
  courseFinished: boolean;
  createdAt: string;
  installments: PanelInstallment[];
  /** حضور و غیاب جلسات دوره — null یعنی دوره‌ی متناظر یافت نشد */
  attendance: PanelAttendance | null;
}

/** کاربر نشست‌دار — GET /api/panel/me → user */
export interface PanelUser {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** کد ملی (اختیاری) — برای استعلام گواهی‌نامه‌ها */
  nationalId: string | null;
  /** نقش حساب — student | teacher؛ استاد بخش‌های ویژه (دوره/کلاس/استریم/مالی) دارد */
  role: "student" | "teacher";
  createdAt: string;
}

/** ثبت‌نامِ انجام‌شده توسط کاربر برای یک زیرمجموعه — GET /api/panel/me → subordinates[].registrations[] */
export interface PanelSubordinateRegistration {
  /** عنوان دوره (تصویر لحظه‌ای هنگام ثبت‌نام) */
  course: string;
  /** نسبت فرد ثبت‌نام‌شونده با ثبت‌نام‌کننده (مثلاً: فرزندم) */
  relation: string | null;
}

/** زیرمجموعه — حساب واقعی که با ثبت‌نام «شخص دیگر» توسط این کاربر
 *  ساخته/یافته شده است؛ او با همان شماره‌ی ثبت‌شده وارد سایت می‌شود. */
export interface PanelSubordinate {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** کد ملی ثبت‌شده هنگام ثبت‌نام (در صورت وجود) */
  nationalId: string | null;
  createdAt: string;
  /** دوره‌هایی که همین کاربر برای این زیرمجموعه ثبت‌نام کرده است */
  registrations: PanelSubordinateRegistration[];
}

/** پاسخ کامل GET /api/panel/me */
export interface PanelMe {
  user: PanelUser;
  enrollments: PanelEnrollment[];
  /** زیرمجموعه‌های کاربر (حساب‌های واقعیِ ثبت‌نام‌شده به‌عنوان «شخص دیگر») —
   *  خالی یعنی کاربر هیچ زیرمجموعه‌ای ندارد و دکمه‌ی «لیست زیر مجموعه‌ها»
   *  در پنل نمایش داده نمی‌شود. */
  subordinates?: PanelSubordinate[];
}

/* ————————————————— آزمون‌ها (پنل کاربر) ————————————————— */

/* ————————————————— گواهینامه‌ها (پنل کاربر) ————————————————— */

/** گواهینامه‌ی صادرشده — GET /api/panel/certificates → certificates[] */
export interface PanelCertificate {
  id: string;
  /** کد رهگیری/اعتبارسنجی روی برگه */
  code: string;
  /** عنوان دوره (تصویر لحظه‌ای) */
  courseTitle: string;
  /** نام فرد حاضر در کلاس (y) — فقط وقتی گواهینامه برای «شخص دیگر» صادر شده (ثبت‌نام توسط این کاربر) */
  attendeeName: string | null;
  /** معدل ثبت‌شده هنگام صدور (۰ تا ۱۰۰) */
  grade: number | null;
  /** توضیح/عنوان اختیاری روی گواهینامه */
  note: string;
  /** فایل آپلودشده‌ی گواهینامه (PDF یا تصویر) — خالی یعنی بدون فایل */
  fileUrl: string;
  issuedAt: string;
}

/** آزمون قابل مشاهده برای کاربر — GET /api/panel/exams → exams[] */
export interface PanelExam {
  id: string;
  title: string;
  description: string;
  accessType: ExamAccess;
  durationMinutes: number;
  /** امکان بازگشت به سوالات قبلی هنگام آزمون (false = فقط حرکت به جلو) */
  allowBack: boolean;
  courseTitle: string | null;
  /** کلاس هدف آزمون کلاسی (فقط برای اعضای همان کلاس نمایش داده می‌شود) */
  classTitle: string | null;
  questionCount: number;
  maxAttempts: number;
  /** زمان شروع زمان‌دار (ISO) — null یعنی بدون زمان‌بندی؛ در پنل با تایمر معکوس نمایش داده می‌شود */
  startsAt: string | null;
  /** پایان بازه‌ی ورود (ISO) — null یعنی بدون محدودیت پایانی */
  endsAt: string | null;
  /** true یعنی لحظه‌ی شروع هنوز نرسیده — شروع ممکن نیست تا صفر شدن تایمر */
  notYetOpen: boolean;
  /** true یعنی بازه‌ی ورود به پایان رسیده — نوبت جدید ممکن نیست؛ ادامه فقط تا مهلت خودِ برگه مجاز است */
  entryClosed: boolean;
  attemptCount: number;
  activeAttempt: boolean;
  /** آزمون اجباری — گذراندن آزمون در بازه‌ی زمانی مشخص‌شده الزامی است */
  mandatory?: boolean;
  /**
   * true یعنی آزمون اجباری است، بازه‌اش بسته شده و کاربر بدون پاسخِ مؤثر
   * مانده — به‌جای نمره «مهلت پایان یافت» نمایش داده می‌شود.
   */
  mandatoryDeadlineMissed?: boolean;
  canStart: boolean;
  /**
   * true یعنی آزمون صرفاً به‌خاطر «سوابق شرکت کاربر» در فهرست است:
   * انتشار قطع شده یا دسترسی (عضویت دوره/کلاس) برداشته شده — نوبت جدید
   * ممکن نیست؛ فقط سوابق، نمره و وضعیت تصحیح نمایش داده می‌شود.
   */
  historyOnly?: boolean;
  /** وضعیت انتشار آزمون — false یعنی مدیر انتشار را قطع کرده است */
  published?: boolean;
  myAttempts: PanelExamAttempt[];
}

/** پاسخ GET /api/panel/exams */
export interface PanelExamListResponse {
  /** زمان قطعی سرور هنگام پاسخ — مبنای تایمر معکوس مقاوم در برابر اختلاف ساعت دستگاه */
  serverNowMs: number;
  exams: PanelExam[];
}

/** نوع دسترسی آزمون از دید کاربر */
export type ExamAccess = "course" | "open" | "password" | "class";

/** سابقه‌ی شرکت کاربر در یک آزمون */
export interface PanelExamAttempt {
  id: string;
  score: number | null;
  autoScore: number;
  totalPoints: number;
  hasEssay: boolean;
  finishedAt: string;
}

/** پاسخ POST /api/panel/exams/[id]/start — سوالات بدون پاسخ صحیح */
export interface PanelExamStart {
  attemptId: string;
  startedAt: string;
  answerFiles: AnswerFile[];
  uploadLimits: ExamUploadLimits;
  /**
   * پاسخ‌های ذخیره‌شده‌ی خودکارِ همین پاسخ‌برگه (ذخیره حین آزمون) —
   * برای بازیابی هنگام ادامه‌ی آزمون؛ اندیس چندگزینه‌ای در «فضای نمایش».
   * غایب/خالی یعنی نوبت تازه یا پاسخی ذخیره نشده است.
   */
  savedAnswers?: Record<string, unknown>;
  saveRevision?: number;
  /** سوال جاریِ لحظه‌ی آخرین ذخیره — برای ادامه از همان سوال؛ null = سوال اول */
  resumeQuestionId?: string | null;
  /** زمان قطعی سرور هنگام شروع — مبنای ساعت مقاوم پلیر (مصون از ساعت کج دستگاه) */
  serverNowMs?: number;
  /** پایان مؤثر این برگه و پایان قطعی آزمون اجباری، به میلی‌ثانیهٔ UTC */
  deadlineMs?: number | null;
  mandatoryEndMs?: number | null;
  exam: {
    id: string;
    title: string;
    description: string;
    durationMinutes: number;
    /** امکان بازگشت به سوالات قبلی هنگام آزمون (false = فقط حرکت به جلو) */
    allowBack: boolean;
    courseTitle: string | null;
    classTitle: string | null;
    /** حداقل زمان اجباری ماندن روی هر سوال (ثانیه) — ۰ = بدون محدودیت */
    minSecondsPerQuestion: number;
    /** امکان «مرور دوباره از سوال اول» (پیش‌فرض فعال) */
    allowReviewRestart: boolean;
  };
  questions: PanelQuestionView[];
}

/** سوال آماده‌ی نمایش (بدون پاسخ صحیح) */
export interface PanelQuestionView {
  id: string;
  type: QuestionType;
  text: string;
  image: string;
  video: string;
  points: number;
  order: number;
  options: QuestionOptions;
}

/** سوال برگه‌ی مرور پس از ثبت پاسخ‌ها */
export interface PanelReviewQuestion {
  id: string;
  type: QuestionType;
  text: string;
  image: string;
  video: string;
  points: number;
  options: QuestionOptions;
  userAnswer: unknown;
  correct: boolean | null;
  earned: number;
  /** true = در انتظار تصحیح مدرس (تشریحی/فایل) — حتی وقتی نمایش نتیجه خاموش است */
  pendingReview?: boolean;
  correctAnswer: QuestionAnswer | null;
  answerFiles?: AnswerFile[];
}

/** پاسخ POST /api/panel/exams/[id]/submit — نمره + برگه‌ی مرور */
export interface PanelExamResult {
  score: number | null;
  autoScore: number;
  autoMax: number;
  totalPoints: number;
  hasEssay: boolean;
  finishedAt: string;
  showCorrectAnswers: boolean;
  /** false = نشان درست/نادرست و نمره‌ی هر سوال در مرور نمایش داده نمی‌شود */
  showReviewResult?: boolean;
  review: PanelReviewQuestion[];
}

/* ————————————————— صفحه‌ی مستقل دوره (پنل کاربر/استاد) ————————————————— */

/** اطلاعات عمومی دوره — GET /api/panel/course/[id] → course */
export interface PanelCourseInfo {
  id: string;
  title: string;
  description: string;
  category: string;
  type: string;
  level: string;
  instructor: string;
  hours: number;
  sessions: number;
  cashTuition: number;
  installmentTuition: number;
  capacity: number;
  schedule: string;
  icon: string;
  imageUrl: string;
  theme: string;
  tag: string | null;
  published: boolean;
  finished: boolean;
  createdAt: string;
  updatedAt: string;
}

/** وضعیت بیننده‌ی صفحه‌ی دوره */
export interface PanelCourseViewer {
  loggedIn: boolean;
  role: "student" | "teacher" | null;
  /** استادِ مالک همین دوره؟ */
  isOwner: boolean;
}

/** قسطِ ثبت‌نام‌شده در نمای مالی استاد — بدون note/createdAt */
export interface PanelCourseEnrolleeInstallment {
  id: string;
  index: number;
  amount: number;
  dueDate: string;
  status: PanelInstallmentStatus;
  paidAt: string | null;
}

/** ثبت‌نام‌شده‌ی دوره در نمای مالی استاد */
export interface PanelCourseEnrollee {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  status: string;
  groupTitle: string | null;
  paymentMethod: PanelPaymentMethod | null;
  paymentAmount: number | null;
  paymentStatus: PanelPaymentStatus;
  paymentRefId: string | null;
  paidAt: string | null;
  discountCode: string | null;
  discountAmount: number | null;
  grade: number | null;
  createdAt: string;
  installments: PanelCourseEnrolleeInstallment[];
}

/** خلاصه‌ی مالی دوره برای استاد مالک */
export interface PanelCourseTeacherSummary {
  enrolleesCount: number;
  studentsCount: number;
  cashPaidCount: number;
  cashPaidAmount: number;
  cashPendingCount: number;
  cashPendingAmount: number;
  installmentPaidCount: number;
  installmentPaidAmount: number;
  installmentPendingCount: number;
  installmentPendingAmount: number;
}

/** بخش استادِ مالک — GET /api/panel/course/[id] → teacher */
export interface PanelCourseTeacherView {
  summary: PanelCourseTeacherSummary;
  /** طرح اقساط دوره — تعداد و فاصله‌ی روزانه از روز ثبت‌نام */
  installmentPlan: { count: number; intervalDays: number };
  enrollees: PanelCourseEnrollee[];
}

/** پاسخ کامل GET /api/panel/course/[id] */
export interface PanelCoursePageData {
  course: PanelCourseInfo;
  viewer: PanelCourseViewer;
  /** ثبت‌نام خود بیننده در همین دوره (در صورت وجود) */
  enrollment: PanelEnrollment | null;
  /** نمای مالی استاد مالک (در صورت مالکیت) */
  teacher: PanelCourseTeacherView | null;
  /** داده‌ی کارت‌های چهارگانه‌ی صفحه — نمونه سوالات و تمرین‌های همین دوره */
  tabs: PanelCourseTabs;
}

/* ————————————————— تب‌های صفحه‌ی دوره (نمونه سوالات / تمرین‌ها) ————————————————— */

/** نمونه سوال یک دسته — GET /api/panel/course/[id] → tabs.samples.categories[].items[] */
export interface PanelCourseSampleItem {
  id: string;
  title: string;
  description: string;
  fileUrl: string;
  ext: string;
  size: number;
}

/** دسته‌ی نمونه سوالات اختصاص‌یافته به دوره */
export interface PanelCourseSampleCategory {
  id: string;
  title: string;
  description: string;
  icon: string;
  items: PanelCourseSampleItem[];
}

/** پیوست تمرین — همان ExerciseFileMeta از lib/exercises */
export interface PanelCourseExerciseFile {
  url: string;
  name: string;
  ext: string;
  size: number;
  kind: string;
}

/** تمرین منتشرشده‌ی دسته‌ی دوره — done: وضعیت «انجام شد» بیننده */
export interface PanelCourseExerciseItem {
  id: string;
  title: string;
  done: boolean;
  files: PanelCourseExerciseFile[];
}

/** دسته‌ی تمرین‌های اختصاص‌یافته به دوره */
export interface PanelCourseExerciseCategory {
  id: string;
  title: string;
  description: string;
  /** تصویر بندانگشتی دسته — در کارت پنل سمت راست نمایش داده می‌شود؛ خالی = بدون تصویر */
  imageUrl: string;
  items: PanelCourseExerciseItem[];
}

/** داده‌ی تب‌های نمونه سوالات و تمرین‌های دوره */
export interface PanelCourseTabs {
  /** نمونه سوالات — عمومی برای همه‌ی بینندگان */
  samples: { categories: PanelCourseSampleCategory[] };
  /** تمرین‌ها — فقط بیننده‌ی دارای دسترسی (ورود + عضویت دوره/مالکیت استاد) */
  exercises: {
    allowed: boolean;
    categories: PanelCourseExerciseCategory[];
  };
}
