CREATE TABLE "ExamCourseLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "groupId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExamCourseLink_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamCourseLink_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExamCourseLink_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ExamCourseLink_examId_idx" ON "ExamCourseLink"("examId");
CREATE INDEX "ExamCourseLink_courseId_idx" ON "ExamCourseLink"("courseId");
CREATE INDEX "ExamCourseLink_groupId_idx" ON "ExamCourseLink"("groupId");
CREATE UNIQUE INDEX "ExamCourseLink_examId_courseId_groupId_key" ON "ExamCourseLink"("examId", "courseId", "groupId");

ALTER TABLE "ExamAttempt" ADD COLUMN "examSnapshot" TEXT;
