-- Additive migration: leave the current website settings and all existing values intact.
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoDesktop" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoMobile" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoPoster" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoOverlayColor" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSettings" ADD COLUMN "heroVideoOverlayOpacity" INTEGER NOT NULL DEFAULT 55;
