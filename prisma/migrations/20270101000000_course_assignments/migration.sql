-- تکلیف دوره‌ای: classId اختیاری می‌شود و courseId/groupId (هدف دوره/گروه) افزوده می‌شود.
-- SQLite برای «اختیاری‌کردن ستون» جدول را بازسازی می‌کند (copy → drop → rename).
BEGIN IMMEDIATE;
CREATE TEMP TABLE "avid_saved_submissions" AS SELECT * FROM "AssignmentSubmission";
CREATE TABLE "new_Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classId" TEXT,
    "courseId" TEXT,
    "groupId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "dueDate" DATETIME,
    "fileUrl" TEXT NOT NULL DEFAULT '',
    "fileName" TEXT NOT NULL DEFAULT '',
    "filesJson" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assignment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "ClassRoom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "new_Assignment" ("id", "classId", "title", "description", "dueDate", "fileUrl", "fileName", "filesJson", "createdAt", "updatedAt")
SELECT "id", "classId", "title", "description", "dueDate", "fileUrl", "fileName", "filesJson", "createdAt", "updatedAt" FROM "Assignment";

DROP TABLE "Assignment";

ALTER TABLE "new_Assignment" RENAME TO "Assignment";

CREATE INDEX "Assignment_classId_idx" ON "Assignment"("classId");

CREATE INDEX "Assignment_courseId_idx" ON "Assignment"("courseId");

INSERT INTO "AssignmentSubmission" SELECT s.* FROM "avid_saved_submissions" s WHERE NOT EXISTS (SELECT 1 FROM "AssignmentSubmission" a WHERE a.id=s.id);
DROP TABLE "avid_saved_submissions";
COMMIT;
