-- بنر تخفیف زمان‌دار — کمپین‌های بالای هدر سایت
-- (زمان‌بندی UTC قطعی از ورودی جلالی/تهران؛ پایان زمان کد تخفیف را منقضی می‌کند)

-- CreateTable
CREATE TABLE "PromoBanner" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "mobileTitle" TEXT NOT NULL DEFAULT '',
    "discountCodeId" TEXT,
    "linkUrl" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "desktopHeight" INTEGER NOT NULL DEFAULT 48,
    "mobileHeight" INTEGER NOT NULL DEFAULT 64,
    "desktopImageWidth" INTEGER NOT NULL DEFAULT 160,
    "bgColor" TEXT NOT NULL DEFAULT '#0b5138',
    "textColor" TEXT NOT NULL DEFAULT '#ffffff',
    "accentColor" TEXT NOT NULL DEFAULT '#ffd166',
    "timerColor" TEXT NOT NULL DEFAULT '#ffe9a8',
    "animation" BOOLEAN NOT NULL DEFAULT true,
    "fontKey" TEXT NOT NULL DEFAULT '',
    "titleSize" INTEGER NOT NULL DEFAULT 15,
    "descSize" INTEGER NOT NULL DEFAULT 12,
    "mobileTitleSize" INTEGER NOT NULL DEFAULT 13,
    "codeSize" INTEGER NOT NULL DEFAULT 13,
    "timerSize" INTEGER NOT NULL DEFAULT 13,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "pages" TEXT NOT NULL DEFAULT '["home","courses"]',
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PromoBanner_discountCodeId_fkey" FOREIGN KEY ("discountCodeId") REFERENCES "DiscountCode" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PromoBanner_published_idx" ON "PromoBanner"("published");

-- CreateIndex
CREATE INDEX "PromoBanner_endsAt_idx" ON "PromoBanner"("endsAt");

