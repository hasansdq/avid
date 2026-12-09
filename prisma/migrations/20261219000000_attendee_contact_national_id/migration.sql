-- AlterTable
-- شماره تماس و کد ملی «فرد ثبت‌نام‌شونده» (شخص دیگر) — هر دو هنگام ثبت‌نام
-- الزامی و برای قاعده‌ی «هر شخص در هر دوره فقط یک بار» به‌کار می‌روند.
ALTER TABLE "Enrollment" ADD COLUMN "attendeePhone" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeNationalId" TEXT;

-- ایندکس‌های کمکی برای جست‌وجوی سریع تکراری‌ها به تفکیک دوره
CREATE INDEX "Enrollment_course_attendeeNationalId_idx" ON "Enrollment"("course", "attendeeNationalId");
CREATE INDEX "Enrollment_course_attendeePhone_idx" ON "Enrollment"("course", "attendeePhone");
