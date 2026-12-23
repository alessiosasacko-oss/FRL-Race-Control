-- Joker in der Gesamt-Team-WM: Punkte eines Teams an einem Wochenende zählen doppelt.
CREATE TABLE IF NOT EXISTS "GlobalTeamJoker" (
    "id" SERIAL NOT NULL,
    "raceId" INTEGER NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GlobalTeamJoker_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GlobalTeamJoker_raceId_organizationId_key" ON "GlobalTeamJoker"("raceId", "organizationId");
CREATE INDEX IF NOT EXISTS "GlobalTeamJoker_organizationId_idx" ON "GlobalTeamJoker"("organizationId");
DO $$ BEGIN
  ALTER TABLE "GlobalTeamJoker" ADD CONSTRAINT "GlobalTeamJoker_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "GlobalTeamJoker" ADD CONSTRAINT "GlobalTeamJoker_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "TeamOrganization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
