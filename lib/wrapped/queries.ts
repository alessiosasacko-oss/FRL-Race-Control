import "server-only";

import { ResultPublicationStatus, ResultSession, ResultStatus } from "@/generated/prisma/client";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import {
  computeDriverWrapped,
  wrappedDriverIds,
  type DriverWrapped,
  type WrappedRow,
  type WrappedSession,
  type WrappedStanding,
  type WrappedStatus,
} from "./compute";

export type WrappedSeason = {
  id: number;
  name: string;
  leagues: string[];
  publishedAt: Date | null;
  finished: boolean;
};

function wrappedStatus(status: ResultStatus): WrappedStatus {
  if (status === ResultStatus.DNS) return "DNS";
  if (status === ResultStatus.DSQ) return "DSQ";
  if (status === ResultStatus.DNF || status === ResultStatus.RETIRED) return "DNF";
  return "FIN";
}

const publishedRace = {
  publicationStatus: ResultPublicationStatus.PUBLISHED,
  session: ResultSession.RACE,
} as const;

/** App seasons with at least one published race – the seasons a Wrapped can exist for. */
export async function listWrappedSeasons(): Promise<WrappedSeason[]> {
  const seasons = await getPrismaClient().season.findMany({
    where: { races: { some: { resultSessions: { some: publishedRace } } } },
    orderBy: [{ startsOn: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      endsOn: true,
      archivedAt: true,
      wrappedPublishedAt: true,
      league: { select: { code: true } },
      participatingLeagues: { select: { code: true }, orderBy: { code: "asc" } },
    },
  });
  const today = new Date();
  return seasons.map((season) => ({
    id: season.id,
    name: season.name,
    leagues: (season.participatingLeagues.length > 0 ? season.participatingLeagues : [season.league]).map((league) =>
      leagueShortLabel(league.code),
    ),
    publishedAt: season.wrappedPublishedAt,
    finished: Boolean(season.archivedAt) || season.endsOn < today,
  }));
}

export async function getWrappedSeason(seasonId: number): Promise<WrappedSeason | null> {
  return (await listWrappedSeasons()).find((season) => season.id === seasonId) ?? null;
}

async function loadSeasonRows(seasonId: number): Promise<WrappedRow[]> {
  const results = await getPrismaClient().raceResult.findMany({
    where: {
      resultSession: {
        publicationStatus: ResultPublicationStatus.PUBLISHED,
        session: { in: [ResultSession.RACE, ResultSession.SPRINT, ResultSession.QUALIFYING] },
        race: { seasonId },
      },
    },
    select: {
      driverId: true,
      position: true,
      finalPosition: true,
      startingPosition: true,
      baseStatus: true,
      fastestLap: true,
      polePosition: true,
      racePoints: true,
      bonusPoints: true,
      penaltySeconds: true,
      licensePoints: true,
      driver: { select: { name: true } },
      representedTeam: { select: { id: true, name: true, color: true, organization: { select: { name: true } } } },
      resultSession: {
        select: {
          session: true,
          league: { select: { code: true } },
          race: { select: { id: true, round: true, name: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true } },
        },
      },
    },
  });

  return results.map((result) => {
    const session = result.resultSession;
    const track = publicRaceTrack(session.race);
    return {
      raceId: session.race.id,
      round: session.race.round,
      raceName: track.name,
      countryCode: track.countryCode,
      leagueCode: leagueShortLabel(session.league.code),
      session: session.session as WrappedSession,
      driverId: result.driverId,
      driverName: result.driver.name,
      teamId: result.representedTeam.id,
      teamName: result.representedTeam.organization?.name ?? result.representedTeam.name,
      teamColor: result.representedTeam.color,
      position: result.finalPosition ?? result.position,
      startingPosition: result.startingPosition,
      status: wrappedStatus(result.baseStatus),
      fastestLap: result.fastestLap,
      pole: result.polePosition,
      points: result.racePoints + result.bonusPoints,
      penaltySeconds: result.penaltySeconds,
      licensePoints: result.licensePoints,
    };
  });
}

async function loadSeasonStandings(seasonId: number): Promise<WrappedStanding[]> {
  const championships = await getPrismaClient().championship.findMany({
    where: { seasonId },
    select: {
      league: { select: { code: true } },
      driverStandings: { select: { driverId: true, position: true, points: true } },
    },
  });
  return championships.flatMap((championship) =>
    championship.driverStandings.map((standing) => ({ ...standing, leagueCode: leagueShortLabel(championship.league.code) })),
  );
}

export async function getDriverWrapped(seasonId: number, driverId: number): Promise<DriverWrapped | null> {
  const [rows, standings] = await Promise.all([loadSeasonRows(seasonId), loadSeasonStandings(seasonId)]);
  return computeDriverWrapped(rows, driverId, standings);
}

export type WrappedDriverSummary = {
  driverId: number;
  name: string;
  league: string;
  team: string;
  standing: number | null;
  userId: number | null;
};

/** Everyone who drove in the season – for the staff preview list and the notifications. */
export async function listSeasonWrappedDrivers(seasonId: number): Promise<WrappedDriverSummary[]> {
  const [rows, standings] = await Promise.all([loadSeasonRows(seasonId), loadSeasonStandings(seasonId)]);
  const ids = wrappedDriverIds(rows);
  const users = await getPrismaClient().driver.findMany({
    where: { id: { in: ids } },
    select: { id: true, userId: true },
  });
  const userByDriver = new Map(users.map((driver) => [driver.id, driver.userId]));
  return ids
    .map((driverId) => computeDriverWrapped(rows, driverId, standings))
    .filter((wrapped): wrapped is DriverWrapped => wrapped !== null)
    .map((wrapped) => ({
      driverId: wrapped.driverId,
      name: wrapped.driverName,
      league: wrapped.league,
      team: wrapped.team.name,
      standing: wrapped.standing?.position ?? null,
      userId: userByDriver.get(wrapped.driverId) ?? null,
    }))
    .sort((a, b) => a.league.localeCompare(b.league, "de", { numeric: true }) || (a.standing ?? 999) - (b.standing ?? 999) || a.name.localeCompare(b.name, "de"));
}

/** Published Wrapped seasons this user drove in (newest first). */
export async function listMyPublishedWrapped(userId: number): Promise<Array<{ seasonId: number; seasonName: string; driverId: number }>> {
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } });
  if (!driver) return [];
  const seasons = await prisma.season.findMany({
    where: {
      wrappedPublishedAt: { not: null },
      races: { some: { resultSessions: { some: { ...publishedRace, results: { some: { driverId: driver.id } } } } } },
    },
    orderBy: [{ startsOn: "desc" }, { id: "desc" }],
    select: { id: true, name: true },
  });
  return seasons.map((season) => ({ seasonId: season.id, seasonName: season.name, driverId: driver.id }));
}

export async function driverIdForUser(userId: number): Promise<number | null> {
  const driver = await getPrismaClient().driver.findUnique({ where: { userId }, select: { id: true } });
  return driver?.id ?? null;
}
