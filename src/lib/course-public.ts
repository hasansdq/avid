import {
  COURSE_TYPES,
  isCourseType,
  type CourseType,
} from "@/lib/course-theme";

/**
 * ابزارهای نمایش عمومی دوره — مشترک بین کارت‌های دوره (صفحه‌ی اول)،
 * فرم ثبت‌نام و صفحه‌ی تکی دوره؛ بدون وابستگی به Prisma/DB تا در کلاینت
 * هم قابل استفاده باشند.
 */

/** برچسب فارسی جنسیت مخاطبان دوره — mixed | female | male */
export function courseGenderLabel(
  g: string | null | undefined
): string {
  return g === "female" ? "خانم‌ها" : g === "male" ? "آقایان" : "مختلط";
}

/** آیا دوره تک‌جنس است؟ (خانم‌ها یا آقایان — مختلط نیست) */
export function isSingleGenderCourse(
  g: string | null | undefined
): boolean {
  return g === "female" || g === "male";
}

/**
 * آیا کاربر با جنسیت داده‌شده مجاز به ثبت‌نام در این دوره است؟
 * کاربر فقط در دوره‌ی هم‌جنس خودش و دوره‌های مختلط می‌تواند ثبت‌نام کند.
 * (جنسیت نامشخص کاربر = نامشخص؛ سرور در زمان ثبت‌نام تصمیم نهایی را می‌گیرد)
 */
export function genderAllowedForCourse(
  courseGender: string | null | undefined,
  userGender: string | null | undefined
): boolean | null {
  if (!isSingleGenderCourse(courseGender)) return true;
  if (!userGender) return null; // نامشخص — هنوز تصمیم‌گیری نمی‌شود
  return userGender === courseGender;
}

/** پیش‌نیازهای دوره — از ستون JSON («["الف","ب"]») به آرایه‌ی رشته‌ها */
export function coursePrereqList(
  raw: string | null | undefined
): string[] {
  if (!raw || typeof raw !== "string" || raw.trim() === "") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && item.trim() !== ""
    );
  } catch {
    return [];
  }
}

/** برچسب فارسی نوع دوره — online | inperson | hybrid */
export function courseTypeLabel(type: string | null | undefined): string {
  return isCourseType(type ?? "")
    ? COURSE_TYPES[type as CourseType].label
    : COURSE_TYPES.online.label;
}

/** برچسب ظرفیت دوره — صفر یعنی بدون محدودیت */
export function courseCapacityLabel(
  capacity: number,
  fa: (n: number | string) => string
): string {
  return capacity > 0 ? `${fa(capacity)} نفر` : "نامحدود";
}
