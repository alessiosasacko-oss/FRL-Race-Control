-- Additive only: archive of past seasons for statistics (no link to finance, standings or Discord).
CREATE TABLE "ArchiveSeason" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "leagueCode" VARCHAR(12) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArchiveSeason_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArchiveRace" (
    "id" SERIAL NOT NULL,
    "seasonId" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArchiveRace_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArchiveResult" (
    "id" SERIAL NOT NULL,
    "raceId" INTEGER NOT NULL,
    "position" INTEGER,
    "status" VARCHAR(8) NOT NULL DEFAULT 'FIN',
    "driverName" VARCHAR(160) NOT NULL,
    "driverKey" VARCHAR(160) NOT NULL,
    "driverId" INTEGER,
    "teamName" VARCHAR(160),
    "pole" BOOLEAN NOT NULL DEFAULT false,
    "fastestLap" BOOLEAN NOT NULL DEFAULT false,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchiveResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArchiveSeason_name_leagueCode_key" ON "ArchiveSeason"("name", "leagueCode");
CREATE INDEX "ArchiveSeason_sortOrder_idx" ON "ArchiveSeason"("sortOrder");
CREATE UNIQUE INDEX "ArchiveRace_seasonId_round_key" ON "ArchiveRace"("seasonId", "round");
CREATE UNIQUE INDEX "ArchiveResult_raceId_driverKey_key" ON "ArchiveResult"("raceId", "driverKey");
CREATE INDEX "ArchiveResult_driverKey_idx" ON "ArchiveResult"("driverKey");
CREATE INDEX "ArchiveResult_driverId_idx" ON "ArchiveResult"("driverId");

ALTER TABLE "ArchiveRace" ADD CONSTRAINT "ArchiveRace_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "ArchiveSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArchiveResult" ADD CONSTRAINT "ArchiveResult_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "ArchiveRace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArchiveResult" ADD CONSTRAINT "ArchiveResult_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;
