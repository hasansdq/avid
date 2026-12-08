import { NextRequest, NextResponse } from "next/server";
import {
  ensureVisitorId,
  trackVisitorPresence,
  visitorCookieOptions,
} from "@/lib/stats";
import { getSessionUser } from "@/lib/user-auth";

/**
 * POST /api/stats/presence — ضربان حضور (کاربران آنلاین) از سمت بیکن.
 *
 * بیکن هر ~۵۰ ثانیه (و بلافاصله پس از هر لود صفحه) این مسیر را صدا
 * می‌زند تا «حضور» بازدیدکننده در ۵ دقیقه‌ی اخیر باقی بماند:
 *  • کاربر واردشده → ضربان با شناسه‌ی کاربر از طریق نشست (getSessionUser
 *    خودش ضربانِ throttled را می‌نویسد و lastSeenAt نشست را تازه می‌کند)
 *  • بازدیدکننده‌ی مهمان → ضربان با کلید «v:{کوکی بازدیدکننده}»
 *
 * پاسخ همیشه ۲۰۰ است — آمار هرگز جریان سایت را نمی‌شکند.
 */
export async function POST(req: NextRequest) {
  try {
    // کاربر واردشده؟ (ضربان نشست را خودِ getSessionUser می‌نویسد)
    const user = await getSessionUser(req).catch(() => null);
    if (!user) {
      const { visitorId, setCookie } = ensureVisitorId(req);
      await trackVisitorPresence(visitorId);
      const res = NextResponse.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } }
      );
      if (setCookie) visitorCookieOptions(res, visitorId);
      return res;
    }
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    // آمار هرگز تجربه‌ی سایت را نمی‌شکند
    console.error("stats presence error:", error);
    return NextResponse.json(
      { ok: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
