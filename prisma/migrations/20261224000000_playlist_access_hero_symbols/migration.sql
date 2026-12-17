-- اختصاص لیست پخش به دوره‌ها/کلاس‌ها (دسترسی ویدئوها به فراگیران)
-- + خاموش‌شدن پیش‌فرض انیمیشن «اتم ↔ اثر انگشت» در همه‌ی پلتفرم‌ها

-- CreateTable
CREATE TABLE "PlaylistCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "playlistId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlaylistCourse_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlaylistCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PlaylistClass" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "playlistId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlaylistClass_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlaylistClass_classId_fkey" FOREIGN KEY ("classId") REFERENCES "ClassRoom" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PlaylistCourse_courseId_idx" ON "PlaylistCourse"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "PlaylistCourse_playlistId_courseId_key" ON "PlaylistCourse"("playlistId", "courseId");

-- CreateIndex
CREATE INDEX "PlaylistClass_classId_idx" ON "PlaylistClass"("classId");

-- CreateIndex
CREATE UNIQUE INDEX "PlaylistClass_playlistId_classId_key" ON "PlaylistClass"("playlistId", "classId");


-- انیمیشن صحنه‌ی هیرو به‌صورت پیش‌فرض (و برای رکوردهای موجودِ مدیر) خاموش است
UPDATE "HeroAnimation" SET "mobile" = false, "tablet" = false, "desktop" = false WHERE "key" = 'scene';
