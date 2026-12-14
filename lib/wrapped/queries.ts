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
import { archiveWrappedKey, getArchiveWrappedSeason, listArchiveWrappedSeasons, loadArchiveWrappedData, parseArchiveWrappedKey } from "./archive";
import { computeSeasonWrapped, type SeasonWrapped } from "./season";

export type WrappedSeason = {
  /** App season id as text, or "a<number>" for a former season from the archive. */
  id: string;
  name: string;
  leagues: string[];
  publishedAt: Date | null;
  finished: boolean;
  source: "app" | "archive";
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

/** App seasons with published races and former seasons from the archive – newest first. */
export async function listWrappedSeasons(): Promise<WrappedSeason[]> {
  const [app, archive] = await Promise.all([listAppWrappedSeasons(), listArchiveWrappedSeasons().catch(() => [])]);
  return [
    ...app,
    ...archive.map((season) => ({ id: season.key, name: season.name, leagues: season.leagues, publishedAt: season.publishedAt, finished: season.finished, source: "archive" as const })),
  ];
}

async function listAppWrappedSeasons(): Promise<WrappedSeason[]> {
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
    id: String(season.id),
    source: "app" as const,
    name: season.name,
    leagues: (season.participatingLeagues.length > 0 ? season.participatingLeagues : [season.league]).map((league) =>
      leagueShortLabel(league.code),
    ),
    publishedAt: season.wrappedPublishedAt,
    finished: Boolean(season.archivedAt) || season.endsOn < today,
  }));
}

export async function getWrappedSeason(key: string): Promise<WrappedSeason | null> {
  return (await listWrappedSeasons()).find((season) => season.id === key) ?? null;
}

type SeasonData = { rows: WrappedRow[]; standings: WrappedStanding[]; userIds: Map<number, number | null> | null; penaltiesKnown: boolean };

/** Rows + standings of an app season or an archived season. */
async function loadSeasonData(key: string): Promise<SeasonData | null> {
  const archiveNumber = parseArchiveWrappedKey(key);
  if (archiveNumber !== null) {
    const season = await getArchiveWrappedSeason(archiveNumber);
    return season ? { ...(await loadArchiveWrappedData(season)), penaltiesKnown: false } : null;
  }
  const seasonId = Number(key);
  if (!Number.isInteger(seasonId) || seasonId <= 0) return null;
  const [rows, standings] = await Promise.all([loadSeasonRows(seasonId), loadSeasonStandings(seasonId)]);
  return { rows, standings, userIds: null, penaltiesKnown: true };
}

/** The whole season (all leagues) in numbers. */
export async function getSeasonWrapped(key: string): Promise<SeasonWrapped | null> {
  const data = await loadSeasonData(key);
  return data ? computeSeasonWrapped(data.rows, data.standings) : null;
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

export async function getDriverWrapped(key: string, driverId: number): Promise<DriverWrapped | null> {
  const data = await loadSeasonData(key);
  return data ? computeDriverWrapped(data.rows, driverId, data.standings, { penaltiesKnown: data.penaltiesKnown }) : null;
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
export async function listSeasonWrappedDrivers(key: string): Promise<WrappedDriverSummary[]> {
  const data = await loadSeasonData(key);
  if (!data) return [];
  const { rows, standings } = data;
  const ids = wrappedDriverIds(rows);
  const userByDriver =
    data.userIds ??
    new Map(
      (await getPrismaClient().driver.findMany({ where: { id: { in: ids.filter((id) => id > 0) } }, select: { id: true, userId: true } })).map((driver) => [driver.id, driver.userId]),
    );
  return ids
    .map((driverId) => computeDriverWrapped(rows, driverId, standings, { penaltiesKnown: data.penaltiesKnown }))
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

/** Published Wrapped seasons this user drove in (newest first) – app seasons and archived seasons. */
export async function listMyPublishedWrapped(userId: number): Promise<Array<{ seasonId: string; seasonName: string; driverId: number }>> {
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } });
  if (!driver) return [];
  const archived: Array<{ name: string; sortOrder: number }> = await prisma.archiveSeason
    .findMany({
      where: { wrappedPublishedAt: { not: null }, races: { some: { results: { some: { driverId: driver.id } } } } },
      orderBy: { sortOrder: "desc" },
      select: { name: true, sortOrder: true },
    })
    .catch(() => []);
  const archiveEntries = [...new Map(archived.map((season) => [season.sortOrder, season])).values()].map((season) => ({
    seasonId: archiveWrappedKey(season.sortOrder),
    seasonName: season.name,
    driverId: driver.id,
  }));
  const seasons = await prisma.season.findMany({
    where: {
      wrappedPublishedAt: { not: null },
      races: { some: { resultSessions: { some: { ...publishedRace, results: { some: { driverId: driver.id } } } } } },
    },
    orderBy: [{ startsOn: "desc" }, { id: "desc" }],
    select: { id: true, name: true },
  });
  const entries = [...seasons.map((season) => ({ seasonId: String(season.id), seasonName: season.name, driverId: driver.id })), ...archiveEntries];
  // Plus seasons released for this driver alone.
  const released = (await listDriverWrappedReleases(driver.id)).filter((key) => !entries.some((entry) => entry.seasonId === key));
  if (released.length) {
    const all = await listWrappedSeasons();
    for (const season of all) {
      if (released.includes(season.id)) entries.push({ seasonId: season.id, seasonName: season.name, driverId: driver.id });
    }
  }
  return entries;
}

/** Driver ids released one by one for a season (empty until the table exists). */
export async function listWrappedReleases(key: string): Promise<Set<number>> {
  const rows: Array<{ driverId: number }> = await getPrismaClient()
    .wrappedRelease.findMany({ where: { seasonKey: key }, select: { driverId: true } })
    .catch(() => []);
  return new Set(rows.map((row) => row.driverId));
}

/** Season keys released individually for this driver. */
export async function listDriverWrappedReleases(driverId: number): Promise<string[]> {
  const rows: Array<{ seasonKey: string }> = await getPrismaClient()
    .wrappedRelease.findMany({ where: { driverId }, select: { seasonKey: true } })
    .catch(() => []);
  return rows.map((row) => row.seasonKey);
}

export async function isWrappedReleasedFor(key: string, driverId: number): Promise<boolean> {
  return (await listDriverWrappedReleases(driverId)).includes(key);
}

export async function driverIdForUser(userId: number): Promise<number | null> {
  const driver = await getPrismaClient().driver.findUnique({ where: { userId }, select: { id: true } });
  return driver?.id ?? null;
}
