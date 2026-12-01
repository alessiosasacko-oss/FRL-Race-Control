-- Additive only: sponsors carry their own tier and goals; the team is assigned later.
ALTER TABLE "Sponsor" ADD COLUMN "tier" "SponsorTier" NOT NULL DEFAULT 'SECONDARY';
ALTER TABLE "Sponsor" ADD COLUMN "conditions" JSONB NOT NULL DEFAULT '[]';
