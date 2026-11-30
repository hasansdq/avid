import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { isGroupFull, isSystemsFull, LEARNER_COUNT_WHERE } from "@/lib/course-availability";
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

      if (courseRecord.systemCapacity > 0 && !bringsLaptop) {
        const systemUsers = await tx.enrollment.count({
          where: { course, ...LEARNER_COUNT_WHERE, bringsLaptop: false },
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

      const previousCode = existing?.discountCode ?? null;
      const code = discountCodeRaw.toUpperCase() || previousCode;
      const sameCode = code === previousCode;
      const sameMethod = paymentMethod === existing?.paymentMethod;
      const settingsChanged = !sameCode || !sameMethod ||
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

      const choices = {
        bringsLaptop,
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
