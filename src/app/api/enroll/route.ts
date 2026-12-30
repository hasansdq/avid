import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { isGroupFull, isSystemsFull, LEARNER_COUNT_WHERE, SYSTEMS_FULL_ERROR } from "@/lib/course-availability";
import { ensureInstallmentPlan } from "@/lib/installments";
import { checkDiscountCode, findDiscountCode } from "@/lib/payment";
import { ageFromBirthDate, birthDateError, isAgeInRange } from "@/lib/age";
import {
  isValidNationalId,
  normalizeNationalId,
  toEnDigits,
} from "@/lib/national-id";
import {
  PARTICIPANT_DUPLICATE_OTHER_MESSAGE,
  PARTICIPANT_DUPLICATE_SELF_MESSAGE,
  participantDuplicateWhere,
} from "@/lib/enrollment-duplicates";

/**
 * POST /api/enroll — مرحله‌ی آخر فرم پیش‌ثبت‌نام:
 * انتخاب دوره (+ گروه برای دوره‌های حضوری)، تایید ثبت‌نام (خودم/شخص دیگر +
 * لپ‌تاپ)، روش پرداخت و کد تخفیف.
 *
 * body: {
 *   course: string,
 *   groupId?: string,
 *   bringsLaptop?: boolean, // پاسخ سوال لپ‌تاپ مرحله‌ی «تایید ثبت‌نام» (بله = true)
 *   registrantType?: "self" | "other", // چه کسی ثبت‌نام می‌شود؟
 *   attendeeFirstName?: string, // ┐
 *   attendeeLastName?: string,  // │ مشخصات «شخص دیگر» —
 *   attendeeGender?: string,    // │ فقط با registrantType=other الزامی
 *   attendeeBirthDate?: string, // │ تاریخ تولد (YYYY-MM-DD) — سن از همین محاسبه می‌شود
 *   attendeeRelation?: string,  // │
 *   attendeePhone?: string,     // │ شماره تماس و کد ملی فرد ثبت‌نام‌شونده —
 *   attendeeNationalId?: string,// ┘ با registrantType=other الزامی هستند
 *   paymentMethod?: "cash" | "installment",
 *   discountCode?: string, // کد تخفیف (اختیاری)
 * }
 *
 * • عبور از مرحله‌ی اول (ثبت‌نام و تایید پیامکی) الزامی است —
 *   نشست کاربر باید وجود داشته باشد؛ نام و شماره از حساب خوانده می‌شود.
 * • محدودیت جنسیت و سنی روی «نام‌نویس‌شونده» اعمال می‌شود: خودِ کاربر
 *   (self → جنسیت/تاریخ تولد حساب) یا شخص دیگر (other → مشخصات attendee).
 *   سن دقیق از تاریخ تولد محاسبه و با بازه‌ی سنی دوره (ageMin/ageMax)
 *   مقایسه می‌شود — خارج از بازه: «این دوره مناسب سن شما نیست.»
 * • ظرفیت دوره/گروه در سرور اعمال می‌شود: دوره‌ی حضوریِ گروه‌دار در
 *   سطح گروه محدود است؛ بقیه‌ی دوره‌ها با ظرفیت خود دوره.
 * • ظرفیت سیستم‌های آموزشگاه برای ثبت‌نام بدون لپ‌تاپ بررسی می‌شود.
 * • مشخصات «شخص دیگر» (مرحله‌ی تایید ثبت‌نام) در سرور اعتبارسنجی و روی
 *   رکورد ثبت‌نام ذخیره می‌شود — شماره تماس (09xxxxxxxxx) و کد ملی
 *   (۱۰ رقم با رقم کنترل) الزامی هستند.
 * • «هر شخص در هر دوره فقط یک بار»: تطابق شماره تماس و کد ملی
 *   نام‌نویس‌شونده با ثبت‌نام‌های فعال همان دوره بررسی می‌شود (خودم و
 *   شخص دیگر، بین همه‌ی حساب‌ها) — تکراری → 409.
 * • «شخص دیگر» به‌عنوان کاربر واقعی ثبت می‌شود: با همان شماره‌ی تماس و
 *   کد ملیِ واردشده حساب کاربری واقعی برایش ساخته یا یافته می‌شود (هر
 *   کد ملی فقط یک بار در سیستم؛ جفت شماره+کد ملی باید با هم بخوانند) و
 *   به‌عنوان زیرمجموعه‌ی ثبت‌نام‌کننده ثبت می‌شود؛ او با همان شماره‌ی
 *   ثبت‌شده وارد سایت می‌شود و ثبت‌نامش به حسابش پیوند می‌خورد.
 * • کد تخفیف در سرور دوباره اعتبارسنجی می‌شود؛ در صورت معتبر بودن
 *   مبلغ تخفیف روی ثبت‌نام ذخیره و شمارنده‌ی استفاده‌ی کد افزایش می‌یابد.
 */

// صف محلی از رقابت درخواست‌های ثبت‌نام بر سر قفل نوشتن SQLite می‌کاهد.
let enrollChain: Promise<unknown> = Promise.resolve();
function serializedEnroll<T>(task: () => Promise<T>): Promise<T> {
  const run = enrollChain.then(task, task);
  // زنجیره همیشه «حل‌شده» می‌ماند تا درخواست بعدی گیر نکند
  enrollChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json(
        {
          error:
            "ابتدا مرحله‌ی ثبت‌نام و تایید شماره موبایل را کامل کنید؛ سپس دوره انتخاب شود.",
          needLogin: true,
        },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    const course =
      typeof body?.course === "string" ? body.course.trim() : "";
    const groupId = typeof body?.groupId === "string" ? body.groupId : "";
    const bringsLaptop = body?.bringsLaptop === true;
    const paymentMethod =
      body?.paymentMethod === "installment" ? "installment" : "cash";
    const discountCodeRaw =
      typeof body?.discountCode === "string" ? body.discountCode.trim() : "";

    // — چه کسی در دوره ثبت‌نام می‌شود؟ (مرحله‌ی «تایید ثبت‌نام») —
    // self = خودِ صاحب حساب (پیش‌فرض / سازگار با ثبت‌نام‌های قدیمی)؛
    // other = شخص دیگر (مثلاً فرزند) — مشخصاتش الزامی است.
    const registrantType = body?.registrantType === "other" ? "other" : "self";
    const attendee = {
      firstName:
        typeof body?.attendeeFirstName === "string"
          ? body.attendeeFirstName.trim()
          : "",
      lastName:
        typeof body?.attendeeLastName === "string"
          ? body.attendeeLastName.trim()
          : "",
      gender:
        body?.attendeeGender === "male" || body?.attendeeGender === "female"
          ? body.attendeeGender
          : "",
      // تاریخ تولد (YYYY-MM-DD میلادی) — سن دقیق از همین محاسبه می‌شود
      birthDate:
        typeof body?.attendeeBirthDate === "string"
          ? body.attendeeBirthDate.trim()
          : "",
      relation:
        typeof body?.attendeeRelation === "string"
          ? body.attendeeRelation.trim()
          : "",
      // شماره تماس و کد ملی فرد ثبت‌نام‌شونده — الزامی (شخص دیگر)؛
      // ارقام فارسی/عربی به لاتین و جداکننده‌ها پاک‌سازی می‌شوند
      phone:
        toEnDigits(
          typeof body?.attendeePhone === "string" ? body.attendeePhone : ""
        ).replace(/[\s-]/g, ""),
      nationalId: normalizeNationalId(
        typeof body?.attendeeNationalId === "string" ? body.attendeeNationalId : ""
      ),
    };
    // سن دقیق فرد ثبت‌نام‌شونده — از تاریخ تولد (سالِ کامل‌شده)
    const attendeeAge = attendee.birthDate
      ? ageFromBirthDate(attendee.birthDate)
      : null;
    if (registrantType === "other") {
      if (attendee.firstName.length < 2 || attendee.lastName.length < 2) {
        return NextResponse.json(
          { error: "نام و نام خانوادگی فرد ثبت‌نام‌شونده را کامل وارد کنید." },
          { status: 400 }
        );
      }
      if (!attendee.gender) {
        return NextResponse.json(
          { error: "جنسیت فرد ثبت‌نام‌شونده (آقا / خانم) را انتخاب کنید." },
          { status: 400 }
        );
      }
      if (!attendee.birthDate) {
        return NextResponse.json(
          { error: "تاریخ تولد فرد ثبت‌نام‌شونده را از تقویم انتخاب کنید." },
          { status: 400 }
        );
      }
      const birthErr = birthDateError(attendee.birthDate);
      if (birthErr || attendeeAge == null) {
        return NextResponse.json(
          { error: birthErr ?? "تاریخ تولد فرد ثبت‌نام‌شونده معتبر نیست." },
          { status: 400 }
        );
      }
      if (attendee.relation.length < 2) {
        return NextResponse.json(
          {
            error:
              "نسبت فرد ثبت‌نام‌شونده با شما را وارد کنید (مثلاً: فرزندم).",
          },
          { status: 400 }
        );
      }
      // — شماره تماس فرد ثبت‌نام‌شونده — الزامی (برای تماس و تشخیص تکراری) —
      if (!/^09\d{9}$/.test(attendee.phone)) {
        return NextResponse.json(
          {
            error:
              "شماره تماس فرد ثبت‌نام‌شونده را وارد کنید (مثال: ۰۹۱۲۳۴۵۶۷۸۹).",
          },
          { status: 400 }
        );
      }
      // — کد ملی فرد ثبت‌نام‌شونده — الزامی (۱۰ رقم + رقم کنترل) —
      if (!isValidNationalId(attendee.nationalId)) {
        return NextResponse.json(
          {
            error:
              "کد ملی فرد ثبت‌نام‌شونده معتبر نیست. کد ملی باید ۱۰ رقم و طبق الگوی رسمی کد ملی ایران باشد.",
          },
          { status: 400 }
        );
      }
    }

    if (course.length < 3 || course.length > 120) {
      return NextResponse.json(
        { error: "دوره انتخاب‌شده معتبر نیست." },
        { status: 400 }
      );
    }

    const fullName = `${user.firstName} ${user.lastName}`.trim();
    const created = await serializedEnroll(() => db.$transaction(async (tx) => {
      const settings = await tx.siteSettings.findUnique({
        where: { id: "main" }, select: { registerLocked: true },
      });
      if (settings?.registerLocked) {
        return NextResponse.json({ error: "ثبت‌نام دوره‌ها فعلاً بسته است." }, { status: 403 });
      }
      // — دوره‌ی منتشرشده با این عنوان —
      const courseRecord = await tx.course.findFirst({
        where: { title: course, published: true, finished: false },
        include: {
          groups: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        },
      });
      if (!courseRecord) {
        return NextResponse.json(
          { error: "دوره‌ی انتخاب‌شده در سیستم یافت نشد." },
          { status: 404 }
        );
      }
      // گروه‌های فعال (غیر بایگانی) — گروه بایگانی‌شده ثبت‌نام جدید نمی‌پذیرد
      const activeGroups = courseRecord.groups.filter((g) => !g.archived);

      // — محدودیت جنسیت و سنی روی «نام‌نویس‌شونده» اعمال می‌شود —
      // self → خودِ صاحب حساب (جنسیت/تاریخ تولد حساب)؛
      // other → شخص دیگر (مشخصات attendee ثبت‌شده در مرحله‌ی تایید ثبت‌نام).
      const courseGender = courseRecord.gender || "mixed";
      const courseAgeMin = courseRecord.ageMin ?? null;
      const courseAgeMax = courseRecord.ageMax ?? null;
      const hasAgeLimit = courseAgeMin != null || courseAgeMax != null;
      const userRecord = await tx.user.findUnique({
        where: { id: user.id },
        select: { gender: true, birthDate: true, phone: true, nationalId: true },
      });
      // جنسیت و سنِ نام‌نویس‌شونده
      const registrantGender =
        registrantType === "other" ? attendee.gender : userRecord?.gender ?? null;
      const registrantAge =
        registrantType === "other"
          ? attendeeAge
          : userRecord?.birthDate
            ? ageFromBirthDate(userRecord.birthDate)
            : null;

      if (courseGender === "female" || courseGender === "male") {
        if (registrantType === "other" && !attendee.gender) {
          return NextResponse.json(
            { error: "جنسیت فرد ثبت‌نام‌شونده (آقا / خانم) را انتخاب کنید." },
            { status: 400 }
          );
        }
        if (registrantGender !== courseGender) {
          return NextResponse.json(
            {
              error:
                courseGender === "female"
                  ? "این دوره فقط برای خانم‌ها برگزار می‌شود؛ لطفاً دوره‌ی دیگری انتخاب کنید."
                  : "این دوره فقط برای آقایان برگزار می‌شود؛ لطفاً دوره‌ی دیگری انتخاب کنید.",
              genderMismatch: true,
            },
            { status: 403 }
          );
        }
      }

      // — محدودیت سنی دوره — سنِ دقیق نام‌نویس‌شونده باید داخل بازه باشد —
      if (hasAgeLimit) {
        if (registrantAge == null) {
          return NextResponse.json(
            {
              error:
                registrantType === "other"
                  ? "تاریخ تولد فرد ثبت‌نام‌شونده را برای بررسی محدودیت سنی دوره انتخاب کنید."
                  : "تاریخ تولد شما برای بررسی محدودیت سنی دوره ثبت نشده است؛ در مرحله‌ی «تکمیل ثبت‌نام» آن را وارد کنید.",
              ageMismatch: true,
              needBirthDate: true,
            },
            { status: 403 }
          );
        }
        if (!isAgeInRange(registrantAge, courseAgeMin, courseAgeMax)) {
          return NextResponse.json(
            {
              error:
                registrantType === "other"
                  ? "این دوره مناسب سن فرد ثبت‌نام‌شونده نیست."
                  : "این دوره مناسب سن شما نیست.",
              ageMismatch: true,
            },
            { status: 403 }
          );
        }
      }

      // — دوره‌ی گروه‌دار (حضوری/ترکیبی): اعتبارسنجی انتخاب گروه —
      // فقط گروه‌های فعال (غیر بایگانی) قابل انتخاب‌اند؛ اگر همه‌ی گروه‌ها
      // بایگانی شده باشند، ثبت‌نام جدید در دوره ممکن نیست.
      const courseHasGroups = courseRecord.type !== "online" && courseRecord.groups.length > 0;
      if (courseHasGroups && activeGroups.length === 0) {
        return NextResponse.json(
          {
            error:
              "گروه‌های زمان‌بندی این دوره بایگانی شده‌اند؛ ثبت‌نام جدید در آن ممکن نیست.",
            groupArchived: true,
          },
          { status: 403 }
        );
      }
      const selectedGroup =
        courseHasGroups
          ? activeGroups.find((g) => g.id === groupId) ?? null
          : null;
      if (courseHasGroups && !selectedGroup) {
        return NextResponse.json(
          {
            error:
              groupId && courseRecord.groups.some((g) => g.id === groupId)
                ? "گروه زمانی انتخاب‌شده بایگانی شده است؛ گروه دیگری انتخاب کنید."
                : "برای این دوره‌ی گروه‌دار، گروه زمانی مورد نظر خود را انتخاب کنید.",
            ...(groupId && courseRecord.groups.some((g) => g.id === groupId)
              ? { groupArchived: true }
              : {}),
          },
          { status: 400 }
        );
      }

      // شمارش ظرفیت در همان تراکنش ثبت‌نام
      if (selectedGroup) {
        // — دوره‌ی گروه‌دار: ظرفیت در سطح گروه اعمال می‌شود —
        const groupEnrolled = await tx.enrollment.count({
          where: { groupId: selectedGroup.id, ...LEARNER_COUNT_WHERE },
        });
        if (isGroupFull(selectedGroup, groupEnrolled)) {
          return { full: "group" as const };
        }
      } else {
        // — ظرفیت کل دوره (آنلاین یا حضوری/ترکیبی بدون گروه) —
        const enrolledCount = await tx.enrollment.count({
          where: { course, ...LEARNER_COUNT_WHERE },
        });
        if (
          courseRecord.capacity > 0 &&
          enrolledCount >= courseRecord.capacity
        ) {
          return { full: "course" as const };
        }
      }

      // — ظرفیت سیستم‌های موجود آموزشگاه (فیلد «تعداد سیستم‌های موجود» دوره
      // در پنل مدیریت) — شمارش «همه‌ی» انتخاب‌های بایگانی‌نشده‌ی گزینه‌ی
      // «خیر – لپتاپ ندارم» (پیش‌ثبت‌نامِ پرداخت‌نشده و فراگیر)؛ رکورد
      // قبلی خودِ کاربر کنار گذاشته می‌شود تا ثبت‌نام مجدد همان انتخاب
      // خودش را مسدود نکند (userId قدیمی ممکن است null باشد → جدا شمرده می‌شود).
      if (courseRecord.systemCapacity > 0 && !bringsLaptop) {
        const systemUsers = await tx.enrollment.count({
          where: {
            course,
            status: { not: "archived" },
            bringsLaptop: false,
            OR: [{ userId: null }, { userId: { not: user.id } }],
          },
        });
        if (isSystemsFull(courseRecord, systemUsers)) {
          return NextResponse.json(
            { error: SYSTEMS_FULL_ERROR, systemsFull: true },
            { status: 409 }
          );
        }
      }

      const existing = await tx.enrollment.findFirst({
        where: { userId: user.id, course, status: { not: "archived" } },
        orderBy: [{ learnerList: "desc" }, { paidAt: "desc" }, { createdAt: "desc" }],
      });
      if (existing?.learnerList || existing?.paymentStatus === "paid") {
        return NextResponse.json(
          { error: "ثبت‌نام این دوره قبلاً برای شما ثبت شده است." },
          { status: 409 }
        );
      }

      // — «هر شخص در هر دوره فقط یک بار» (تطابق کد ملی و شماره تماس) —
      // هویت نام‌نویس‌شونده: خودم → شماره/کد ملی حساب؛ شخص دیگر → مقادیر
      // الزامی فرم. رکوردهای خودِ این حساب کنار گذاشته می‌شوند (ویرایش
      // پیش‌ثبت‌نامِ پرداخت‌نشده همان رکورد را به‌روزرسانی می‌کند).
      const participantIdentity =
        registrantType === "other"
          ? {
              registrantType: "other" as const,
              phone: attendee.phone,
              nationalId: attendee.nationalId || null,
            }
          : {
              registrantType: "self" as const,
              phone: userRecord?.phone ?? user.phone,
              nationalId: userRecord?.nationalId ?? null,
            };
      const duplicate = await tx.enrollment.findFirst({
        where: participantDuplicateWhere(participantIdentity, {
          course,
          excludeUserId: user.id,
        }),
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            error:
              registrantType === "other"
                ? PARTICIPANT_DUPLICATE_OTHER_MESSAGE
                : PARTICIPANT_DUPLICATE_SELF_MESSAGE,
            participantDuplicate: true,
          },
          { status: 409 }
        );
      }

      // — حساب واقعی «شخص دیگر» — هر کد ملی فقط یک بار در سیستم ثبت می‌شود؛
      // جفت (شماره تماس، کد ملی) باید با یک حساب واحد بخواند. با ثبت‌نامِ
      // «شخص دیگر»، حساب واقعی او با همان شماره/کد ملی ساخته یا یافته می‌شود،
      // به‌عنوان زیرمجموعه‌ی ثبت‌نام‌کننده ثبت می‌شود و با همان شماره‌ی
      // ثبت‌شده وارد سایت می‌شود.
      let attendeeUserId: string | null = null;
      if (registrantType === "other") {
        const byPhone = await tx.user.findUnique({
          where: { phone: attendee.phone },
          select: { id: true, nationalId: true, parentId: true },
        });
        const byNid = await tx.user.findUnique({
          where: { nationalId: attendee.nationalId },
          select: { id: true, phone: true, parentId: true },
        });
        // — تناقض: شماره تماس و کد ملی هرکدام به حساب جداگانه‌ای تعلق دارند —
        if (byPhone && byNid && byPhone.id !== byNid.id) {
          return NextResponse.json(
            {
              error:
                "این شماره تماس و کد ملی به حساب‌های متفاوتی تعلق دارند؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود.",
              participantDuplicate: true,
            },
            { status: 409 }
          );
        }
        // — کد ملی از قبل با شماره‌ی تماس دیگری در سیستم ثبت شده است —
        if (byNid && !byPhone) {
          return NextResponse.json(
            {
              error:
                "این کد ملی در سیستم با شماره تماس دیگری ثبت شده است؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود.",
              participantDuplicate: true,
            },
            { status: 409 }
          );
        }
        // — شماره تماس از قبل با کد ملی دیگری در سیستم ثبت شده است —
        if (byPhone && byPhone.nationalId && byPhone.nationalId !== attendee.nationalId) {
          return NextResponse.json(
            {
              error:
                "این شماره تماس در سیستم با کد ملی دیگری ثبت شده است؛ هر کد ملی فقط یک بار در سیستم ثبت می‌شود.",
              participantDuplicate: true,
            },
            { status: 409 }
          );
        }
        // — هویت واردشده خودِ ثبت‌نام‌کننده است —
        if ((byPhone && byPhone.id === user.id) || (byNid && byNid.id === user.id)) {
          return NextResponse.json(
            {
              error:
                "این شماره تماس/کد ملی متعلق به حساب خود شماست؛ برای ثبت‌نام خودتان از گزینه‌ی «خودم» استفاده کنید.",
              participantDuplicate: true,
            },
            { status: 409 }
          );
        }
        // A payer cannot change the identity or parent of an existing account.
        attendeeUserId = byPhone?.id ?? null;
      }

      const previousCode = existing?.discountCode ?? null;
      const code = discountCodeRaw.toUpperCase() || previousCode;
      const sameCode = code === previousCode;
      const sameMethod = paymentMethod === existing?.paymentMethod;
      const participantChanged = existing && (
        existing.registrantType !== registrantType ||
        (registrantType === "other" && (
          existing.attendeeFirstName !== attendee.firstName ||
          existing.attendeeLastName !== attendee.lastName ||
          existing.attendeeGender !== attendee.gender ||
          existing.attendeeBirthDate !== attendee.birthDate ||
          existing.attendeeRelation !== attendee.relation ||
          existing.attendeePhone !== (attendee.phone || null) ||
          existing.attendeeNationalId !== (attendee.nationalId || null)
        ))
      );
      const settingsChanged = participantChanged || !sameCode || !sameMethod ||
        (selectedGroup?.id ?? null) !== existing?.groupId ||
        bringsLaptop !== existing?.bringsLaptop;

      if (existing && settingsChanged) {
        const installmentActivity = await tx.installmentPayment.findFirst({
          where: { enrollmentId: existing.id, status: { in: ["pending", "paid"] } },
          select: { id: true },
        });
        if ((existing.paymentStatus === "pending" && existing.paymentRefId) || installmentActivity) {
          return NextResponse.json(
            { error: "برای تغییر ثبت‌نام، ابتدا وضعیت تلاش پرداخت قبلی را مشخص کنید." },
            { status: 409 }
          );
        }
      }

      let discountAmount = sameCode && sameMethod ? existing?.discountAmount ?? 0 : 0;
      if (code && (!sameCode || !sameMethod)) {
        const record = await findDiscountCode(code, tx);
        if (!record) {
          return NextResponse.json({ error: "کد تخفیف یافت نشد." }, { status: 400 });
        }
        const tuition = paymentMethod === "installment"
          ? courseRecord.installmentTuition
          : courseRecord.cashTuition;
        const check = checkDiscountCode(
          sameCode ? { ...record, usedCount: Math.max(0, record.usedCount - 1) } : record,
          paymentMethod,
          tuition,
          { courseId: courseRecord.id, codeCourseTitle: record.course?.title }
        );
        if (!check.ok) {
          return NextResponse.json({ error: check.reason }, { status: 400 });
        }
        discountAmount = check.discountAmount;
        if (!sameCode) {
          await tx.discountCode.update({
            where: { id: record.id },
            data: { usedCount: { increment: 1 } },
          });
        }
      }

      // All validation must finish before creating a linked account.
      if (registrantType === "other" && !attendeeUserId) {
        const createdAccount = await tx.user.create({
          data: {
            firstName: attendee.firstName,
            lastName: attendee.lastName,
            phone: attendee.phone,
            nationalId: attendee.nationalId,
            gender: attendee.gender,
            birthDate: attendee.birthDate || null,
            role: "student",
            parentId: user.id,
          },
          select: { id: true },
        });
        attendeeUserId = createdAccount.id;
      }

      const choices = {
        bringsLaptop,
        registrantType,
        ...(registrantType === "other"
          ? {
              attendeeFirstName: attendee.firstName,
              attendeeLastName: attendee.lastName,
              attendeeGender: attendee.gender,
              attendeeBirthDate: attendee.birthDate || null,
              attendeeAge: attendeeAge ?? null,
              attendeeRelation: attendee.relation,
              attendeePhone: attendee.phone || null,
              attendeeNationalId: attendee.nationalId || null,
              // — پیوند به حساب واقعی «شخص دیگر» —
              attendeeUserId,
            }
          : {
              // «خودم» → مشخصات و پیوند حسابِ فرد دیگر پاک می‌شود
              attendeeFirstName: null,
              attendeeLastName: null,
              attendeeGender: null,
              attendeeBirthDate: null,
              attendeeAge: null,
              attendeeRelation: null,
              attendeePhone: null,
              attendeeNationalId: null,
              attendeeUserId: null,
            }),
        paymentMethod,
        discountCode: code,
        discountAmount: discountAmount || null,
        groupId: selectedGroup?.id ?? null,
        groupTitle: selectedGroup?.title ?? null,
      };
      const enrollment = existing
        ? await tx.enrollment.update({ where: { id: existing.id }, data: choices })
        : await tx.enrollment.create({
            data: {
              ...choices,
              name: fullName,
              firstName: user.firstName,
              lastName: user.lastName,
              phone: user.phone,
              course,
              userId: user.id,
            },
          });

      if (existing && (!sameCode || !sameMethod)) {
        await tx.installment.deleteMany({
          where: { enrollmentId: existing.id, status: { not: "paid" } },
        });
      }
      if (paymentMethod === "installment") {
        await ensureInstallmentPlan(
          enrollment.id,
          Math.max(0, courseRecord.installmentTuition - discountAmount),
          { client: tx, courseId: courseRecord.id }
        );
      }
      return { enrollmentId: enrollment.id, existing: !!existing };
    }));

    if (created instanceof NextResponse) return created;

    if ("full" in created) {
      return NextResponse.json(
        {
          error:
            created.full === "group"
              ? "متاسفم در همین لحظه ظرفیت این گروه زمانی از دوره پر شد!"
              : "متاسفم در همین لحظه ظرفیت این دوره پر شد!",
          full: true,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { ok: true, id: created.enrollmentId, existing: created.existing },
      { status: 201 }
    );
  } catch (error) {
    console.error("enroll error:", error);
    return NextResponse.json(
      { error: "خطای داخلی سرور. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
