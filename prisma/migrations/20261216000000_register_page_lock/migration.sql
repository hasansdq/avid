-- قفل صفحه‌ی ثبت‌نام در دوره‌ها (/register) — مدیریت از ماژول
-- «صفحه ثبت نام در دوره‌ها» در زیرمجموعه‌ی «مدیریت صفحات» پنل مدیر:
--  • registerLocked: وقتی فعال باشد، به جای فرم پیش‌ثبت‌نام پیام مدیر
--    (registerLockMessage) نمایش داده می‌شود.
--  • registerLockMessage: پیام قفل — پیش‌فرض «فعلا دوره جدیدی برای ثبت نام
--    وجود ندارد»؛ مدیر می‌تواند آن را از همان ماژول تغییر دهد.
ALTER TABLE "SiteSettings" ADD COLUMN "registerLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSettings" ADD COLUMN "registerLockMessage" TEXT NOT NULL DEFAULT 'فعلا دوره جدیدی برای ثبت نام وجود ندارد';
