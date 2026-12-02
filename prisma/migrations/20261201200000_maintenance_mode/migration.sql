-- Additive only: maintenance switch with its own title, text and background (single row, id = 1).
CREATE TABLE "MaintenanceMode" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "title" VARCHAR(120),
    "message" VARCHAR(1000),
    "backgroundUrl" TEXT,
    "startedAt" TIMESTAMP(3),
    "updatedByUserId" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceMode_pkey" PRIMARY KEY ("id")
);
