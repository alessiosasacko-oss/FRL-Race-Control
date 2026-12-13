CREATE TABLE IF NOT EXISTS "ArchiveFinanceRecord" (
    "id" SERIAL NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "recordDate" DATE,
    "teamName" VARCHAR(80),
    "leagueCode" VARCHAR(12),
    "driverName" VARCHAR(160),
    "title" VARCHAR(200) NOT NULL DEFAULT '',
    "amountEuro" BIGINT,
    "detail" VARCHAR(500),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArchiveFinanceRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ArchiveFinanceRecord_seasonNumber_kind_sortOrder_idx" ON "ArchiveFinanceRecord"("seasonNumber", "kind", "sortOrder");
