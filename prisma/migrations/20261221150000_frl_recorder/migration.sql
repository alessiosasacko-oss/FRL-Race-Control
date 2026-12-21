-- FRL Recorder: device keys and recorded game sessions.
CREATE TABLE IF NOT EXISTS "RecorderKey" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "tokenPrefix" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "RecorderKey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RecorderKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RecorderKey_tokenHash_key" ON "RecorderKey"("tokenHash");
CREATE INDEX IF NOT EXISTS "RecorderKey_userId_idx" ON "RecorderKey"("userId");
ALTER TABLE "RecorderKey" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "RecorderUpload" (
    "id" SERIAL NOT NULL,
    "keyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "sessionUid" VARCHAR(24) NOT NULL,
    "sessionType" INTEGER NOT NULL,
    "trackId" INTEGER NOT NULL,
    "packetFormat" INTEGER NOT NULL,
    "carCount" INTEGER NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "summary" JSONB NOT NULL,
    "bundle" JSONB NOT NULL,
    "recorderVersion" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RecorderUpload_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RecorderUpload_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "RecorderKey"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecorderUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RecorderUpload_keyId_sessionUid_sessionType_key" ON "RecorderUpload"("keyId", "sessionUid", "sessionType");
CREATE INDEX IF NOT EXISTS "RecorderUpload_createdAt_idx" ON "RecorderUpload"("createdAt");
CREATE INDEX IF NOT EXISTS "RecorderUpload_sessionUid_idx" ON "RecorderUpload"("sessionUid");
CREATE INDEX IF NOT EXISTS "RecorderUpload_userId_idx" ON "RecorderUpload"("userId");
ALTER TABLE "RecorderUpload" ENABLE ROW LEVEL SECURITY;
