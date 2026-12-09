-- طرح اقساط بر پایه‌ی فاصله‌ی روزانه — تعداد و فاصله‌ی اقساط روی خود دوره
-- سررسید قسط k برای هر ثبت‌نام = روز ثبت‌نام + (k-1)×فاصله؛
-- قالب قدیمی «تاریخ سررسید ثابت» (CourseInstallment) کنار گذاشته شد.

-- AlterTable
ALTER TABLE "Course" ADD COLUMN "installmentCount" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Course" ADD COLUMN "installmentIntervalDays" INTEGER NOT NULL DEFAULT 30;

UPDATE "Course" SET "installmentCount" = COALESCE(
  (SELECT "installmentCount" FROM "PaymentSettings" WHERE "id" = 'main' AND "installmentCount" > 0), 3
);

-- Populate: دوره‌هایی که قالب اقساط قدیمی دارند → تعداد اقساط = تعداد ردیف‌های قالب
UPDATE "Course" SET "installmentCount" = (
  SELECT COUNT(*) FROM "CourseInstallment" WHERE "CourseInstallment"."courseId" = "Course"."id"
) WHERE EXISTS (
  SELECT 1 FROM "CourseInstallment" WHERE "CourseInstallment"."courseId" = "Course"."id"
);
