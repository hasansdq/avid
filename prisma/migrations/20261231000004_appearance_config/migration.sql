-- مدیریت ظاهر: سند JSON پیکربندی ظاهر (رنگ‌ها/سایدبار/دکمه‌ها/فرم‌ها)
ALTER TABLE "SiteSettings" ADD COLUMN "appearanceConfig" TEXT NOT NULL DEFAULT '';
