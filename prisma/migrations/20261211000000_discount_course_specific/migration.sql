-- ————————————————————————————————————————————————————————————————
--  کد تخفیفِ اختصاصیِ یک دوره
--  مدیر می‌تواند هنگام ساخت/ویرایش کد تخفیف، یک دوره‌ی مشخص انتخاب
--  کند؛ آن کد فقط در فرم پیش‌ثبت‌نامِ «همان دوره» پذیرفته می‌شود و
--  برای بقیه‌ی دوره‌ها رد می‌شود (خالی = معتبر برای همه‌ی دوره‌ها).
--
--  ستون courseId روی DiscountCode با کلید خارجی → Course
--  (ON DELETE CASCADE: حذف دوره، کدهای اختصاصیِ همان دوره را هم
--  پاک می‌کند تا کدِ «مخصوص یک دوره» ناخواسته سراسری نشود).
--
--  ★ سازگار با SQLite — همان الگوی مهاجرت 20261201000000_teacher_role:
--    ۱) ستون courseId پیش از بازسازی افزوده می‌شود (دیتابیس‌هایی که
--       ستون را از «خودترمیمی بوت» گرفته‌اند حفظ می‌شوند؛ دیتابیس‌های
--       تازه ستون را همین‌جا می‌گیرند)؛ جمله با «duplicate column»
--       بی‌خطر رد می‌شود (سازوکار تحمل migrate.ts).
--    ۲) کلید خارجی روی جدولِ موجود با «بازسازی جدول» افزوده می‌شود —
--       ALTER TABLE … ADD CONSTRAINT در SQLite معتبر نیست
--       (PRAGMA foreign_keys=OFF → CREATE TABLE new_* → INSERT … SELECT →
--       DROP → RENAME → PRAGMA foreign_keys=ON).
-- ————————————————————————————————————————————————————————————————

-- ۱) ستون دوره‌ی اختصاصی — پیش از بازسازی (تحملِ duplicate column)
ALTER TABLE "DiscountCode" ADD COLUMN "courseId" TEXT;

-- ۲) بازسازی DiscountCode: افزودن DiscountCode_courseId_fkey → Course
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_DiscountCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "paymentType" TEXT NOT NULL DEFAULT 'both',
    "valueType" TEXT NOT NULL DEFAULT 'percent',
    "value" INTEGER NOT NULL DEFAULT 0,
    "maxUses" INTEGER NOT NULL DEFAULT 0,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "courseId" TEXT,
    CONSTRAINT "DiscountCode_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DiscountCode" ("id", "code", "paymentType", "valueType", "value", "maxUses", "usedCount", "expiresAt", "active", "note", "createdAt", "updatedAt", "courseId") SELECT "id", "code", "paymentType", "valueType", "value", "maxUses", "usedCount", "expiresAt", "active", "note", "createdAt", "updatedAt", "courseId" FROM "DiscountCode";
DROP TABLE "DiscountCode";
ALTER TABLE "new_DiscountCode" RENAME TO "DiscountCode";

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- ۳) ایندکس‌ها — پس از بازسازی (ایندکس‌های قدیمیِ هم‌نام با DROP جدول
--    برداشت شده‌اند؛ این‌جا روی جدولِ نو ساخته می‌شوند)
CREATE INDEX "DiscountCode_active_idx" ON "DiscountCode"("active");
CREATE INDEX "DiscountCode_courseId_idx" ON "DiscountCode"("courseId");
CREATE UNIQUE INDEX "DiscountCode_code_key" ON "DiscountCode"("code");
