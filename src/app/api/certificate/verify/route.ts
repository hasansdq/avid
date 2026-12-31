import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isValidNationalId, normalizeNationalId } from "@/lib/national-id";
import { clientIpOf, hitRate, rateLimitedResponse, rateStorageError } from "@/lib/rate-limit";
import { signCertFileUrl } from "@/lib/cert-files";

/**
 * POST /api/certificate/verify — استعلام عمومی گواهی‌نامه‌ها با کد ملی.
 *
 * عمومی است (بدون نیاز به ورود)؛ کد ملی ۱۰ رقمی معتبر گرفته می‌شود و در دو
 * مسیر جست‌وجو می‌شود:
 *  ۱. گواهینامه‌های صادرشده در «صدور دسته‌جمعی» که کد ملی مستقیماً روی خود
 *     گواهینامه ثبت شده (Certificate.nationalId) — حتی بدون حساب کاربری.
 *  ۲. گواهینامه‌های کاربری که کد ملی در پروفایلش ثبت شده (مسیر قدیمی).
 *
 * پاسخ:
 *  • بدون نتیجه → { ok: false, reason: "not_found" }
 *  • دارای گواهینامه → { ok: true, user: {firstName, lastName}, certificates: [...] }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const nationalId = normalizeNationalId(
      typeof body?.nationalId === "string" ? body.nationalId : ""
    );

    if (!isValidNationalId(nationalId)) {
      return NextResponse.json(
        { error: "کد ملی ۱۰ رقمی معتبر وارد کنید." },
        { status: 400 }
      );
    }

    // استعلام عمومی شامل نمره و لینک فایل است؛ سقف به‌ازای IP، بدون ثبت کد ملی در کلید.
    const limit = await hitRate(`certificate-verify:ip:${clientIpOf(req)}`, {
      max: 30, windowMs: 10 * 60_000,
    });
    if (limit.storageError) return rateStorageError();
    if (limit.exceeded) return rateLimitedResponse("تعداد استعلام‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.", limit);

    const user = await db.user.findUnique({
      where: { nationalId },
      select: { id: true, firstName: true, lastName: true },
    });
    // فقط گواهی‌های قدیمی (کد ملی خالی) از مسیر حساب قابل بازیابی‌اند.
    // کد ملی ثبت‌شده روی گواهینامه بر هر تغییر بعدی پروفایل مقدم است.
    const certificates = await db.certificate.findMany({
      where: user
        ? { OR: [{ nationalId }, { userId: user.id, nationalId: "" }] }
        : { nationalId },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      select: {
        id: true, code: true, courseTitle: true, grade: true,
        note: true, fileUrl: true, issuedAt: true, holderName: true,
      },
    });

    if (certificates.length === 0) {
      return NextResponse.json(
        { ok: false, reason: "not_found" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const holderName = certificates.find((c) => c.holderName)?.holderName ?? "";
    const [given = "", ...family] = holderName.trim().split(/\s+/);
    const firstName = user?.firstName || given;
    const lastName = user?.lastName || family.join(" ");

    return NextResponse.json(
      {
        ok: true,
        user: { firstName, lastName },
        // فایل گواهینامه دیگر «لینک همیشگی عمومی» نیست — لینک امضاشده‌ی
        // کوتاه‌عمر برگردانده می‌شود؛ مسیر دانلود با امضا/مالکیت گره خورده است.
        certificates: certificates.map(({ holderName: _holder, ...c }) => ({
          ...c,
          fileUrl: signCertFileUrl(c.fileUrl),
          issuedAt: c.issuedAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("certificate verify by national id error:", error);
    return NextResponse.json(
      { error: "خطا در استعلام گواهی‌نامه؛ لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
