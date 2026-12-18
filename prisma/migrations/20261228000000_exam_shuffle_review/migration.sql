-- تنظیمات برگزاری آزمون: ترتیب تصادفی سوالات/گزینه‌ها و نمایش نتیجه‌ی مرور
ALTER TABLE "Exam" ADD COLUMN "shuffleQuestions" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Exam" ADD COLUMN "shuffleOptions" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Exam" ADD COLUMN "showReviewResult" BOOLEAN NOT NULL DEFAULT true;
