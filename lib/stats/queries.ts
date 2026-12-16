import "server-only";

import { unstable_cache } from "next/cache";
import { ResultPublicationStatus, ResultSession, ResultStatus } from "@/generated/prisma/client";
import { archiveSeasonOrder } from "@/lib/archive/rows";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { getPrismaClient } from "@/lib/db/prisma";
import type { LiveChampionship, StatsEntry } from "./aggregate";
import { STATS_CACHE_TAG } from "./cache";
import { compactStats, expandStats } from "./compact";

/** Live seasons without a number in their name are sorted after all archived seasons. */
const LIVE_SEASON_FALLBACK_ORDER = 1000;

function liveStatus(status: ResultStatus): string {
  if (status === ResultStatus.DNS) return "DNS";
  if (status === ResultStatus.DSQ) return "DSQ";
  if (status === ResultStatus.DNF || status === ResultStatus.RETIRED) return "DNF";
  return "FIN";
}

/** Every result that counts for the statistics: archive (past seasons) + published live results. Straight from the database. */
export async function loadStatsEntriesFresh(): Promise<StatsEntry[]> {
  const prisma = getPrismaClient();
  const [archive, live] = await Promise.all([
    prisma.archiveResult.findMany({
      select: {
        position: true,
        status: true,
        driverName: true,
        driverKey: true,
        driverId: true,
        teamName: true,
        countryCode: true,
        pole: true,
        fastestLap: true,
        points: true,
        driver: { select: { name: true, countryCode: true } },
        race: { select: { id: true, season: { select: { name: true, leagueCode: true, sortOrder: true } } } },
      },
    }),
    prisma.raceResult.findMany({
      where: {
        resultSession: {
          publicationStatus: ResultPublicationStatus.PUBLISHED,
          session: { in: [ResultSession.RACE, ResultSession.SPRINT, ResultSession.QUALIFYING] },
        },
      },
      select: {
        driverId: true,
        position: true,
        finalPosition: true,
        baseStatus: true,
        fastestLap: true,
        racePoints: true,
        bonusPoints: true,
        driver: { select: { name: true, countryCode: true } },
        representedTeam: { select: { name: true, organization: { select: { name: true } } } },
        resultSession: {
          select: {
            session: true,
            raceId: true,
            league: { select: { code: true } },
            race: { select: { season: { select: { name: true } } } },
          },
        },
      },
    }),
  ]);

  const entries: StatsEntry[] = [];
  for (const result of archive) {
    const base = {
      driverKey: result.driverId ? `d:${result.driverId}` : `n:${result.driverKey}`,
      driverId: result.driverId,
      driverName: result.driver?.name ?? result.driverName,
      league: result.race.season.leagueCode,
      season: result.race.season.name,
      seasonOrder: result.race.season.sortOrder,
      raceKey: `a:${result.race.id}`,
      team: result.teamName,
      countryCode: result.driver?.countryCode ?? result.countryCode ?? null,
    };
    entries.push({ ...base, kind: "race", position: result.position, status: result.status, fastestLap: result.fastestLap, points: result.points });
    if (result.pole) entries.push({ ...base, kind: "pole", position: 1, status: "FIN", fastestLap: false, points: 0 });
  }

  for (const result of live) {
    const session = result.resultSession;
    const seasonName = session.race.season.name;
    const position = result.finalPosition ?? result.position;
    const status = liveStatus(result.baseStatus);
    const base = {
      driverKey: `d:${result.driverId}`,
      driverId: result.driverId,
      driverName: result.driver.name,
      league: leagueShortLabel(session.league.code),
      season: seasonName,
      seasonOrder: archiveSeasonOrder(seasonName) || LIVE_SEASON_FALLBACK_ORDER,
      raceKey: `l:${session.raceId}:${session.league.code}`,
      team: result.representedTeam.organization?.name ?? result.representedTeam.name,
      countryCode: result.driver.countryCode,
    };
    if (session.session === ResultSession.QUALIFYING) {
      if (position === 1 && status !== "DNS" && status !== "DSQ") entries.push({ ...base, kind: "pole", position: 1, status: "FIN", fastestLap: false, points: 0 });
      continue;
    }
    entries.push({
      ...base,
      kind: session.session === ResultSession.SPRINT ? "sprint" : "race",
      position,
      status,
      fastestLap: result.fastestLap,
      points: result.racePoints + result.bonusPoints,
    });
  }
  return entries;
}

// Thousands of rows – loaded once and shared by every visit. Saving, deleting or recalculating
// results and every archive change refresh it (refreshStatsCache); at the latest after 5 minutes.
const cachedStatsEntries = unstable_cache(async () => compactStats(await loadStatsEntriesFresh()), ["stats-entries-v1"], {
  tags: [STATS_CACHE_TAG],
  revalidate: 300,
});

/** Every result that counts for the statistics (cached). */
export async function loadStatsEntries(): Promise<StatsEntry[]> {
  return expandStats(await cachedStatsEntries());
}

export type StatsFilterOptions = {
  leagues: string[];
  seasons: { name: string; order: number }[];
};

export function statsFilterOptions(entries: readonly StatsEntry[]): StatsFilterOptions {
  const seasons = new Map<string, number>();
  for (const entry of entries) seasons.set(entry.season, Math.min(seasons.get(entry.season) ?? Infinity, entry.seasonOrder));
  return {
    leagues: [...new Set(entries.map((entry) => entry.league))].sort((a, b) => a.localeCompare(b, "de", { numeric: true })),
    seasons: [...seasons.entries()].map(([name, order]) => ({ name, order })).sort((a, b) => b.order - a.order || b.name.localeCompare(a.name, "de")),
  };
}

/** Saved driver and team (TCWM) standings of every app season and league. */
export async function loadLiveChampionships(): Promise<LiveChampionship[]> {
  const championships = await getPrismaClient().championship.findMany({
    select: {
      league: { select: { code: true } },
      season: { select: { name: true, archivedAt: true, endsOn: true } },
      driverStandings: {
        orderBy: { position: "asc" },
        select: { position: true, points: true, driverId: true, driver: { select: { name: true, countryCode: true } } },
      },
      teamStandings: {
        orderBy: { position: "asc" },
        select: { position: true, points: true, teamId: true, team: { select: { name: true, organization: { select: { name: true } } } } },
      },
    },
  });
  const today = new Date();
  return championships.map((championship) => ({
    season: championship.season.name,
    seasonOrder: archiveSeasonOrder(championship.season.name) || LIVE_SEASON_FALLBACK_ORDER,
    league: leagueShortLabel(championship.league.code),
    // A season counts as decided once it is archived or its last day has passed.
    finished: Boolean(championship.season.archivedAt) || championship.season.endsOn < today,
    drivers: championship.driverStandings.map((standing) => ({
      key: `d:${standing.driverId}`,
      name: standing.driver.name,
      points: standing.points,
      position: standing.position,
      driverId: standing.driverId,
      countryCode: standing.driver.countryCode,
    })),
    teams: championship.teamStandings.map((standing) => ({
      key: `team:${standing.teamId}`,
      name: standing.team.organization?.name ?? standing.team.name,
      points: standing.points,
      position: standing.position,
    })),
  }));
}
