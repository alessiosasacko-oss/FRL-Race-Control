-- Punktabzug / Korrektur nur in der Gesamt-Team-WM.
CREATE TABLE IF NOT EXISTS "GlobalTeamAdjustment" (
    "id" SERIAL NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "points" DOUBLE PRECISION NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GlobalTeamAdjustment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "GlobalTeamAdjustment_seasonId_organizationId_idx" ON "GlobalTeamAdjustment"("seasonId", "organizationId");
DO $$ BEGIN
  ALTER TABLE "GlobalTeamAdjustment" ADD CONSTRAINT "GlobalTeamAdjustment_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "GlobalTeamAdjustment" ADD CONSTRAINT "GlobalTeamAdjustment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "TeamOrganization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
