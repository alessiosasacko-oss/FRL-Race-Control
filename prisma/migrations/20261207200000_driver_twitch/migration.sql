-- Twitch channel per driver for the live/onboard page.
ALTER TABLE "Driver" ADD COLUMN IF NOT EXISTS "twitchLogin" VARCHAR(25);
