import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, normalizeUserGender } from "@/lib/user-auth";
import { birthDateError, parseBirthDate } from "@/lib/age";

/**
 * POST /api/user/profile — به‌روزرسانی پروفایل کاربرِ واردشده.
 *
 * body: { gender?: "male" | "female", birthDate?: "YYYY-MM-DD" }
 *
 * هر دو فیلد اختیاری‌اند اما حداقل یکی باید ارسال شود:
 *  • gender    — حساب‌های قدیمی که پیش از وجود فیلد جنسیت ساخته شده‌اند،
 *                در مرحله‌ی «تکمیل ثبت‌نام» فرم دوره از کاربر می‌پرسند و
 *                با همین مسیر ذخیره می‌کنند (برای اعمال محدودیت دوره‌های تک‌جنس).
 *  • birthDate — تاریخ تولد (تقویم جلالی در رابط کاربری)؛ سن دقیق کاربر از
 *                همین محاسبه می‌شود و محدودیت سنی دوره‌ها با آن اعمال می‌شود.
 */
export async function POST(req: NextRequest) {
  try {
    const sessionUser = await getSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json(
        { error: "ابتدا وارد حساب خود شوید." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    const hasGender =
      typeof body?.gender === "string" && body.gender.trim() !== "";
    const hasBirthDate =
      typeof body?.birthDate === "string" && body.birthDate.trim() !== "";
    if (!hasGender && !hasBirthDate) {
      return NextResponse.json(
        { error: "جنسیت یا تاریخ تولد را برای ذخیره ارسال کنید." },
        { status: 400 }
      );
    }

    // — جنسیت — فقط male/female پذیرفته می‌شود —
    let gender: string | null = null;
    if (hasGender) {
      gender = normalizeUserGender(body.gender);
      if (!gender) {
        return NextResponse.json(
          { error: "مقدار جنسیت نامعتبر است (خانم / آقا)." },
          { status: 400 }
        );
      }
    }

    // — تاریخ تولد — قالب YYYY-MM-DD، نه در آینده، حداکثر ۱۲۰ سال —
    let birthDate: string | null = null;
    if (hasBirthDate) {
      const clean = body.birthDate.trim();
      const err = birthDateError(clean);
      if (err) return NextResponse.json({ error: err }, { status: 400 });
      if (!parseBirthDate(clean)) {
        return NextResponse.json(
          { error: "تاریخ تولد معتبر نیست." },
          { status: 400 }
        );
      }
      birthDate = clean;
    }

    const user = await db.user.update({
      where: { id: sessionUser.id },
      data: {
        ...(gender ? { gender } : {}),
        ...(birthDate ? { birthDate } : {}),
      },
    });

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          gender: user.gender ?? null,
          birthDate: user.birthDate ?? null,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("user profile POST error:", error);
    return NextResponse.json(
      { error: "خطا در ذخیره‌ی اطلاعات. لطفاً دوباره تلاش کنید." },
      { status: 500 }
    );
  }
}
