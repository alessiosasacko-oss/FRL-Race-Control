-- App-Design für alle: Standard, Festlegung und Spezial-Designs (Weihnachten …).
CREATE TABLE IF NOT EXISTS "AppLook" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "defaultDesign" VARCHAR(16) NOT NULL DEFAULT 'klassisch',
  "lockDesign" BOOLEAN NOT NULL DEFAULT false,
  "special" VARCHAR(24) NOT NULL DEFAULT 'NONE',
  "specialFrom" TIMESTAMP(3),
  "specialUntil" TIMESTAMP(3),
  "updatedByUserId" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AppLook_pkey" PRIMARY KEY ("id")
);
