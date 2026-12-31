import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bad, str, readCertificateGrade, CERT_MANUAL_CODE_RE, isValidCertFileUrl } from "@/lib/api-helpers";
import { isValidNationalId, normalizeNationalId } from "@/lib/national-id";
import { stripCertSig } from "@/lib/cert-files";

/**
 * POST /api/admin/certificates/bulk — صدور دسته‌جمعی گواهینامه از جدول ماژول.
 *
 * بدنه: { rows: [{ holderName?, nationalId, userId?, courseId?, code?, fileUrl?, grade?, note? }] }
 *  · **تنها فیلد اجباری کد ملی است** (معتبر و ۱۰ رقمی).
 *  · نام کاربر (holderName) اختیاری است؛ اگر کاربری با این کد ملی ثبت‌نام
 *    کرده باشد، گواهینامه خودکار به پروفایل او وصل می‌شود (و در پنل کاربر
 *    دیده می‌شود) — userId صریح باید با کد ملی تطبیق داشته باشد.
 *  · courseId اختیاری؛ دوره صرفاً عنوان لحظه‌ای روی گواهینامه است.
 *  · code اختیاری — خالی = ساخت خودکار AVD-XXXXXXXX.
 *  · fileUrl اختیاری — خالی = گواهینامه‌ی بدون فایل (برگه‌ی سیستمی قابل چاپ).
 *
 * نتیجه: { issued: [...], failed: [{index, error}] } — هر ردیف مستقل پردازش
 * می‌شود تا خطای یک ردیف، بقیه را متوقف نکند.
 */
class RowError extends Error {}

export async function POST(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const body = await req.json().catch(() => null);
    const rows = Array.isArray(body?.rows) ? body.rows : null;
    if (!rows || rows.length === 0) return bad("فهرست ردیف‌ها خالی است.");
    if (rows.length > 200) return bad("حداکثر ۲۰۰ گواهینامه در هر نوبت صدور مجاز است.");

    const issued: { code: string; nationalId: string; holderName: string }[] = [];
    const failed: { index: number; error: string }[] = [];
    /** جلوگیری از ردیف تکراری در همین نوبت (کد ملی + دوره) */
    const batchKeys = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] ?? {};
      try {
        if (!row || typeof row !== "object" || Array.isArray(row) ||
            ["userId", "courseId", "holderName", "code", "fileUrl"].some((k) => row[k] != null && typeof row[k] !== "string")) {
          throw new RowError("ساختار ردیف نامعتبر است.");
        }
        const nationalId = normalizeNationalId(str(row.nationalId));
        if (!isValidNationalId(nationalId)) {
          throw new RowError("کد ملی ۱۰ رقمی معتبر وارد کنید.");
        }
        const courseId = str(row.courseId);
        const batchKey = `${nationalId}|${courseId}`;
        if (batchKeys.has(batchKey)) {
          throw new RowError("این کد ملی برای همین دوره در همین نوبت تکرار شده است.");
        }


        // — دوره (اختیاری) —
        let course: { id: string; title: string } | null = null;
        if (courseId) {
          course = await db.course.findUnique({
            where: { id: courseId },
            select: { id: true, title: true },
          });
          if (!course) throw new RowError("دوره انتخاب‌شده یافت نشد.");
        }

        // — کاربر: صریح، یا خودکار از روی کد ملی —
        const user = await db.user.findUnique({
          where: { nationalId },
          select: { id: true, firstName: true, lastName: true },
        });
        if (str(row.userId) && str(row.userId) !== user?.id) {
          throw new RowError("کد ملی با حساب انتخاب‌شده مطابقت ندارد.");
        }
        const userId = user?.id ?? null;
        const holderName = str(row.holderName).slice(0, 80) ||
          (user ? `${user.firstName} ${user.lastName}`.trim() : "");

        // — فایل (اختیاری) —
        const fileUrl = stripCertSig(str(row.fileUrl));
        if (fileUrl && !isValidCertFileUrl(fileUrl)) {
          throw new RowError("آدرس فایل گواهینامه معتبر نیست.");
        }

        // — معدل اختیاری —
        const grade = readCertificateGrade(row.grade);
        if (grade === undefined) throw new RowError("معدل باید عددی بین ۰ تا ۱۰۰ باشد.");

        // — شماره‌ی دستی یا خودکار —
        let code = str(row.code);
        if (code) {
          if (!CERT_MANUAL_CODE_RE.test(code)) {
            throw new RowError("شماره گواهینامه باید ۳ تا ۴۰ نویسه از حروف انگلیسی، رقم و خط تیره باشد.");
          }
          const clash = await db.certificate.findUnique({ where: { code }, select: { id: true } });
          if (clash) throw new RowError(`شماره گواهینامه «${code}» قبلاً استفاده شده است.`);
        } else {
          code = `AVD-${randomBytes(4).toString("hex").toUpperCase()}`;
        }

        // برای گواهینامه‌های مستقل هم از تکرار یک کد ملی در یک دوره جلوگیری می‌شود.
        // بررسی و درج در یک تراکنش است تا ارسال هم‌زمان دو ردیف تکراری نسازد.
        const created = await db.$transaction(async (tx) => {
          if (course) {
            const existing = await tx.certificate.findFirst({
              where: {
                courseId: course.id,
                OR: userId ? [{ nationalId }, { userId }] : [{ nationalId }],
              },
              select: { code: true },
            });
            if (existing) return null;
          }
          return tx.certificate.create({
            data: {
              code, nationalId, holderName, userId,
              courseId: course?.id ?? null, courseTitle: course?.title ?? "",
              grade, note: str(row.note).slice(0, 300), fileUrl,
            },
            select: { code: true, nationalId: true, holderName: true },
          });
        });
        if (!created) throw new RowError("برای این کد ملی در این دوره قبلاً گواهینامه صادر شده است.");
        batchKeys.add(batchKey);
        issued.push(created);
      } catch (error) {
        failed.push({
          index: i,
          error: error instanceof RowError ? error.message : "خطا در صدور این ردیف؛ شماره و اطلاعات را بررسی کنید.",
        });
      }
    }

    if (issued.length === 0) {
      return NextResponse.json({ issued, failed, error: "هیچ گواهینامه‌ای صادر نشد." }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ issued, failed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("certificates bulk POST error:", error);
    return NextResponse.json({ error: "خطا در صدور دسته‌جمعی گواهینامه." }, { status: 500 });
  }
}
