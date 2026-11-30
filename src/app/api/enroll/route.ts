import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { isGroupFull, isSystemsFull } from "@/lib/course-availability";
import { ensureInstallmentPlan } from "@/lib/installments";
import { checkDiscountCode, findDiscountCode } from "@/lib/payment";

/**
 * POST /api/enroll — مرحله‌ی دوم فرم پیش‌ثبت‌نام:
 * انتخاب دوره (+ گروه برای دوره‌های حضوری)، روش پرداخت و کد تخفیف.
 *
 * body: {
 *   course: string,
 *   groupId?: string,
 *   bringsLaptop?: boolean,
 *   paymentMethod?: "cash" | "installment",
 *   discountCode?: string, // کد تخفیف (اختیاری)
 * }
 *
 * • عبور از مرحله‌ی اول (ثبت‌نام و تایید پیامکی) الزامی است —
 *   نشست کاربر باید وجود داشته باشد؛ نام و شماره از حساب خوانده می‌شود.
 * • ظرفیت دوره/گروه در سرور اعمال می‌شود: دوره‌ی حضوریِ گروه‌دار در
 *   سطح گروه محدود است؛ بقیه‌ی دوره‌ها با ظرفیت خود دوره.
 * • ظرفیت سیستم‌های آموزشگاه برای ثبت‌نام بدون لپ‌تاپ بررسی می‌شود.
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

    if (course.length < 3 || course.length > 120) {
      return NextResponse.json(
        { error: "دوره انتخاب‌شده معتبر نیست." },
        { status: 400 }
      );
    }

    const fullName = `${user.firstName} ${user.lastName}`.trim();
    const created = await serializedEnroll(() => db.$transaction(async (tx) => {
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

      // — دوره‌ی گروه‌دار (حضوری/ترکیبی): اعتبارسنجی انتخاب گروه —
      const selectedGroup =
        courseRecord.type !== "online" && courseRecord.groups.length > 0
          ? courseRecord.groups.find((g) => g.id === groupId) ?? null
          : null;
      if (
        courseRecord.type !== "online" &&
        courseRecord.groups.length > 0 &&
        !selectedGroup
      ) {
        return NextResponse.json(
          {
            error:
              "برای این دوره‌ی گروه‌دار، گروه زمانی مورد نظر خود را انتخاب کنید.",
          },
          { status: 400 }
        );
      }

      // شمارش ظرفیت در همان تراکنش ثبت‌نام
      if (selectedGroup) {
        // — دوره‌ی گروه‌دار: ظرفیت در سطح گروه اعمال می‌شود —
        const groupEnrolled = await tx.enrollment.count({
          where: { groupId: selectedGroup.id, status: { not: "archived" } },
        });
        if (isGroupFull(selectedGroup, groupEnrolled)) {
          return { full: "group" as const };
        }
      } else {
        // — ظرفیت کل دوره (آنلاین یا حضوری/ترکیبی بدون گروه) —
        const enrolledCount = await tx.enrollment.count({
          where: { course, status: { not: "archived" } },
        });
        if (
          courseRecord.capacity > 0 &&
          enrolledCount >= courseRecord.capacity
        ) {
          return { full: "course" as const };
        }
      }

      if (courseRecord.systemCapacity > 0 && !bringsLaptop) {
        const systemUsers = await tx.enrollment.count({
          where: { course, status: { not: "archived" }, bringsLaptop: false },
        });
        if (isSystemsFull(courseRecord, systemUsers)) {
          return NextResponse.json(
            {
              error: "ظرفیت سیستم‌های آموزشگاه پر شده. فقط در صورتی که لپ‌تاپ می‌آورید می‌توانید ثبت‌نام کنید.",
              systemsFull: true,
            },
            { status: 409 }
          );
        }
      }

      // — کد تخفیف (اختیاری): اعتبارسنجی سروری بر اساس شهریه‌ی همین دوره —
      let discountAmount = 0;
      let appliedDiscountCode: string | null = null;
      let discountRecordId: string | null = null;
      if (discountCodeRaw) {
        const base =
          paymentMethod === "installment"
            ? courseRecord.installmentTuition
            : courseRecord.cashTuition;
        const record = await findDiscountCode(discountCodeRaw, tx);
        if (!record) {
          return NextResponse.json(
            { error: "کد تخفیف یافت نشد." },
            { status: 400 }
          );
        }
        const check = checkDiscountCode(record, paymentMethod, base, {
          courseId: courseRecord.id,
          codeCourseTitle: record.course?.title,
        });
        if (!check.ok) {
          return NextResponse.json(
            { error: check.reason },
            { status: 400 }
          );
        }
        discountAmount = check.discountAmount;
        appliedDiscountCode = record.code;
        discountRecordId = record.id;
      }

      // مصرف کد تخفیف — هر ثبت‌نام یک استفاده
      if (discountRecordId) {
        await tx.discountCode.update({
          where: { id: discountRecordId },
          data: { usedCount: { increment: 1 } },
        });
      }

      // ایجاد ثبت‌نام
      const enrollment = await tx.enrollment.create({
        data: {
          name: fullName,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          course,
          bringsLaptop,
          paymentMethod,
          ...(appliedDiscountCode
            ? {
                discountCode: appliedDiscountCode,
                discountAmount:
                  discountAmount > 0 ? discountAmount : null,
              }
            : {}),
          ...(selectedGroup
            ? {
                group: { connect: { id: selectedGroup.id } },
                groupTitle: selectedGroup.title,
              }
            : {}),
          user: { connect: { id: user.id } },
        },
      });

      // پرداخت اقساطی: طرح اقساط همین‌جا ساخته می‌شود —
      // (مبلغ کل = شهریه‌ی اقساطی دوره منهای تخفیف)
      if (paymentMethod === "installment") {
        await ensureInstallmentPlan(
          enrollment.id,
          courseRecord.installmentTuition > 0
            ? Math.max(
                0,
                courseRecord.installmentTuition - discountAmount
              )
            : undefined,
          { client: tx, courseId: courseRecord.id }
        );
      }

      return { enrollmentId: enrollment.id };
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
      { ok: true, id: created.enrollmentId },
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
