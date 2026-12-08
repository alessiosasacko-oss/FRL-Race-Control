import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { driverStats, duel, type H2HDriverStats, type H2HDuel, type H2HResultRow } from "./compute";

export type H2HDriver = {
  id: number;
  name: string;
  number: number;
  imageUrl: string | null;
  team: { name: string; color: string } | null;
  league: { code: string } | null;
  standing: { position: number; points: number } | null;
  stats: H2HDriverStats;
  lastRace: { raceName: string; position: number | null; status: string; points: number } | null;
};

export type H2HData = { season: { id: number; name: string } | null; a: H2HDriver; b: H2HDriver; race: H2HDuel; quali: H2HDuel };

export type H2HOption = { id: number; name: string; number: number; leagueCode: string | null };

const driverSelect = {
  id: true, name: true, number: true, imageUrl: true,
  team: { select: { name: true, color: true, seasonId: true } },
  league: { select: { code: true, currentSeasonId: true } },
} as const;

/** Every active driver, for the "Gegner wählen" list. */
export async function getH2HOptions(): Promise<H2HOption[]> {
  const drivers = await getPrismaClient().driver.findMany({
    where: { active: true },
    orderBy: [{ league: { displayOrder: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, number: true, league: { select: { code: true } } },
  });
  return drivers.map((driver) => ({ id: driver.id, name: driver.name, number: driver.number, leagueCode: driver.league?.code ?? null }));
}

/** Default opponent: the driver right above in the standings (or right below for the leader). */
export async function defaultOpponentId(driverId: number): Promise<number | null> {
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { id: driverId }, select: { team: { select: { seasonId: true } }, league: { select: { id: true, currentSeasonId: true } } } });
  const seasonId = driver?.team?.seasonId ?? driver?.league?.currentSeasonId;
  const leagueId = driver?.league?.id;
  if (!seasonId || !leagueId) return null;
  const mine = await prisma.driverStanding.findFirst({ where: { driverId, championship: { seasonId, leagueId } }, select: { position: true, championshipId: true } });
  if (mine) {
    const neighbour = await prisma.driverStanding.findFirst({
      where: { championshipId: mine.championshipId, position: mine.position === 1 ? 2 : mine.position - 1 },
      select: { driverId: true },
    });
    if (neighbour) return neighbour.driverId;
  }
  const teammate = await prisma.driver.findFirst({ where: { id: { not: driverId }, active: true, league: { id: leagueId } }, orderBy: { name: "asc" }, select: { id: true } });
  return teammate?.id ?? null;
}

export async function getH2HData(aId: number, bId: number): Promise<H2HData | null> {
  const prisma = getPrismaClient();
  const [a, b] = await Promise.all([
    prisma.driver.findUnique({ where: { id: aId }, select: driverSelect }),
    prisma.driver.findUnique({ where: { id: bId }, select: driverSelect }),
  ]);
  if (!a || !b) return null;
  const seasonId = a.team?.seasonId ?? a.league?.currentSeasonId ?? b.team?.seasonId ?? b.league?.currentSeasonId ?? null;
  const [season, results, standings] = await Promise.all([
    seasonId ? prisma.season.findUnique({ where: { id: seasonId }, select: { id: true, name: true } }) : null,
    seasonId
      ? prisma.raceResult.findMany({
          where: { driverId: { in: [aId, bId] }, resultSession: { publicationStatus: "PUBLISHED", race: { seasonId } } },
          select: {
            driverId: true, position: true, finalPosition: true, status: true, racePoints: true, bonusPoints: true, fastestLap: true, polePosition: true,
            resultSession: { select: { session: true, race: { select: { id: true, name: true, round: true, scheduledAt: true } } } },
          },
        })
      : [],
    seasonId
      ? prisma.driverStanding.findMany({ where: { driverId: { in: [aId, bId] }, championship: { seasonId } }, select: { driverId: true, position: true, points: true } })
      : [],
  ]);

  const rowsFor = (driverId: number): H2HResultRow[] =>
    results
      .filter((result) => result.driverId === driverId)
      .map((result) => ({
        raceId: result.resultSession.race.id,
        raceName: result.resultSession.race.name,
        round: result.resultSession.race.round,
        session: result.resultSession.session,
        position: result.finalPosition ?? result.position,
        status: result.status,
        points: result.racePoints + result.bonusPoints,
        fastestLap: result.fastestLap,
        pole: result.polePosition,
      }));
  const rowsA = rowsFor(aId);
  const rowsB = rowsFor(bId);

  const build = (driver: typeof a, rows: H2HResultRow[]): H2HDriver => {
    const standing = standings.find((entry) => entry.driverId === driver.id);
    const last = rows.filter((row) => row.session === "RACE").sort((x, y) => y.round - x.round)[0];
    return {
      id: driver.id, name: driver.name, number: driver.number, imageUrl: driver.imageUrl,
      team: driver.team ? { name: driver.team.name, color: driver.team.color } : null,
      league: driver.league ? { code: driver.league.code } : null,
      standing: standing ? { position: standing.position, points: standing.points } : null,
      stats: driverStats(rows),
      lastRace: last ? { raceName: last.raceName, position: last.position, status: last.status, points: last.points } : null,
    };
  };

  return {
    season: season ?? null,
    a: build(a, rowsA),
    b: build(b, rowsB),
    race: duel(rowsA, rowsB, "RACE"),
    quali: duel(rowsA, rowsB, "QUALIFYING"),
  };
}
