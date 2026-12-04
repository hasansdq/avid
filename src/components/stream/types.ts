/**
 * انواع مشترک کلاس آنلاین (استریم) — سمت کلاینت.
 * منبع رویدادها: سرویس سیگنالینگ mini-services/stream-service.
 */

export type StreamRole = "host" | "student";

/** حالات کیفیت بیننده — بهینه برای اینترنت ضعیف */
export type QualityMode = "full" | "low" | "audio";

/** عضو حاضر در اتاق (هر سوکت) */
export interface RoomUser {
  /** سوکت عضو — در رویدادهای بعد از ورود ارائه نمی‌شود */
  socketId?: string;
  userId: string | null;
  name: string;
  /** میزبانِ مدیرِ سایت — نشان «admin» کنار نام استاد */
  admin?: boolean;
  role: StreamRole;
  /** دانشجو اجازه‌ی «فقط صدا» دارد (تایید استاد) — مبنای دکمه‌ی قطع صدای استاد */
  granted?: boolean;
}

/** فایل پیوست پیام چت (فقط میزبان) — آپلودشده در اپ اصلی و ثبت‌شده در گالری مدیر */
export interface ChatFile {
  /** نام اصلی فایل (نمایش به کاربر) */
  name: string;
  /** مسیر عمومی فایل (/uploads/stream-chat/…) */
  url: string;
  /** حجم به بایت */
  size: number;
  /** MIME اعلام‌شده */
  mime: string;
}

/** پیام چت */
export interface ChatMsg {
  userId: string | null;
  name: string;
  /** ارسال‌کننده‌ی مدیرِ سایت است — کلاینت کنار نام نشان admin می‌گذارد */
  admin?: boolean;
  role: string;
  text: string;
  /** فایل پیوست (فقط پیام میزبان) */
  file?: ChatFile;
  ts: number;
}

/** نوع درخواست رسانه‌ی دانشجو — از این پس فقط «audio» (اجازه‌ی صحبت با
 *  آیکون دست)؛ «av» صرفاً برای سازگاری قدیمی نوع باقی مانده و دیگر استفاده نمی‌شود */
export type MediaRequestKind = "av" | "audio";

/** درخواست دانشجو برای اجازه‌ی صحبت (نمایش فقط برای استاد) — همیشه فقط صدا */
export interface MediaRequest {
  userId: string;
  name: string;
  /** همیشه "audio" — سرور هر kind دیگری را «فقط صدا» تفسیر می‌کند */
  kind: MediaRequestKind;
  ts: number;
}

/** رسانه‌ی دریافتی از یک ناشر دور — آماده‌ی اتصال به المان‌های ویدئو */
export interface RemotePublisher {
  role?: StreamRole;
  /** سوکت ناشر — کلید یکتا */
  socketId: string;
  userId: string | null;
  name: string;
  /** استریم صفحه‌ی اصلی (اشتراک صفحه یا دوربین ناشر) */
  main: MediaStream | null;
  /** استریم دوربین ناشر — فقط وقتی هم‌زمان صفحه هم اشتراک شده (PiP) */
  pip: MediaStream | null;
  /** در حال اتصال است؟ */
  state: "connecting" | "live" | "error";
  error?: string;
}

/** پاسخ GET /api/streams/[id] — نقش بیننده‌ی فعلی */
export interface StreamSession {
  role: "host" | "student" | "guest";
  canJoin: boolean;
  reason?: "login" | "kicked" | "ended" | "not-invited";
  stream: {
    id: string;
    title: string;
    description?: string;
    status: "scheduled" | "live" | "ended";
    startedAt?: string | null;
    endedAt?: string | null;
  };
  me?: { name: string };
}

/** آیتم دعوت فعال پنل کاربر — GET /api/panel/streams */
export interface PanelStreamInvite {
  id: string;
  title: string;
  description: string;
  status: string;
  startedAt: string | null;
  reasons: string[];
}

/** استریم + دعوت‌ها + تعداد شرکت‌کننده (پاسخ GET /api/admin/streams) */
export interface AdminStreamRow {
  id: string;
  title: string;
  description: string;
  status: string;
  /** لینک دعوت یکتا (جلسات استاد و جلسه‌های «لینک-تنها») — null یعنی دعوت دوره/کلاسی */
  inviteSlug: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  invitations: Array<{
    id: string;
    courseId: string | null;
    courseTitle: string | null;
    classId: string | null;
    classTitle: string | null;
  }>;
  _count: { participants: number };
}
