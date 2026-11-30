import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

/** Season used for the penalty point account: the active, not archived one. */
export async function currentLicenseSeason(database: DatabaseClient = getPrismaClient()) {
  return database.season.findFirst({
    where: { active: true, archivedAt: null },
    orderBy: [{ startsOn: "desc" }],
    select: { id: true, name: true },
  });
}

/** Sum of published penalty points per driver in one season. */
export async function licensePointTotals(
  database: DatabaseClient,
  seasonId: number,
  driverIds: readonly number[],
): Promise<Map<number, number>> {
  if (driverIds.length === 0) return new Map();
  const rows = await database.raceResult.groupBy({
    by: ["driverId"],
    where: {
      driverId: { in: [...driverIds] },
      licensePoints: { gt: 0 },
      resultSession: {
        publicationStatus: "PUBLISHED",
        race: { seasonId },
      },
    },
    _sum: { licensePoints: true },
  });
  return new Map(rows.map((row) => [row.driverId, row._sum?.licensePoints ?? 0]));
}

export type LicenseEntry = {
  id: number;
  points: number;
  reason: string | null;
  raceId: number;
  raceName: string;
  round: number;
  leagueCode: string;
  session: string;
  date: string;
};

/** Penalty point account of one driver: total plus every published entry. */
export async function getDriverLicenseAccount(driverId: number, seasonId?: number) {
  const prisma = getPrismaClient();
  const season = seasonId
    ? await prisma.season.findUnique({ where: { id: seasonId }, select: { id: true, name: true } })
    : await currentLicenseSeason(prisma);
  if (!season) return { season: null, total: 0, entries: [] as LicenseEntry[] };
  const results = await prisma.raceResult.findMany({
    where: {
      driverId,
      licensePoints: { gt: 0 },
      resultSession: { publicationStatus: "PUBLISHED", race: { seasonId: season.id } },
    },
    orderBy: { resultSession: { race: { scheduledAt: "desc" } } },
    select: {
      id: true,
      licensePoints: true,
      notes: true,
      penaltyApplications: {
        where: { active: true, source: "MANUAL" },
        select: { reason: true },
        take: 1,
      },
      resultSession: {
        select: {
          session: true,
          league: { select: { code: true } },
          race: { select: { id: true, name: true, round: true, scheduledAt: true } },
        },
      },
    },
  });
  const entries: LicenseEntry[] = results.map((result) => ({
    id: result.id,
    points: result.licensePoints,
    reason: result.penaltyApplications[0]?.reason ?? null,
    raceId: result.resultSession.race.id,
    raceName: result.resultSession.race.name,
    round: result.resultSession.race.round,
    leagueCode: result.resultSession.league.code,
    session: result.resultSession.session,
    date: result.resultSession.race.scheduledAt.toISOString(),
  }));
  return {
    season,
    total: entries.reduce((sum, entry) => sum + entry.points, 0),
    entries,
  };
}
