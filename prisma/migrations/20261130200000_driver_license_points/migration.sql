-- Additive only: penalty points per race result (summed per driver and season).
ALTER TABLE "RaceResult"
  ADD COLUMN "licensePoints" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "RaceResult_licensePoints_check" CHECK ("licensePoints" BETWEEN 0 AND 20);
