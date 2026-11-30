-- Additive only: private setup library per team organization.
ALTER TABLE "TeamOrganization" ADD COLUMN "discordRoleId" VARCHAR(32);

CREATE TABLE "TeamSetup" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "trackId" INTEGER NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "sessionType" VARCHAR(16) NOT NULL DEFAULT 'RACE',
    "conditions" VARCHAR(16) NOT NULL DEFAULT 'DRY',
    "values" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "imagePaths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "videoLinks" JSONB NOT NULL DEFAULT '[]',
    "createdById" INTEGER,
    "updatedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamSetup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamSetup_sessionType_check" CHECK ("sessionType" IN ('RACE', 'QUALIFYING', 'ALL')),
    CONSTRAINT "TeamSetup_conditions_check" CHECK ("conditions" IN ('DRY', 'WET', 'MIXED'))
);

CREATE INDEX "TeamSetup_organizationId_trackId_updatedAt_idx" ON "TeamSetup"("organizationId", "trackId", "updatedAt");
CREATE INDEX "TeamSetup_trackId_idx" ON "TeamSetup"("trackId");
CREATE INDEX "TeamSetup_createdById_idx" ON "TeamSetup"("createdById");
CREATE INDEX "TeamSetup_updatedById_idx" ON "TeamSetup"("updatedById");

ALTER TABLE "TeamSetup" ADD CONSTRAINT "TeamSetup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "TeamOrganization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamSetup" ADD CONSTRAINT "TeamSetup_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamSetup" ADD CONSTRAINT "TeamSetup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeamSetup" ADD CONSTRAINT "TeamSetup_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
