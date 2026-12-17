ALTER TABLE "SiteSettings" ADD COLUMN "examUploadMaxMb" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "SiteSettings" ADD COLUMN "examUploadMaxFiles" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "Exam" ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ExamAnswerFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExamAnswerFile_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "ExamAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExamAnswerFile_attemptId_questionId_idx" ON "ExamAnswerFile"("attemptId", "questionId");
