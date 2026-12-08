-- Twitch-Anmeldung: Kanal über Twitch bestätigt.
ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "twitchVerifiedAt" TIMESTAMP(3);
