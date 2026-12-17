-- تمرین‌ها (دسته‌بندی + تمرین با پیوست‌های چندگانه) و اختصاص دسته‌ها به دوره‌ها
-- + پیوند دسته‌های نمونه‌سؤال به دوره‌ها (نمای «نمونه سوالات»ی هر دوره در پنل کاربر)

-- CreateTable
CREATE TABLE "ExerciseCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ExerciseCategoryCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExerciseCategoryCourse_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExerciseCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExerciseCategoryCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Exercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "categoryId" TEXT NOT NULL,
    "filesJson" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exercise_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExerciseCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SampleCategoryCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SampleCategoryCourse_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "SampleQuestionCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SampleCategoryCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ExerciseCategory_published_idx" ON "ExerciseCategory"("published");

-- CreateIndex
CREATE INDEX "ExerciseCategoryCourse_courseId_idx" ON "ExerciseCategoryCourse"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "ExerciseCategoryCourse_categoryId_courseId_key" ON "ExerciseCategoryCourse"("categoryId", "courseId");

-- CreateIndex
CREATE INDEX "Exercise_categoryId_idx" ON "Exercise"("categoryId");

-- CreateIndex
CREATE INDEX "Exercise_status_idx" ON "Exercise"("status");

-- CreateIndex
CREATE INDEX "SampleCategoryCourse_courseId_idx" ON "SampleCategoryCourse"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "SampleCategoryCourse_categoryId_courseId_key" ON "SampleCategoryCourse"("categoryId", "courseId");

