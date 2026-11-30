-- Additive only: Discord league roles and the state of the automatic member sync.
ALTER TABLE "League" ADD COLUMN "discordRoleId" VARCHAR(32);

CREATE TABLE "DiscordMemberSync" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "summary" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordMemberSync_pkey" PRIMARY KEY ("id")
);
