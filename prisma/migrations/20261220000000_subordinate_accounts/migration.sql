-- زیرمجموعه‌ها — حساب واقعی «شخص دیگر» + پیوند ثبت‌نام به او
-- (قاعده‌ی «هر کد ملی فقط یک بار در سیستم» و ورودِ شخص با شماره‌ی ثبت‌شده)

-- AlterTable
ALTER TABLE "User" ADD COLUMN "parentId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeUserId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "User_parentId_idx" ON "User"("parentId");
CREATE INDEX "Enrollment_attendeeUserId_idx" ON "Enrollment"("attendeeUserId");
