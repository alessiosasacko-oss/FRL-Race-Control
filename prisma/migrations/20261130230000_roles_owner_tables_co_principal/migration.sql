-- New roles: Co-Inhaber, Tabellen, Co-Teamchef (labels only change for the existing ones).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'CO_OWNER';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'TABLE_EDITOR';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'CO_TEAM_PRINCIPAL';

-- Co-Teamchef per team and season.
ALTER TABLE "TeamOrganizationSeason" ADD COLUMN "coPrincipalUserId" INTEGER;
CREATE INDEX "TeamOrganizationSeason_coPrincipalUserId_idx" ON "TeamOrganizationSeason"("coPrincipalUserId");
ALTER TABLE "TeamOrganizationSeason" ADD CONSTRAINT "TeamOrganizationSeason_coPrincipalUserId_fkey" FOREIGN KEY ("coPrincipalUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
