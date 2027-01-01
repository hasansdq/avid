import { NextRequest, NextResponse } from "next/server";
import type { Prisma, User } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str } from "@/lib/api-helpers";
import { trackSignup } from "@/lib/stats";
import {
  isValidNationalId,
  normalizeNationalId,
} from "@/lib/national-id";

/**
 * GET /api/admin/users — فهرست کاربران سایت با آمار ثبت‌نام و اقساط.
 *
 * پارامترها:
 *  • q        — جست‌وجو در نام/نام خانوادگی/شماره (contains)
 *  • status   — all | active | blocked
 *  • role     — all (پیش‌فرض) | student | teacher
 *  • from/to  — بازه‌ی تاریخ عضویت (YYYY-MM-DD میلادی؛ ابتدا/انتهای روز)
 *  • ageMin/ageMax — بازه‌ی سنی به سال (از روی birthDate محاسبه می‌شود)
 *  • payments — all (پیش‌فرض) | has → فقط کاربرانی که پرداخت یا قسطی دارند
 *              (برای ماژول «پرداختی‌ها»)
 *  • sort     — createdAt (پیش‌فرض) | name (نام سپس نام خانوادگی) | enrollments (شمار ثبت‌نام)
 *  • dir      — desc (پیش‌فرض) | asc
 *  • page     — شماره‌ی صفحه (۱ مبنا؛ ۲۰ کاربر در هر صفحه)
 *
 * پاسخ: { users: (User + نقش + شمار کلاس + آمار اقساط)[], total, page, pageCount }
 *
 * POST /api/admin/users — افزودن کاربر جدید توسط مدیر.
 * فیلدهای الزامی: نام، نام خانوادگی و شماره موبایل (یکتا).
 * یادداشت مدیر اختیاری است؛ وضعیت حساب پیش‌فرض «فعال» است.
 */

const PER_PAGE = 20;

/** قالب تاریخ میلادیِ واردشده از فیلترها (YYYY-MM-DD) */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** کلیدهای مجاز مرتب‌سازی ستون‌ها */
type SortKey = "name" | "enrollments" | "createdAt";

/** رشته‌ی YYYY-MM-DD میلادی از یک Date محلی — برای مقایسه‌ی تاریخ تولد */
function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** تاریخِ «n سال قبل از امروز» — مرز سنیِ تولد (سن = سال‌های کامل از تولد) */
function yearsAgoFromToday(years: number): string {
  const now = new Date();
  return toYmd(new Date(now.getFullYear() - years, now.getMonth(), now.getDate()));
}

/** پارامتر سنی به عدد صحیح ۰..۱۵۰ — نامعتبر یا خالی = نادیده گرفته می‌شود */
function parseAge(raw: string | null): number | null {
  if (!raw) return null;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0 || n > 150) return null;
  return n;
}

interface UserStats {
  enrollmentsCount: number;
  installmentPaid: number;
  installmentPending: number;
  installmentTotalAmount: number;
  installmentPaidAmount: number;
}

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const sp = req.nextUrl.searchParams;
    const q = str(sp.get("q") ?? "").slice(0, 80);
    const status = str(sp.get("status") ?? "all");
    const role = str(sp.get("role") ?? "all");
    const payments = str(sp.get("payments") ?? "all");
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);

    // — مرتب‌سازی سمت سرور (جدول صفحه‌بندی‌شده است؛ کلید نامعتبر → پیش‌فرض) —
    const sortRaw = str(sp.get("sort") ?? "createdAt");
    const sort: SortKey =
      sortRaw === "name" || sortRaw === "enrollments" ? sortRaw : "createdAt";
    const dir: Prisma.SortOrder = str(sp.get("dir") ?? "desc") === "asc" ? "asc" : "desc";
    // id به‌عنوان مرز دوم تا ترتیب صفحات پایدار بماند
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "name"
        ? [{ firstName: dir }, { lastName: dir }, { id: dir }]
        : sort === "enrollments"
          ? [{ enrollments: { _count: dir } }, { id: dir }]
          : [{ createdAt: dir }, { id: dir }];

    const where: Prisma.UserWhereInput = {};
    if (q) {
      // جست‌وجو در نام/نام خانوادگی/شماره/کد ملی
      where.OR = [
        { firstName: { contains: q } },
        { lastName: { contains: q } },
        { phone: { contains: q } },
        { nationalId: { contains: q } },
      ];
    }
    if (status === "active" || status === "blocked") {
      where.status = status;
    }
    // — نقش حساب —
    if (role === "student" || role === "teacher") {
      where.role = role;
    }
    // — بازه‌ی تاریخ عضویت (ابتدا و انتهای روزِ انتخابی) —
    const from = str(sp.get("from") ?? "");
    const to = str(sp.get("to") ?? "");
    const hasFrom = ISO_DATE.test(from);
    const hasTo = ISO_DATE.test(to);
    if (hasFrom || hasTo) {
      where.createdAt = {
        ...(hasFrom ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(hasTo ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      };
    }
    // — بازه‌ی سنی از روی تاریخ تولد (YYYY-MM-DD؛ مقایسه‌ی رشته‌ای) —
    // حداقل سن → تولد حداکثر «ageMin» سال پیش؛ حداکثر سن → تولد حداقل «ageMax» سال پیش.
    // کاربرانِ بدون تاریخ تولد با شرط زیر کنار می‌روند.
    const ageMin = parseAge(sp.get("ageMin"));
    const ageMax = parseAge(sp.get("ageMax"));
    if (ageMin !== null || ageMax !== null) {
      where.birthDate = {
        ...(ageMin !== null ? { lte: yearsAgoFromToday(ageMin) } : {}),
        ...(ageMax !== null ? { gte: yearsAgoFromToday(ageMax) } : {}),
      };
    }
    // فقط کاربران دارای پرداخت (نقدی) یا اقساط — ماژول «پرداختی‌ها»
    if (payments === "has") {
      where.enrollments = {
        some: {
          OR: [{ paymentAmount: { not: null } }, { installments: { some: {} } }],
        },
      };
    }

    const total = await db.user.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / PER_PAGE));

    const users: User[] = await db.user.findMany({
      where,
      orderBy,
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
    });

    // — آمار ثبت‌نام و اقساط همه‌ی کاربرانِ همین صفحه در یک پرس‌وجو —
    const ids = users.map((u) => u.id);
    const enrollments = ids.length
      ? await db.enrollment.findMany({
          where: { userId: { in: ids } },
          select: {
            userId: true,
            installments: { select: { amount: true, status: true } },
          },
        })
      : [];

    // — شمار کلاس‌هایی که کاربرانِ همین صفحه عضو آنها هستند (یک پرس‌وجوی گروهی) —
    const classGroups = ids.length
      ? await db.classMembership.groupBy({
          by: ["userId"],
          where: { userId: { in: ids } },
          _count: { _all: true },
        })
      : [];
    const classesByUser = new Map<string, number>();
    for (const g of classGroups) {
      classesByUser.set(g.userId, g._count._all);
    }

    const statsByUser = new Map<string, UserStats>();
    for (const e of enrollments) {
      // ثبت‌نام‌های بدون حساب کاربری (SetNull) در آمار لحاظ نمی‌شوند
      if (!e.userId) continue;
      const stats: UserStats =
        statsByUser.get(e.userId) ??
        {
          enrollmentsCount: 0,
          installmentPaid: 0,
          installmentPending: 0,
          installmentTotalAmount: 0,
          installmentPaidAmount: 0,
        };
      stats.enrollmentsCount += 1;
      for (const inst of e.installments) {
        stats.installmentTotalAmount += inst.amount;
        if (inst.status === "paid") {
          stats.installmentPaid += 1;
          stats.installmentPaidAmount += inst.amount;
        } else {
          // اقساط پرداخت‌نشده: pending یا overdue
          stats.installmentPending += 1;
        }
      }
      statsByUser.set(e.userId, stats);
    }

    const usersWithStats = users.map((u) => {
      const stats = statsByUser.get(u.id);
      return {
        ...u,
        classesCount: classesByUser.get(u.id) ?? 0,
        enrollmentsCount: stats?.enrollmentsCount ?? 0,
        installmentPaid: stats?.installmentPaid ?? 0,
        installmentPending: stats?.installmentPending ?? 0,
        installmentTotalAmount: stats?.installmentTotalAmount ?? 0,
        installmentPaidAmount: stats?.installmentPaidAmount ?? 0,
      };
    });

    return NextResponse.json({
      users: usersWithStats,
      total,
      page,
      pageCount,
    });
  } catch (error) {
    console.error("admin users GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت فهرست کاربران." },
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

    // — فیلدهای الزامی: نام، نام خانوادگی و شماره موبایل —
    const firstName = str(body.firstName);
    const lastName = str(body.lastName);
    const phone = str(body.phone).replace(/[\s-]/g, "");

    if (firstName.length < 2 || firstName.length > 40) {
      return bad("نام باید ۲ تا ۴۰ نویسه باشد.");
    }
    if (lastName.length < 2 || lastName.length > 40) {
      return bad("نام خانوادگی باید ۲ تا ۴۰ نویسه باشد.");
    }
    if (!/^09\d{9}$/.test(phone)) {
      return bad("شماره موبایل معتبر نیست (مثال: 09123456789).");
    }

    // — یکتایی شماره موبایل —
    const clash = await db.user.findUnique({ where: { phone } });
    if (clash) {
      return bad("این شماره موبایل به کاربر دیگری تعلق دارد.", 409);
    }

    // — کد ملی (اختیاری) — ۱۰ رقم معتبر و یکتا —
    let nationalId: string | undefined;
    if (typeof body.nationalId === "string" && body.nationalId.trim() !== "") {
      const clean = normalizeNationalId(body.nationalId);
      if (!isValidNationalId(clean)) {
        return bad("کد ملی ۱۰ رقمی معتبر وارد کنید یا این فیلد را خالی بگذارید.");
      }
      const owner = await db.user.findUnique({ where: { nationalId: clean } });
      if (owner) {
        return bad("این کد ملی به کاربر دیگری تعلق دارد.", 409);
      }
      nationalId = clean;
    }

    // — یادداشت مدیر (اختیاری) —
    const rawNote = body.note;
    const note =
      rawNote === null || rawNote === undefined ? "" : str(String(rawNote));
    if (note.length > 500) {
      return bad("یادداشت نمی‌تواند بیش از ۵۰۰ نویسه باشد.");
    }

    const user = await db.user.create({
      data: {
        firstName,
        lastName,
        phone,
        ...(nationalId ? { nationalId } : {}),
        ...(note ? { note } : {}),
      },
    });
    // ساخت دستی کاربر توسط مدیر → آمار ثبت‌نام
    void trackSignup();

    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    console.error("admin users POST error:", error);
    return NextResponse.json(
      { error: "خطا در افزودن کاربر." },
      { status: 500 }
    );
  }
}
