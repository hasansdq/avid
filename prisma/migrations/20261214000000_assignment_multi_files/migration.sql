-- تکالیف چندفایلی — فهرست کامل پیوست‌های تکلیف و فایل‌های ارسال دانش‌آموز
-- در ستون filesJson (JSON آرایه‌ی [{"url","name"}]) نگه‌داری می‌شود؛
-- fileUrl/fileName به‌عنوان «اولین فایل» برای سازگاری باقی می‌مانند.

ALTER TABLE "Assignment" ADD COLUMN "filesJson" TEXT NOT NULL DEFAULT '';
ALTER TABLE "AssignmentSubmission" ADD COLUMN "filesJson" TEXT NOT NULL DEFAULT '';
