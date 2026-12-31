import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { signCertFileUrl } from "@/lib/cert-files";

/**
 * GET /api/panel/certificates — گواهینامه‌های کاربر وارد‌شده.
 *
 * هر گواهینامه شامل کد رهگیری، عنوان دوره (تصویر لحظه‌ای)، معدل،
 * تاریخ صدور، توضیح و فایل آپلودشده (PDF یا تصویر) است —
 * کاربر می‌تواند فایل را دانلود کند؛ گواهینامه‌های بدون فایل به‌صورت
 * برگه‌ی سیستمی قابل چاپ نمایش داده می‌شوند.
 *
 * attendeeName: اگر ثبت‌نامِ همین کاربر برای همان دوره برای «شخص دیگر»
 * (y — مثلاً فرزند) انجام شده باشد، نام همان فرد همراه گواهینامه
 * ارسال می‌شود تا کاربر (x) گواهینامه‌های خودش را از ثبت‌شده‌هایش
 * تشخیص دهد (تطبیق با عنوان دوره — Enrollment فقط عنوان دوره را نگه می‌دارد).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json(
        { error: "برای مشاهده‌ی گواهینامه‌ها، وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    const certificates = await db.certificate.findMany({
      where: { userId: session.id },
      orderBy: { issuedAt: "desc" },
      select: {
        id: true,
        code: true,
        courseTitle: true,
        grade: true,
        note: true,
        fileUrl: true,
        issuedAt: true,
        holderName: true,
        nationalId: true,
      },
    });

    // عنوان دوره → نام فرد حاضر در کلاس (y) — از ثبت‌نام‌های «شخص دیگر»
    // همین کاربر؛ اولین ثبت‌نامِ فعال هر دوره ملاک است.
    const otherEnrollments =
      certificates.length > 0
        ? await db.enrollment.findMany({
            where: {
              userId: session.id,
              registrantType: "other",
              status: { not: "archived" },
            },
            orderBy: { createdAt: "asc" },
            select: {
              course: true,
              attendeeFirstName: true,
              attendeeLastName: true,
            },
          })
        : [];
    const attendeeByTitle = new Map<string, string>();
    for (const e of otherEnrollments) {
      const attendee =
        `${e.attendeeFirstName ?? ""} ${e.attendeeLastName ?? ""}`.trim();
      if (attendee && !attendeeByTitle.has(e.course)) {
        attendeeByTitle.set(e.course, attendee);
      }
    }

    // فایل گواهینامه خصوصی است — لینک «امضاشده» کوتاه‌عمر صادر می‌شود؛
    // مسیر دانلود (uploads/certificates) با مالکیت/امضا گره خورده است.
    return NextResponse.json(
      {
        certificates: certificates.map((c) => ({
          id: c.id,
          code: c.code,
          courseTitle: c.courseTitle,
          grade: c.grade,
          note: c.note,
          fileUrl: signCertFileUrl(c.fileUrl),
          issuedAt: c.issuedAt.toISOString(),
          // نام فرد حاضر در کلاس (y) — فقط وقتی ثبت‌نام برای «شخص دیگر» بوده
          attendeeName: c.nationalId ? c.holderName || null : attendeeByTitle.get(c.courseTitle) ?? null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("panel certificates GET error:", error);
    return NextResponse.json(
      { error: "خطا در دریافت گواهینامه‌ها." },
      { status: 500 }
    );
  }
}
