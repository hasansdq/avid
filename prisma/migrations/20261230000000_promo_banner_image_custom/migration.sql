-- شخصی‌سازی کامل باکس تصویر بنر تخفیف:
--  • ارتفاع مستقل باکس تصویر دسکتاپ (قبلاً برابر ارتفاع بنر منهای ۱۲ بود)
--  • باکس تصویر موبایل (پیش‌فرض ۰ = بدون تصویر در موبایل — همان رفتار قبلی)
--  • نحوه‌ی جا شدن تصویر (cover/contain/fill) و بزرگ‌نمایی (درصد)
-- غیرمخرب: همه‌ی ستون‌ها با پیش‌فرض؛ ارتفاع تصویر ردیف‌های موجود بر اساس
-- رفتار قبلی (desktopHeight - 12) پر می‌شود تا ظاهر کنونی حفظ شود.
ALTER TABLE "PromoBanner" ADD COLUMN "desktopImageHeight" INTEGER NOT NULL DEFAULT 40;
ALTER TABLE "PromoBanner" ADD COLUMN "mobileImageWidth" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PromoBanner" ADD COLUMN "mobileImageHeight" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PromoBanner" ADD COLUMN "imageFit" TEXT NOT NULL DEFAULT 'cover';
ALTER TABLE "PromoBanner" ADD COLUMN "imageScale" INTEGER NOT NULL DEFAULT 100;

-- حفظ ظاهر کمپین‌های موجود: ارتفاع مؤثر قبلی تصویر = desktopHeight - 12
UPDATE "PromoBanner" SET "desktopImageHeight" = MAX(24, "desktopHeight" - 12);
