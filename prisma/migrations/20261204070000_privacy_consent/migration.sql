-- Additive only: stores when (and to which version) a user accepted the privacy policy.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "privacyAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "privacyVersion" VARCHAR(32);
