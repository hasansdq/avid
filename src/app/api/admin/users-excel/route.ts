import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str } from "@/lib/api-helpers";
import { faDate, faDigits } from "@/lib/fa";

/**
 * GET /api/admin/users-excel — خروجی‌های اکسل ماژول «خروجی اکسل کاربران».
 *
 *   ?type=course&courseId=…&groupId=…   → اکسل دانشجویان یک دوره (و گروه زمانی آن)
 *                                        ستون‌ها: نام و نام خانوادگی، شماره تماس،
 *                                        بدهی باقی‌مانده از همان دوره
 *   ?type=class&classId=…              → اکسل اعضای یک کلاس (نام + شماره تماس)
 *   ?type=sms&source=all|course|class  → اکسل شماره تماس‌ها برای «ارسال از اکسل»
 *                                        ملی پیامک — برگه‌ی Sheet1 با ستون «شماره»؛
 *                                        سطر اول (عنوان) توسط ملی پیامک خوانده نمی‌شود
 *   ?type=all                          → اکسل کل کاربران (نام، شماره تماس،
 *                                        تاریخ ثبت‌نام در سایت، تاریخ تولد)
 *
 * همه‌ی فایل‌ها به‌جز نوع sms راست‌به‌چپ (RTL) و با متن فارسی (UTF-8) ساخته
 * می‌شوند؛ فایل sms طبق مستندات ملی پیامک ساده و بدون RTL است.
 */

/* ————————————————— ابزارهای مشترک ————————————————— */

/** مبلغ تومانی با جداکننده‌ی هزارگان فارسی */
function faAmount(n: number): string {
  return faDigits(n.toLocaleString("en-US"));
}

/** تاریخ و ساعت شمسی (برای سطر «اطلاعات گزارش») */
function faNow(): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

interface PersonLike {
  name: string;
  registrantType: string;
  firstName: string;
  lastName: string;
  phone: string;
  attendeeFirstName: string | null;
  attendeeLastName: string | null;
  attendeePhone: string | null;
}

/**
 * «فرد حاضر در دوره» — وقتی ثبت‌نام برای «شخص دیگر» باشد، همان شخص
 * (نه حسابِ ثبت‌نام‌کننده) دانشجوی دوره است؛ شماره‌ی تماس او هم ملاک است
 * (در نبودِ شماره‌ی او، شماره‌ی حساب به‌عنوان تماس جایگزین می‌شود).
 * نامِ خالی (ردیف‌های قدیمی بدون firstName/lastName) به فیلد «name» برمی‌گردد.
 */
function personOf(e: PersonLike): { name: string; phone: string } {
  const phone = (e.attendeePhone ?? "").trim() || e.phone.trim();
  if (e.registrantType === "other") {
    const attendee = `${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim();
    if (attendee) return { name: attendee, phone };
  }
  const account = `${e.firstName} ${e.lastName}`.trim();
  if (account) return { name: account, phone };
  return { name: (e.name ?? "").trim(), phone };
}

/**
 * بدهی باقی‌مانده‌ی یک ثبت‌نام از «همان دوره» (تومان):
 *  • اقساطی → مجموع اقساط پرداخت‌نشده (pending/overdue)
 *  • نقدیِ پرداخت‌شده → صفر
 *  • نقدیِ در انتظار → مبلغ قابل پرداخت ثبت‌شده؛ و در نبودِ آن،
 *    شهریه‌ی نقدی دوره منهای تخفیف (فراگیرِ افزوده‌شده توسط مدیر)
 */
function remainingDebt(
  e: {
    installments: { amount: number; status: string }[];
    paymentStatus: string;
    paymentAmount: number | null;
    discountAmount: number | null;
  },
  course: { cashTuition: number } | null
): number {
  if (e.installments.length > 0) {
    return e.installments.reduce(
      (sum, i) => sum + (i.status === "paid" ? 0 : i.amount),
      0
    );
  }
  if (e.paymentStatus === "paid") return 0;
  if (e.paymentAmount != null && e.paymentAmount > 0) return e.paymentAmount;
  if (course) {
    return Math.max(0, course.cashTuition - (e.discountAmount ?? 0));
  }
  return 0;
}

/** تاریخ تولد «YYYY-MM-DD» میلادی → تاریخ شمسی؛ خالی/نامعتبر → «—» */
function faBirthDate(raw: string | null): string {
  const s = (raw ?? "").trim();
  if (!s) return "—";
  const d = new Date(`${s}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "—";
  return faDate(d);
}

/** پاسخ دانلود اکسل — نام ASCII + نام فارسی (filename*) */
function excelResponse(
  buffer: ExcelJS.Buffer,
  asciiName: string,
  persianName: string
): NextResponse {
  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(persianName)}`,
      "Cache-Control": "no-store",
    },
  });
}

/** سربرگ گزارش (سطر ۱) + اطلاعات گزارش (سطر ۲) + سرستون‌های رنگی (سطر ۳) */
function scaffoldRtlSheet(
  sheet: ExcelJS.Worksheet,
  title: string,
  meta: string,
  headers: string[],
  widths: number[]
): void {
  sheet.columns = widths.map((w) => ({ width: w }));

  const titleRow = sheet.getRow(1);
  titleRow.getCell(1).value = title;
  titleRow.getCell(1).font = { bold: true, size: 14 };
  titleRow.height = 24;

  const metaRow = sheet.getRow(2);
  metaRow.getCell(1).value = meta;
  metaRow.getCell(1).font = { size: 10, italic: true };

  const headerRow = sheet.getRow(3);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  headerRow.height = 26;
}

/** سطرهای داده — راست‌چین، با زبرای یک‌درمیان */
function pushDataRows(
  sheet: ExcelJS.Worksheet,
  rows: (string | number)[][],
  startRow = 4
): void {
  rows.forEach((values, idx) => {
    const row = sheet.getRow(startRow + idx);
    values.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      cell.value = v;
      cell.alignment = { vertical: "middle", horizontal: "right" };
      cell.font = { size: 10 };
    });
    if (idx % 2 === 1) {
      for (let c = 1; c <= values.length; c++) {
        row.getCell(c).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF0FDFA" },
        };
      }
    }
  });
}

/* ————————————————— نوع course — دانشجویان یک دوره ————————————————— */

async function exportCourse(req: NextRequest): Promise<NextResponse> {
  const courseId = str(req.nextUrl.searchParams.get("courseId"));
  if (!courseId) return bad("انتخاب دوره الزامی است.");
  const groupId = str(req.nextUrl.searchParams.get("groupId"));

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      groups: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!course) return bad("دوره‌ی انتخاب‌شده یافت نشد.", 404);

  const group =
    groupId && groupId !== "all"
      ? (course.groups.find((g) => g.id === groupId) ?? null)
      : null;
  if (groupId && groupId !== "all" && !group) {
    return bad("گروه زمانی انتخاب‌شده به این دوره تعلق ندارد.", 400);
  }

  // فراگیرانِ فعالِ این دوره (تطبیق عنوان — همان قاعده‌ی «لیست فراگیران») + اقساط
  const rows = await db.enrollment.findMany({
    where: {
      course: course.title,
      status: { not: "archived" },
      learnerList: true,
    },
    orderBy: { createdAt: "asc" },
    include: { installments: { orderBy: { index: "asc" } } },
  });

  // فیلتر گروه زمانی: گروهِ مشخص → فقط همان گروه؛
  // «همه‌ی گروه‌ها»/دوره‌ی بی‌گروه → همه‌ی فراگیرانِ دوره
  const learners = group ? rows.filter((e) => e.groupId === group.id) : rows;

  const data = learners.map((e) => {
    const p = personOf(e);
    return {
      name: p.name,
      phone: p.phone,
      debt: remainingDebt(e, course),
    };
  });
  const totalDebt = data.reduce((s, d) => s + d.debt, 0);

  const groupLabel = group
    ? ` — گروه «${group.title}»`
    : course.groups.length > 0
      ? " — همه‌ی گروه‌های زمانی"
      : "";

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Z.ai";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("دانشجویان دوره", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }],
  });

  scaffoldRtlSheet(
    sheet,
    `دانشجویان دوره‌ی «${course.title}»${groupLabel}`,
    `تعداد: ${faDigits(data.length)} دانشجو — جمع بدهی باقی‌مانده: ${faAmount(totalDebt)} تومان — تاریخ گزارش: ${faNow()}`,
    [
      "ردیف",
      "نام و نام خانوادگی",
      "شماره تماس",
      "بدهی باقی‌مانده از دوره (تومان)",
    ],
    [7, 30, 18, 28]
  );

  pushDataRows(
    sheet,
    data.map((d, i) => [i + 1, d.name, d.phone, d.debt])
  );

  // ستون بدهی: عدد واقعی با جداکننده‌ی هزارگان (قابل جمع در خود اکسل)
  for (let r = 4; r < 4 + data.length; r++) {
    sheet.getRow(r).getCell(4).numFmt = "#,##0";
  }

  if (data.length > 0) {
    // سطر جمع — پایین جدول (فیلتر خودکار فقط روی داده‌ها)
    const totalRow = sheet.getRow(4 + data.length);
    totalRow.getCell(2).value = "جمع بدهی باقی‌مانده:";
    totalRow.getCell(2).font = { bold: true, size: 10 };
    totalRow.getCell(2).alignment = { horizontal: "right" };
    const totalCell = totalRow.getCell(4);
    totalCell.value = totalDebt;
    totalCell.numFmt = "#,##0";
    totalCell.font = { bold: true, size: 10 };
    totalCell.alignment = { horizontal: "right" };
    for (let c = 1; c <= 4; c++) {
      totalRow.getCell(c).border = {
        top: { style: "thin", color: { argb: "FF0F766E" } },
      };
    }

    sheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: 3 + data.length, column: 4 },
    };
  }

  const shortTitle = course.title.slice(0, 30);
  return excelResponse(
    await workbook.xlsx.writeBuffer(),
    `students-course-${course.id.slice(0, 10)}${group ? `-g${group.id.slice(0, 6)}` : ""}.xlsx`,
    `دانشجویان-دوره-${shortTitle}${group ? `-${group.title.slice(0, 20)}` : ""}.xlsx`
  );
}

/* ————————————————— نوع class — اعضای یک کلاس ————————————————— */

async function exportClass(req: NextRequest): Promise<NextResponse> {
  const classId = str(req.nextUrl.searchParams.get("classId"));
  if (!classId) return bad("انتخاب کلاس الزامی است.");

  const cls = await db.classRoom.findUnique({
    where: { id: classId },
    include: {
      members: {
        orderBy: { createdAt: "asc" },
        include: {
          user: { select: { firstName: true, lastName: true, phone: true } },
        },
      },
    },
  });
  if (!cls) return bad("کلاس انتخاب‌شده یافت نشد.", 404);

  const data = cls.members.map((m) => ({
    name: `${m.user.firstName} ${m.user.lastName}`.trim(),
    phone: (m.user.phone ?? "").trim(),
  }));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Z.ai";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("اعضای کلاس", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }],
  });

  scaffoldRtlSheet(
    sheet,
    `اعضای کلاس «${cls.title}»`,
    `تعداد: ${faDigits(data.length)} عضو — تاریخ گزارش: ${faNow()}`,
    ["ردیف", "نام و نام خانوادگی", "شماره تماس"],
    [7, 30, 18]
  );

  pushDataRows(sheet, data.map((d, i) => [i + 1, d.name, d.phone]));

  if (data.length > 0) {
    sheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: 3 + data.length, column: 3 },
    };
  }

  return excelResponse(
    await workbook.xlsx.writeBuffer(),
    `class-members-${cls.id.slice(0, 10)}.xlsx`,
    `اعضای-کلاس-${cls.title.slice(0, 30)}.xlsx`
  );
}

/* ————————————————— نوع sms — شماره‌ها برای ملی پیامک ————————————————— */

/** شماره‌ی تماس فراگیران یک دوره (همان فیلتر نوع course) */
async function smsCoursePhones(
  courseId: string,
  groupId: string
): Promise<string[] | null> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    include: { groups: true },
  });
  if (!course) return null;
  const selected = groupId && groupId !== "all" ? groupId : null;
  if (selected && !course.groups.some((g) => g.id === selected)) return null;
  const learners = await db.enrollment.findMany({
    where: {
      course: course.title,
      status: { not: "archived" },
      learnerList: true,
      ...(selected ? { groupId: selected } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  return learners.map((e) => personOf(e).phone);
}

async function exportSms(req: NextRequest): Promise<NextResponse> {
  const source = str(req.nextUrl.searchParams.get("source")) || "all";

  let phones: string[] = [];
  let sourceLabel = "همه‌ی کاربران";

  if (source === "course") {
    const courseId = str(req.nextUrl.searchParams.get("courseId"));
    if (!courseId) return bad("انتخاب دوره الزامی است.");
    const groupId = str(req.nextUrl.searchParams.get("groupId"));
    const recipients = await smsCoursePhones(courseId, groupId);
    if (!recipients) return bad("دوره یا گروه انتخاب‌شده یافت نشد.", 404);
    phones = recipients;
    sourceLabel = "دانشجویان-دوره";
  } else if (source === "class") {
    const classId = str(req.nextUrl.searchParams.get("classId"));
    if (!classId) return bad("انتخاب کلاس الزامی است.");
    const cls = await db.classRoom.findUnique({
      where: { id: classId },
      include: {
        members: {
          orderBy: { createdAt: "asc" },
          include: { user: { select: { phone: true } } },
        },
      },
    });
    if (!cls) return bad("کلاس انتخاب‌شده یافت نشد.", 404);
    phones = cls.members.map((m) => (m.user.phone ?? "").trim());
    sourceLabel = "اعضای-کلاس";
  } else if (source === "all") {
    const users = await db.user.findMany({
      orderBy: { createdAt: "asc" },
      select: { phone: true },
    });
    phones = users.map((u) => (u.phone ?? "").trim());
  } else {
    return bad("مخاطبان باید all یا course یا class باشند.");
  }

  // حذف خالی‌ها و تکراری‌ها (نخستین رخورد حفظ می‌شود)
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const p of phones) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    unique.push(p);
  }

  /**
   * قالب «ارسال از اکسل» ملی پیامک:
   *  • نام برگه = Sheet1 (الزامی)
   *  • یک ستون «شماره»؛ سطر اول عنوان است و توسط ملی پیامک خوانده نمی‌شود
   *  • شماره‌ها به‌صورت متن (حفظ صفر ابتدایی) از سطر دوم
   *  • بدون RTL — فایل ساده‌ی ورودی ملی پیامک
   */
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Z.ai";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Sheet1");
  sheet.columns = [{ width: 24 }];

  const headerCell = sheet.getRow(1).getCell(1);
  headerCell.value = "شماره";
  headerCell.font = { bold: true, size: 11 };
  headerCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 22;

  unique.forEach((p, i) => {
    const cell = sheet.getRow(i + 2).getCell(1);
    cell.value = p;
    cell.numFmt = "@";
  });

  return excelResponse(
    await workbook.xlsx.writeBuffer(),
    `numbers-sms-${source}.xlsx`,
    `شماره-تماس-ها-برای-ارسال-پیامک-${sourceLabel}.xlsx`
  );
}

/* ————————————————— نوع all — کل کاربران ————————————————— */

async function exportAll(): Promise<NextResponse> {
  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      firstName: true,
      lastName: true,
      phone: true,
      createdAt: true,
      birthDate: true,
    },
  });

  const data = users.map((u) => ({
    name: `${u.firstName} ${u.lastName}`.trim(),
    phone: (u.phone ?? "").trim(),
    registeredAt: faDate(u.createdAt),
    birth: faBirthDate(u.birthDate),
  }));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Z.ai";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("کل کاربران", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }],
  });

  scaffoldRtlSheet(
    sheet,
    "کل کاربران سایت",
    `تعداد: ${faDigits(data.length)} کاربر — تاریخ گزارش: ${faNow()}`,
    [
      "ردیف",
      "نام و نام خانوادگی",
      "شماره تماس",
      "تاریخ ثبت‌نام در سایت",
      "تاریخ تولد",
    ],
    [7, 30, 18, 26, 22]
  );

  pushDataRows(
    sheet,
    data.map((d, i) => [i + 1, d.name, d.phone, d.registeredAt, d.birth])
  );

  if (data.length > 0) {
    sheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: 3 + data.length, column: 5 },
    };
  }

  return excelResponse(
    await workbook.xlsx.writeBuffer(),
    "all-users.xlsx",
    "کل-کاربران.xlsx"
  );
}

/* ————————————————— روتر ————————————————— */

export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const type = str(req.nextUrl.searchParams.get("type"));
    switch (type) {
      case "course":
        return await exportCourse(req);
      case "class":
        return await exportClass(req);
      case "sms":
        return await exportSms(req);
      case "all":
        return await exportAll();
      default:
        return bad("نوع خروجی باید course یا class یا sms یا all باشد.");
    }
  } catch (error) {
    console.error("users-excel GET error:", error);
    return NextResponse.json(
      { error: "خطا در ساخت خروجی اکسل کاربران." },
      { status: 500 }
    );
  }
}
