CREATE TABLE IF NOT EXISTS "WrappedRelease" (
    "id" SERIAL NOT NULL,
    "seasonKey" VARCHAR(16) NOT NULL,
    "driverId" INTEGER NOT NULL,
    "publishedById" INTEGER,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WrappedRelease_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WrappedRelease_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "WrappedRelease_seasonKey_driverId_key" ON "WrappedRelease"("seasonKey", "driverId");
CREATE INDEX IF NOT EXISTS "WrappedRelease_driverId_idx" ON "WrappedRelease"("driverId");
ALTER TABLE "WrappedRelease" ENABLE ROW LEVEL SECURITY;
