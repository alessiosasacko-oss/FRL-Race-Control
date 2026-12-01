-- Additive only: sponsors, sponsor contracts per team and season, new finance booking types.
ALTER TYPE "FinanceTransactionType" ADD VALUE IF NOT EXISTS 'CONTRACT_TERMINATION';
ALTER TYPE "FinanceTransactionType" ADD VALUE IF NOT EXISTS 'SPONSOR_PAYMENT';

CREATE TYPE "SponsorTier" AS ENUM ('MAIN', 'SECONDARY');

CREATE TABLE "Sponsor" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "logoUrl" TEXT,
    "notes" VARCHAR(500),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sponsor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Sponsor_name_key" ON "Sponsor"("name");
CREATE INDEX "Sponsor_active_name_idx" ON "Sponsor"("active", "name");

CREATE TABLE "SponsorContract" (
    "id" SERIAL NOT NULL,
    "sponsorId" INTEGER NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "tier" "SponsorTier" NOT NULL DEFAULT 'SECONDARY',
    "conditions" JSONB NOT NULL DEFAULT '[]',
    "notes" VARCHAR(500),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorContract_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SponsorContract_sponsorId_organizationId_seasonId_key" ON "SponsorContract"("sponsorId", "organizationId", "seasonId");
CREATE INDEX "SponsorContract_seasonId_organizationId_active_idx" ON "SponsorContract"("seasonId", "organizationId", "active");
CREATE INDEX "SponsorContract_organizationId_idx" ON "SponsorContract"("organizationId");

ALTER TABLE "SponsorContract" ADD CONSTRAINT "SponsorContract_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "Sponsor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SponsorContract" ADD CONSTRAINT "SponsorContract_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "TeamOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SponsorContract" ADD CONSTRAINT "SponsorContract_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
