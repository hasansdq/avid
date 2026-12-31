-- صدور دسته‌جمعی گواهینامه + مدیریت ساخت‌یافته‌ی گروه‌ها
ALTER TABLE "Certificate" ADD COLUMN "nationalId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Certificate" ADD COLUMN "holderName" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Certificate_nationalId_idx" ON "Certificate"("nationalId");

ALTER TABLE "CourseGroup" ADD COLUMN "startDate" DATETIME;
ALTER TABLE "CourseGroup" ADD COLUMN "daysOfWeek" TEXT NOT NULL DEFAULT '';
ALTER TABLE "CourseGroup" ADD COLUMN "time" TEXT NOT NULL DEFAULT '';
