-- Additive only: when a season's FRL Wrapped was released to the drivers.
ALTER TABLE "Season" ADD COLUMN IF NOT EXISTS "wrappedPublishedAt" TIMESTAMP(3);
