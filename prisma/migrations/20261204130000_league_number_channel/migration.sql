-- Additive only: Discord channel that holds a league's driver-number list.
ALTER TABLE "League" ADD COLUMN IF NOT EXISTS "discordNumberChannelId" VARCHAR(32);
