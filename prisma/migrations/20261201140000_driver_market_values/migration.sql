-- Additive only: market value per driver and the allowed range per league.
ALTER TABLE "Driver" ADD COLUMN "marketValueEuro" BIGINT;
ALTER TABLE "League" ADD COLUMN "marketValueMinEuro" BIGINT;
ALTER TABLE "League" ADD COLUMN "marketValueMaxEuro" BIGINT;
