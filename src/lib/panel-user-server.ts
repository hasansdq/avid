import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { USER_COOKIE } from "@/lib/user-auth";

/**
 * کاربر نشست‌دار در کامپوننت‌های سرور پنل — خواندن کوکی نشست و
 * اعتبارسنجی آن (نبود/منقضی/مسدود = null). ضربان حضور (presencePulse)
 * این‌جا زده نمی‌شود؛ فقط مسیرهای API آن را ثبت می‌کنند.
 */
export async function getPanelUserServer(): Promise<{ id: string } | null> {
  try {
    const token = (await cookies()).get(USER_COOKIE)?.value;
    if (!token) return null;

    const session = await db.userSession.findUnique({
      where: { token },
      include: { user: { select: { id: true, status: true } } },
    });
    if (!session || session.expiresAt < new Date()) return null;
    if (session.user.status === "blocked") return null;

    return { id: session.user.id };
  } catch {
    return null;
  }
}
