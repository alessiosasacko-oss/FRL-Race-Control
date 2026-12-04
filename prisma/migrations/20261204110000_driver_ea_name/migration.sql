-- Additive only: EA / in-game name per driver, read from the Discord driver-number lists.
ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "eaName" VARCHAR(64);
