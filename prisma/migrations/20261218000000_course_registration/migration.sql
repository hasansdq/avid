-- AlterTable
ALTER TABLE "User" ADD COLUMN "birthDate" TEXT;
ALTER TABLE "User" ADD COLUMN "gender" TEXT;

-- CreateTable
CREATE TABLE "MobileNavItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slot" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "href" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'House',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

ALTER TABLE "Course" ADD COLUMN "ageMin" INTEGER;
ALTER TABLE "Course" ADD COLUMN "ageMax" INTEGER;
ALTER TABLE "Course" ADD COLUMN "gender" TEXT NOT NULL DEFAULT 'mixed';
ALTER TABLE "Course" ADD COLUMN "startDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Course" ADD COLUMN "prerequisites" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Enrollment" ADD COLUMN "registrantType" TEXT NOT NULL DEFAULT 'self';
ALTER TABLE "Enrollment" ADD COLUMN "attendeeFirstName" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeLastName" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeGender" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeBirthDate" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeAge" INTEGER;
ALTER TABLE "Enrollment" ADD COLUMN "attendeeRelation" TEXT;

CREATE UNIQUE INDEX "MobileNavItem_slot_key" ON "MobileNavItem"("slot");
