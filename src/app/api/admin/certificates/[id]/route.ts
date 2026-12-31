import { NextRequest, NextResponse } from "next/server";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import {
  bad,
  str,
  readCertificateGrade,
  CERT_MANUAL_CODE_RE,
  isValidCertFileUrl,
} from "@/lib/api-helpers";
import { signCertFileUrl, stripCertSig } from "@/lib/cert-files";

/**
 * PATCH  /api/admin/certificates/[id] — ویرایش گواهینامه (کد رهگیری، دوره، معدل، توضیح، فایل)
 * DELETE /api/admin/certificates/[id] — حذف گواهینامه (فایل آپلودشده هم از دیسک پاک می‌شود)
 *
 * PATCH بدنه: { code?, courseId?, note?, grade?, fileUrl? } — فقط فیلدهای ارسالی تغییر می‌کنند.
 *  · code: شماره گواهینامه‌ی دستی (حروف انگلیسی/رقم/خط تیره، ۳ تا ۴۰ نویسه، یکتا).
 *  · courseId: دوره‌ی گواهینامه (اختیاری) — رشته‌ی خالی یا null یعنی «بدون دوره»؛
 *    عنوان دوره هم به‌روز می‌شود. اعتبارسنجی ثبت‌نام و تکراری‌بودن فقط برای
 *    گواهینامه‌های دارای کاربر و هنگام تخصیص دوره‌ی جدید انجام می‌شود.
 *  · fileUrl: فایل آپلودشده یا لینک مستقیم فایل (https://… / مسیر نسبی).
 */

/** حذف فایل آپلودشده‌ی محلی از دیسک (فقط مسیرهای /uploads/certificates/...) */
async function removeLocalFile(fileUrl: string): Promise<void> {
  try {
    const m = /^\/uploads\/certificates\/([a-z0-9-]+\.[a-z0-9]+)$/i.exec(
      fileUrl.trim()
    );
    if (!m) return; // فایل خارجی یا نامعتبر — دست نزنیم
    if (await db.certificate.count({ where: { fileUrl } })) return;
    const abs = path.join(
      process.cwd(),
      "public",
      "uploads",
      "certificates",
      m[1]
    );
    await unlink(abs);
  } catch {
    // فایل از قبل حذف شده یا در دسترس نیست — بی‌خیال
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const existing = await db.certificate.findUnique({
      where: { id },
      select: { id: true, code: true, fileUrl: true, userId: true, courseId: true, nationalId: true },
    });
    if (!existing) return bad("گواهینامه یافت نشد.", 404);

    const body = await req.json().catch(() => null);
    if (!body) return bad("بدنه درخواست نامعتبر است.");

    const data: {
      code?: string;
      note?: string;
      grade?: number | null;
      fileUrl?: string;
      courseId?: string | null;
      courseTitle?: string;
    } = {};

    // — شماره گواهینامه (ویرایش دستی) — قالب و یکتایی (به‌جز خود همین گواهینامه) —
    if ("code" in body) {
      const code = str(body.code);
      if (!CERT_MANUAL_CODE_RE.test(code)) {
        return bad(
          "شماره گواهینامه باید ۳ تا ۴۰ نویسه از حروف انگلیسی، رقم و خط تیره باشد (مثلاً AVD-3F9A2B1C)."
        );
      }
      if (code !== existing.code) {
        const clash = await db.certificate.findFirst({
          where: { code, id: { not: id } },
          select: { id: true },
        });
        if (clash) {
          return bad(
            `شماره گواهینامه «${code}» قبلاً برای گواهینامه‌ی دیگری استفاده شده است.`
          );
        }
        data.code = code;
      }
    }

    // — دوره (اختیاری) — رشته‌ی خالی/null یعنی «بدون دوره» —
    if ("courseId" in body) {
      const courseId = str(body.courseId);
      if (!courseId) {
        // حذف دوره از گواهینامه (گواهینامه‌ی مستقل)
        data.courseId = null;
        data.courseTitle = "";
      } else {
        const course = await db.course.findUnique({
          where: { id: courseId },
          select: { id: true, title: true },
        });
        if (!course) return bad("دوره یافت نشد.", 404);

        if (courseId !== existing.courseId) {
          // تخصیص دوره‌ی جدید — همان قواعد صدور، فقط برای گواهینامه‌های دارای کاربر:
          // ثبت‌نام کاربر در دوره + نبود تکراری (گواهینامه‌ی بدون کاربر = بایگانی آزاد)
          if (existing.nationalId) {
            const duplicate = await db.certificate.findFirst({
              where: { nationalId: existing.nationalId, courseId, id: { not: id } },
              select: { id: true },
            });
            if (duplicate) return bad("برای این کد ملی در این دوره قبلاً گواهینامه صادر شده است.", 409);
          }
          if (existing.userId) {
            const attended = await db.enrollment.findFirst({
              where: {
                userId: existing.userId,
                course: course.title,
                learnerList: true,
                status: { not: "archived" },
              },
              select: { id: true },
            });
            if (!attended) {
              return bad(
                "این کاربر در این دوره ثبت‌نام نکرده است؛ گواهینامه فقط برای دوره‌ای که کاربر در آن شرکت کرده صادر می‌شود."
              );
            }
            const dup = await db.certificate.findFirst({
              where: { userId: existing.userId, courseId: course.id, id: { not: id } },
              select: { id: true, code: true },
            });
            if (dup) {
              return bad(
                `برای این کاربر در این دوره قبلاً گواهینامه صادر شده است (شماره ${dup.code}).`,
                409
              );
            }
          }
        }
        data.courseId = course.id;
        data.courseTitle = course.title;
      }
    }

    if ("note" in body) {
      const note = str(body.note).slice(0, 300);
      data.note = note;
    }

    if ("grade" in body) {
      const grade = readCertificateGrade(body.grade);
      if (grade === undefined) return bad("معدل باید عددی بین ۰ تا ۱۰۰ باشد.");
      data.grade = grade;
    }

    if ("fileUrl" in body) {
      const fileUrl = stripCertSig(str(body.fileUrl));
      if (!fileUrl) return bad("آدرس فایل گواهینامه نمی‌تواند خالی باشد.");
      if (!isValidCertFileUrl(fileUrl)) {
        return bad(
          "آدرس فایل گواهینامه معتبر نیست — باید لینک مستقیم (https://…) یا مسیر نسبی (‏/uploads/…) باشد."
        );
      }
      data.fileUrl = fileUrl; // ذخیره‌سازی بدون query — امضا فقط در پاسخ/نمایش است
    }

    if (Object.keys(data).length === 0) {
      return bad("هیچ فیلد قابل ویرایشی ارسال نشده است.");
    }

    const updated = await db.certificate.update({
      where: { id },
      data,
      include: {
        user: {
          select: { firstName: true, lastName: true, phone: true },
        },
      },
    });

    // فایل قبلی محلی بعد از جایگزینی موفق پاک می‌شود
    if (data.fileUrl && existing.fileUrl && existing.fileUrl !== data.fileUrl) {
      await removeLocalFile(existing.fileUrl);
    }

    return NextResponse.json(
      { ...updated, fileUrl: signCertFileUrl(updated.fileUrl) }
    );
  } catch (error) {
    console.error("certificate PATCH error:", error);
    return NextResponse.json(
      { error: "خطا در ویرایش گواهینامه." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;

  try {
    const { id } = await params;
    const existing = await db.certificate.findUnique({
      where: { id },
      select: { id: true, fileUrl: true },
    });
    if (!existing) return bad("گواهینامه یافت نشد.", 404);

    await db.certificate.delete({ where: { id } });

    // فایل آپلودشده‌ی محلی هم پاک می‌شود
    if (existing.fileUrl) {
      await removeLocalFile(existing.fileUrl);
    }

    return NextResponse.json({ ok: true, message: "گواهینامه حذف شد." });
  } catch (error) {
    console.error("certificate DELETE error:", error);
    return NextResponse.json(
      { error: "خطا در حذف گواهینامه." },
      { status: 500 }
    );
  }
}
