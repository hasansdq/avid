-- ظرفیت سیستم‌های آموزشگاه برای هر دوره + چک‌باکس «در کلاس از لپتاپ
-- خودم استفاده می‌کنم» در فرم پیش‌ثبت‌نام.
-- تعداد سیستم‌ها (systemCapacity): وقتی مثلاً ۷ باشد، تنها ۷ کاربرِ
-- بدون لپ‌تاپ (bringsLaptop=false) می‌توانند ثبت‌نام کنند؛ پس از پر شدن،
-- ثبت‌نام فقط برای افرادی ممکن است که چک‌باکس لپ‌تاپ را تیک می‌زنند.
-- صفر یعنی بدون محدودیت (مثل بقیه‌ی ظرفیت‌ها).
ALTER TABLE "Course" ADD COLUMN "systemCapacity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Enrollment" ADD COLUMN "bringsLaptop" BOOLEAN NOT NULL DEFAULT false;
