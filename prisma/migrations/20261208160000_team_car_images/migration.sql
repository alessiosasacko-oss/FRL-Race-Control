-- Autobilder der Teams aus einem Discord-Kanal.
ALTER TABLE "TeamOrganization" ADD COLUMN IF NOT EXISTS "carImageUrl" TEXT;
ALTER TABLE "TeamOrganization" ADD COLUMN IF NOT EXISTS "carImageSourceId" VARCHAR(32);
ALTER TABLE "DiscordGuildSettings" ADD COLUMN IF NOT EXISTS "carImageChannelId" VARCHAR(32);
