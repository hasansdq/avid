import type { Enrollment, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Course } from "@prisma/client";
import { PARTICIPANT_DUPLICATE_PAYMENT_MESSAGE } from "@/lib/enrollment-duplicates";
import {
  aggregateGroupsAvailability,
  computeAvailability,
  computeGroupAvailability,
  type AvailabilityMap,
  type GroupAvailability,
} from "@/lib/availability";

/**
 * ظرفیت دوره‌ها و گروه‌هایشان — منطق مشترک سرور
 *
 * «فراگیر» = ثبت‌نامِ عضو «لیست فراگیران» (learnerList=true) و غیر
 * بایگانی. فراگیر کسی است که پرداختش انجام شده (نقدی/اقساطی) یا مدیر
 * او را به لیست فراگیران دوره افزوده است؛ فقط فراگیران از ظرفیت دوره
 * می‌کاهند — پیش‌ثبت‌نامِ پرداخت‌نشده جایی اشغال نمی‌کند.
 *
 * ظرفیت صفر یعنی بدون محدودیت (برای دوره‌های قدیمی/بدون ظرفیت).
 *
 * دوره‌های حضوری/ترکیبیِ دارای گروه: ظرفیت واقعی در سطح گروه اعمال می‌شود؛
 * «ظرفیت دوره» = مجموع ظرفیت گروه‌ها و «تکمیل» یعنی پر بودن همه‌ی گروه‌ها.
 */

/**
 * شرط مشترک «فراگیر» برای شمارش ظرفیت — عضو لیست فراگیران و غیر بایگانی.
 * همه‌ی شمارنده‌های این فایل از همین شرط استفاده می‌کنند تا «جای خالی»
 * فقط با فراگیران واقعی پر شود، نه با پیش‌ثبت‌نام‌های پرداخت‌نشده.
 */
export const LEARNER_COUNT_WHERE = {
  learnerList: true,
  status: { not: "archived" },
} as const;

/** تعداد فراگیران دوره به تفکیک عنوان دوره */
export async function getEnrolledCounts(): Promise<Map<string, number>> {
  const rows = await db.enrollment.groupBy({
    by: ["course"],
    where: { ...LEARNER_COUNT_WHERE },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.course, r._count._all]));
}

/** تعداد فراگیران به تفکیک گروه */
export async function getGroupEnrolledCounts(): Promise<Map<string, number>> {
  const rows = await db.enrollment.groupBy({
    by: ["groupId"],
    where: { ...LEARNER_COUNT_WHERE, groupId: { not: null } },
    _count: { _all: true },
  });
  return new Map(
    rows.filter((r) => r.groupId).map((r) => [r.groupId as string, r._count._all])
  );
}

/**
 * تعداد «انتخاب‌های گزینه‌ی (خیر – لپتاپ ندارم)» به تفکیک عنوان دوره —
 * همه‌ی ثبت‌نام‌های بایگانی‌نشده (پیش‌ثبت‌نامِ پرداخت‌نشده و فراگیر) که
 * گزینه‌ی «خیر» را انتخاب کرده‌اند و هر کدام یک جایگاه از سیستم‌های
 * موجود آموزشگاه را اشغال می‌کنند (هم‌تراز با فیلد «تعداد سیستم‌های
 * موجود» دوره در پنل مدیریت).
 *
 * excludeUserId → رکوردهای خودِ کاربرِ درخواست‌کننده کنار گذاشته می‌شود
 * (کاربری که از قبل جایگاه سیستم گرفته، با ثبت‌نام مجدد خودش را مسدود
 * نکند — هماهنگ با اعمال نهایی /api/enroll که رکورد خودِ کاربر را
 * نمی‌شمارد؛ userId قدیمیِ null همیشه شمرده می‌شود).
 */
export async function getSystemUsersCounts(
  excludeUserId?: string
): Promise<Map<string, number>> {
  const rows = await db.enrollment.groupBy({
    by: ["course"],
    where: {
      status: { not: "archived" },
      bringsLaptop: false,
      ...(excludeUserId
        ? { OR: [{ userId: null }, { userId: { not: excludeUserId } }] }
        : {}),
    },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.course, r._count._all]));
}

/** تعداد فراگیران یک دوره‌ی مشخص (اعضای لیست فراگیران) */
export async function countActiveEnrollments(
  courseTitle: string
): Promise<number> {
  return db.enrollment.count({
    where: {
      course: courseTitle,
      ...LEARNER_COUNT_WHERE,
    },
  });
}

/** تعداد فراگیران یک گروه مشخص (اعضای لیست فراگیران) */
export async function countActiveGroupEnrollments(
  groupId: string
): Promise<number> {
  return db.enrollment.count({
    where: {
      groupId,
      ...LEARNER_COUNT_WHERE,
    },
  });
}

/** آیا دوره‌ی داده‌شده پر شده است؟ (دوره‌ی بدون گروه) */
export function isCourseFull(
  course: Pick<Course, "capacity">,
  enrolledCount: number
): boolean {
  return course.capacity > 0 && enrolledCount >= course.capacity;
}

/** آیا گروه داده‌شده پر شده است؟ */
export function isGroupFull(
  group: { capacity: number },
  enrolledCount: number
): boolean {
  return group.capacity > 0 && enrolledCount >= group.capacity;
}

/** آیا ظرفیت سیستم‌های این دوره پر شده است؟ (ثبت‌نام جدید فقط با لپ‌تاپ) */
export function isSystemsFull(
  course: Pick<Course, "systemCapacity">,
  systemUsersCount: number
): boolean {
  return (
    course.systemCapacity > 0 && systemUsersCount >= course.systemCapacity
  );
}

/**
 * شرط «گروه فعال» — گروه‌های بایگانی‌شده در فرم ثبت‌نام/ظرفیت عمومی
 * نمایش داده نمی‌شوند و ثبت‌نام جدید در آن‌ها ممکن نیست؛ ثبت‌نام‌های
 * قبلی‌شان (فراگیران) همچنان در شمارش ظرفیت دوره و لیست فراگیران می‌مانند.
 */
export const ACTIVE_GROUP_WHERE = { archived: false } as const;

/**
 * گروه‌های فعال (غیر بایگانی) یک دوره به‌همراه وضعیت ظرفیت هر گروه
 * (مرتب بر اساس sortOrder و بعد تاریخ ایجاد)
 */
export async function getGroupsWithAvailability(
  courseId: string,
  groupCounts: Map<string, number>
): Promise<GroupAvailability[]> {
  const groups = await db.courseGroup.findMany({
    where: { courseId, ...ACTIVE_GROUP_WHERE },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return groups.map((g) =>
    computeGroupAvailability(g, groupCounts.get(g.id) ?? 0)
  );
}

/**
 * نقشه‌ی ظرفیت دوره‌های منتشرشده — برای فرانت سایت.
 *
 * excludeUserId (اختیاری) → جاگاه سیستمِ خودِ کاربرِ درخواست‌کننده از
 * شمارش «تکمیل ظرفیت سیستم‌های موجود» کنار گذاشته می‌شود تا ثبت‌نام
 * مجدد خودش مسدود نشود (اعمال نهایی همیشه با /api/enroll است).
 *
 * گروه‌های بایگانی‌شده از فهرست گروه‌ها حذف می‌شوند؛ اگر همه‌ی گروه‌های
 * یک دوره‌ی گروه‌دار بایگانی شده باشند، دوره «تکمیل» گزارش می‌شود تا
 * ثبت‌نام جدید (که بدون گروه امکان‌پذیر نیست) مسدود شود.
 */
export async function getPublicAvailability(
  excludeUserId?: string
): Promise<AvailabilityMap> {
  const [courses, counts, groupCounts, systemCounts] = await Promise.all([
    db.course.findMany({
      where: { published: true },
      include: {
        groups: {
          where: ACTIVE_GROUP_WHERE,
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
        // مجموع گروه‌ها (شامل بایگانی‌شده) — برای تشخیص «همه‌ی گروه‌ها بایگانی شده‌اند»
        _count: { select: { groups: true } },
      },
    }),
    getEnrolledCounts(),
    getGroupEnrolledCounts(),
    getSystemUsersCounts(excludeUserId),
  ]);

  const map: AvailabilityMap = {};
  for (const c of courses) {
    // — ظرفیت سیستم‌های آموزشگاه (سراسر دوره؛ سیستم‌ها در سطح دوره اشغال می‌شوند) —
    const systemsInfo = {
      systemCapacity: c.systemCapacity,
      systemsFull: isSystemsFull(c, systemCounts.get(c.title) ?? 0),
    };

    // — دوره‌ی گروه‌دار (حضوری/ترکیبی): ظرفیت در سطح گروه اعمال می‌شود —
    if (c.type !== "online" && c.groups.length > 0) {
      const groups = c.groups.map((g) =>
        computeGroupAvailability(g, groupCounts.get(g.id) ?? 0)
      );
      map[c.title] = {
        ...aggregateGroupsAvailability(groups),
        ...systemsInfo,
        groups,
      };
      continue;
    }

    // — دوره‌ی گروه‌دارِ بدون گروه فعال (همه بایگانی‌شده) — ثبت‌نام ناممکن —
    if (c.type !== "online" && c._count.groups > 0) {
      map[c.title] = {
        capacity: 0,
        enrolled: counts.get(c.title) ?? 0,
        remaining: 0,
        full: true,
        ...systemsInfo,
        groups: [],
      };
      continue;
    }

    // — بقیه‌ی دوره‌ها (آنلاین یا حضوری/ترکیبی بدون گروه) —
    map[c.title] = {
      ...computeAvailability(c.capacity, counts.get(c.title) ?? 0),
      ...systemsInfo,
    };
  }
  return map;
}

/** پیام یکسان «تکمیل ظرفیت سیستم‌های موجود» — در فرم ثبت‌نام (کادر قرمز
 * زیر سوال لپ‌تاپ) و خطاهای سرور (ثبت‌نام/پرداخت) عیناً همین متن است. */
export const SYSTEMS_FULL_ERROR =
  "ظرفیت سیستم های موجود در آموزشگاه تکمیل شده. درصورتی که لپ‌تاپ داشته باشید، می توانید ثبتنام کنید.";

/** بررسی ظرفیت پیش از پرداخت یک پیش‌ثبت‌نام؛ فراگیر قبلاً صندلی دارد. */
export async function checkPaymentCapacity(
  enrollment: Pick<
    Enrollment,
    | "id"
    | "course"
    | "groupId"
    | "learnerList"
    | "bringsLaptop"
    | "registrantType"
    | "attendeeNationalId"
  >,
  course: Pick<Course, "id" | "title" | "capacity" | "systemCapacity" | "type">,
  client: Prisma.TransactionClient = db
) {
  if (enrollment.learnerList) return null;

  // گروه انتخابی باید «فعال» باشد — گروه بایگانی‌شده ثبت‌نام/پرداخت جدید نمی‌پذیرد
  const group = enrollment.groupId
    ? await client.courseGroup.findFirst({
        where: { id: enrollment.groupId, courseId: course.id, ...ACTIVE_GROUP_WHERE },
        select: { id: true, capacity: true },
      })
    : null;
  if (course.type !== "online" && !group) {
    const anyActive = await client.courseGroup.findFirst({
      where: { courseId: course.id, ...ACTIVE_GROUP_WHERE },
      select: { id: true },
    });
    if (anyActive) {
      // دوره گروه‌دارِ دارای گروه فعال — انتخاب گروه (فعال) الزامی است
      return { error: "گروه این ثبت‌نام معتبر نیست. گروه زمانی را دوباره انتخاب کنید." };
    }
    const anyGroup = await client.courseGroup.findFirst({
      where: { courseId: course.id },
      select: { id: true },
    });
    if (anyGroup) {
      // همه‌ی گروه‌های دوره بایگانی شده‌اند (یا گروهِ همین ثبت‌نام بایگانی شده) — پرداخت مسدود
      return {
        error: "گروه‌های زمان‌بندی این دوره بایگانی شده‌اند؛ ثبت‌نام و پرداخت جدید ممکن نیست.",
        groupArchived: true,
      };
    }
  }

  const limit = group?.capacity ?? course.capacity;
  if (limit > 0) {
    const occupied = await client.enrollment.count({
      where: { ...LEARNER_COUNT_WHERE, ...(group ? { groupId: group.id } : { course: course.title }) },
    });
    if (occupied >= limit) {
      return { error: "ظرفیت دوره یا گروه تکمیل شده است.", full: true };
    }
  }

  // — ظرفیت سیستم‌های موجود — شمارش «همه‌ی» انتخاب‌های بایگانی‌نشده‌ی
  // «خیر – لپتاپ ندارم» (پیش‌ثبت‌نام و فراگیر)؛ رکورد خودِ همین ثبت‌نام
  // کنار گذاشته می‌شود تا پرداخت‌کننده‌ای که از قبل جایگاه سیستم گرفته
  // خودش را مسدود نکند.
  if (!enrollment.bringsLaptop && course.systemCapacity > 0) {
    const occupied = await client.enrollment.count({
      where: {
        status: { not: "archived" },
        course: course.title,
        bringsLaptop: false,
        id: { not: enrollment.id },
      },
    });
    if (isSystemsFull(course, occupied)) {
      return { error: SYSTEMS_FULL_ERROR, systemsFull: true };
    }
  }

  // — «هر شخص در هر دوره فقط یک بار» — اگر همین کد ملیِ شرکت‌کننده روی
  // رکورد «شخص دیگر»ی دیگری از همین دوره ثبت شده و فراگیر شده است،
  // پرداخت این رکورد مسدود می‌شود (محافظ در برابر داده‌های قدیمی و
  // رقابت هم‌زمان؛ جلوگیری‌ی اصلی همان موقع در POST /api/enroll است).
  if (
    enrollment.registrantType === "other" &&
    enrollment.attendeeNationalId
  ) {
    const duplicateLearner = await client.enrollment.findFirst({
      where: {
        course: course.title,
        status: { not: "archived" },
        learnerList: true,
        attendeeNationalId: enrollment.attendeeNationalId,
        id: { not: enrollment.id },
      },
      select: { id: true },
    });
    if (duplicateLearner) {
      return {
        error: PARTICIPANT_DUPLICATE_PAYMENT_MESSAGE,
        participantDuplicate: true,
      };
    }
  }
  return null;
}
