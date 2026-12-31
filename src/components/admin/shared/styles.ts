/** کلاس‌های مشترک ظاهری پنل — گرادیانت‌ها از متغیرهای «مدیریت ظاهر» تغذیه می‌شوند */

/** دکمه‌ی اصلی با گرادیانت — رنگ‌ها از تنظیمات ظاهر (--grad-from/--grad-to) */
export const btnGradient =
  "border-0 bg-[image:linear-gradient(to_left,var(--grad-from,#2dd4bf),var(--grad-to,#059669))] font-black text-teal-950 shadow-lg shadow-teal-500/25 transition-all hover:shadow-xl hover:shadow-teal-500/35 hover:brightness-110";

/** کاشی گرادیانی برای آیکون‌ها — هماهنگ با رنگ اصلیِ تنظیمات ظاهر */
export const tileGradient =
  "bg-[image:linear-gradient(to_bottom_right,var(--grad-from,#2dd4bf),var(--grad-to,#059669))]";
