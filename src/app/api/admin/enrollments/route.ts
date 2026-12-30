import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad } from "@/lib/api-helpers";
import {
  countActiveEnrollments,
  countActiveGroupEnrollments,
  isCourseFull,
  isGroupFull,
} from "@/lib/course-availability";
import { ensureInstallmentPlan } from "@/lib/installments";

/**
 * GET /api/admin/enrollments — فهرست همه‌ی ثبت‌نام‌ها.
 *
 * POST /api/admin/enrollments — افزودن دستی یک کاربر به دانشجویان دوره
 * (دکمه‌ی «+» ردیف هر کاربر در ماژول مدیریت کاربران و دیالوگ «افزودن
 * فراگیر» صفحه‌ی لیست فراگیران هر دوره).
 *
 * body: {
 *   userId:  string,   // کاربر موجود
 *   courseId: string,  // دوره‌ی موجود
 *   groupId?: string,  // گروه زمان‌بندی — برای دوره‌های حضوری/ترکیبیِ گروه‌دار الزامی
 *   paymentMethod?: "cash" | "installment", // ثبت روش پرداخت (اختیاری — خالی = بدون ثبت پرداخت)
 * }
 *
 * • نام و شماره‌ی ثبت‌نام از حساب کاربر خوانده می‌شود.
 * • ظرفیت دوره/گروه در سرور اعمال می‌شود (مثل فرم سایت) — فقط فراگیران
 *   از ظرفیت می‌کاهند و این افزودن خودش فراگیر می‌سازد.
 * • ثبت‌نام تکراری (همان کاربر در همان دوره) مجاز نیست.
 * • وضعیت پیش‌فرض: «ثبت‌نام نهایی» (enrolled) + عضویت در «لیست فراگیران»
 *   (learnerList=true) — دوره بلافاصله در پنل کاربر دیده می‌شود و از
 *   ظرفیت می‌کاهد، حتی اگر پرداختی ثبت نشده باشد (افزودن توسط مدیر).
 * • روش «اقساطی» → طرح اقساط دوره همین‌جا ساخته می‌شود تا مدیر
 *   سررسیدها را مدیریت کند.
 */
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const enrollments = await db.enrollment.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(enrollments);
  } catch (error) {
    console.error("enrollments GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت ثبت‌نام‌ها." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const courseId =
      typeof body.courseId === "string" ? body.courseId.trim() : "";
    const groupId = typeof body.groupId === "string" ? body.groupId : "";
    const paymentMethod =
      body.paymentMethod === "cash" || body.paymentMethod === "installment"
        ? body.paymentMethod
        : null;

    if (!userId || !courseId) {
      return bad("کاربر و دوره باید مشخص شوند.");
    }

    // — کاربر —
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user) return bad("کاربری با این شناسه یافت نشد.", 404);

    // — دوره (همراه گروه‌های زمان‌بندی) —
    const courseRecord = await db.course.findUnique({
      where: { id: courseId },
      include: {
        groups: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
    });
    if (!courseRecord) return bad("دوره‌ی انتخاب‌شده یافت نشد.", 404);

    // — ثبت‌نام تکراری؟ (فعال = غیر بایگانی) —
    // فراگیرِ فعلی → رد. پیش‌ثبت‌نامِ پرداخت‌نشده‌ی سایت → بعد از
    // اعتبارسنجی گروه/ظرفیت، همان ردیف به «فراگیر» ارتقا می‌یابد (به‌جای
    // ساخت ردیف تکراری) — مدیر می‌تواند متقاضیِ سایت را مستقیم به لیست
    // فراگیران دوره بیفزاید، حتی بدون پرداخت.
    const duplicate = await db.enrollment.findFirst({
      where: {
        userId,
        course: courseRecord.title,
        status: { not: "archived" },
      },
      orderBy: { createdAt: "desc" },
    });
    if (duplicate?.learnerList) {
      return bad(
        "این کاربر قبلاً در این دوره ثبت‌نام شده است؛ ثبت‌نام تکراری مجاز نیست.",
        409
      );
    }
    const promoteId = duplicate ? duplicate.id : null;

    // — گروه/ظرفیت — فقط گروه‌های فعال (غیر بایگانی) گروه قابل انتخاب‌اند؛
    // ثبت‌نام (حتی توسط مدیر) در گروه بایگانی‌شده ممکن نیست
    const activeGroups = courseRecord.groups.filter((g) => !g.archived);
    let selectedGroup: { id: string; title: string } | null = null;
    if (courseRecord.type !== "online" && courseRecord.groups.length > 0) {
      if (activeGroups.length === 0) {
        return bad(
          "گروه‌های زمان‌بندی این دوره بایگانی شده‌اند؛ ابتدا از «گروه‌های بایگانی‌شده» یکی را فعال کنید.",
          409
        );
      }
      const group = activeGroups.find((g) => g.id === groupId);
      if (!group) {
        return bad(
          groupId
            ? "گروه زمانی انتخاب‌شده بایگانی شده است؛ گروه فعالی انتخاب کنید."
            : "برای این دوره‌ی گروه‌دار، گروه زمانی مورد نظر را انتخاب کنید."
        );
      }
      const groupEnrolled = await countActiveGroupEnrollments(group.id);
      if (isGroupFull(group, groupEnrolled)) {
        return bad(
          `ظرفیت «${group.title}» از دوره «${courseRecord.title}» تکمیل شده است؛ گروه دیگری انتخاب کنید.`,
          409
        );
      }
      selectedGroup = { id: group.id, title: group.title };
    } else {
      const enrolledCount = await countActiveEnrollments(courseRecord.title);
      if (isCourseFull(courseRecord, enrolledCount)) {
        return bad(
          `ظرفیت دوره «${courseRecord.title}» تکمیل شده است؛ امکان افزودن دانشجو وجود ندارد.`,
          409
        );
      }
    }

    const enrollmentData = {
      name: `${user.firstName} ${user.lastName}`.trim(),
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      course: courseRecord.title,
      status: "enrolled",
      // افزودن توسط مدیر = عضویت در «لیست فراگیران» (حتی بدون پرداخت):
      // دوره در پنل کاربر دیده می‌شود و از ظرفیت دوره می‌کاهد.
      learnerList: true,
      ...(paymentMethod ? { paymentMethod } : {}),
      ...(selectedGroup
        ? {
            group: { connect: { id: selectedGroup.id } },
            groupTitle: selectedGroup.title,
          }
        : {}),
      user: { connect: { id: user.id } },
    };

    // ارتقای پیش‌ثبت‌نامِ پرداخت‌نشده یا ایجاد ردیف جدید
    const enrollment = promoteId
      ? await db.enrollment.update({
          where: { id: promoteId },
          data: enrollmentData,
        })
      : await db.enrollment.create({ data: enrollmentData });

    // روش اقساطی → طرح اقساط دوره (تعداد/سررسید قالب دوره) ساخته می‌شود
    // تا مدیر بتواند تاریخ اقساط را همین‌جا مدیریت کند
    if (paymentMethod === "installment") {
      await ensureInstallmentPlan(enrollment.id);
    }

    return NextResponse.json(enrollment, { status: 201 });
  } catch (error) {
    console.error("enrollments POST error:", error);
    return NextResponse.json(
      { error: "خطا در افزودن دانشجو به دوره." },
      { status: 500 }
    );
  }
}
