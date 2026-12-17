ALTER TABLE "PromoBanner" ADD COLUMN "dismissible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PromoBanner" ADD COLUMN "collapseOnScroll" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PromoBanner" ADD COLUMN "scrollThreshold" INTEGER NOT NULL DEFAULT 80;
ALTER TABLE "PromoBanner" ADD COLUMN "secondsMode" TEXT NOT NULL DEFAULT 'always';
ALTER TABLE "PromoBanner" ADD COLUMN "animationStyle" TEXT NOT NULL DEFAULT 'confetti';
ALTER TABLE "PromoBanner" ADD COLUMN "animationIntensity" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "PromoBanner" ADD COLUMN "imagePosition" TEXT NOT NULL DEFAULT 'center';
