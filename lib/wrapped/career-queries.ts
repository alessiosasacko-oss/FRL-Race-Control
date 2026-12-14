import "server-only";

import { ResultPublicationStatus, ResultSession, ResultStatus } from "@/generated/prisma/client";
import { financeArchiveTeam } from "@/lib/archive/finance-rows";
import { getArchiveSeasonDetail } from "@/lib/archive/seasons";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import { archiveTrack } from "./archive";
import { computeCareerWrapped, type CareerSeasonInput, type CareerWrapped } from "./career";
import type { WrappedStatus } from "./compute";

function archiveStatus(value: string): WrappedStatus {
  return value === "DNF" || value === "DNS" || value === "DSQ" ? value : "FIN";
}

function appStatus(status: ResultStatus): WrappedStatus {
  if (status === ResultStatus.DNS) return "DNS";
  if (status === ResultStatus.DSQ) return "DSQ";
  if (status === ResultStatus.DNF || status === ResultStatus.RETIRED) return "DNF";
  return "FIN";
}

function mostCommon(values: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** All seasons of a driver: archive (Discord) and published app results. */
export async function getCareerWrapped(driverId: number): Promise<CareerWrapped | null> {
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { id: driverId }, select: { name: true } });
  if (!driver) return null;

  const [archive, app] = await Promise.all([
    prisma.archiveResult.findMany({
      where: { driverId },
      select: {
        driverKey: true,
        teamName: true,
        position: true,
        status: true,
        pole: true,
        fastestLap: true,
        points: true,
        race: { select: { round: true, name: true, season: { select: { id: true, name: true, leagueCode: true, sortOrder: true } } } },
      },
    }),
    prisma.raceResult.findMany({
      where: { driverId, resultSession: { publicationStatus: ResultPublicationStatus.PUBLISHED, session: ResultSession.RACE } },
      select: {
        position: true,
        finalPosition: true,
        baseStatus: true,
        fastestLap: true,
        polePosition: true,
        racePoints: true,
        bonusPoints: true,
        representedTeam: { select: { name: true, organization: { select: { name: true } } } },
        resultSession: {
          select: {
            league: { select: { code: true } },
            race: { select: { round: true, name: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true, season: { select: { id: true, name: true, startsOn: true } } } },
          },
        },
      },
    }),
  ]);

  type Entry = CareerSeasonInput & { teams: (string | null)[]; archiveSeasonId?: number; appSeasonId?: number };
  const seasons = new Map<string, Entry>();

  const keys = new Set(archive.map((row) => row.driverKey));
  for (const row of archive) {
    const season = row.race.season;
    const id = `a:${season.id}`;
    const entry: Entry = seasons.get(id) ?? { season: season.name, sortOrder: season.sortOrder, league: season.leagueCode, team: null, standing: null, races: [], teams: [], archiveSeasonId: season.id };
    const track = archiveTrack(row.race.name);
    entry.races.push({ round: row.race.round, raceName: track.name, countryCode: track.countryCode, position: row.position, status: archiveStatus(row.status), pole: row.pole, fastestLap: row.fastestLap, points: row.points });
    entry.teams.push(financeArchiveTeam(row.teamName));
    seasons.set(id, entry);
  }

  // App seasons come after every archived season.
  const archiveMax = Math.max(0, ...archive.map((row) => row.race.season.sortOrder));
  const appSeasonOrder = new Map<number, number>();
  [...new Map(app.map((row) => [row.resultSession.race.season.id, row.resultSession.race.season])).values()]
    .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())
    .forEach((season, index) => appSeasonOrder.set(season.id, archiveMax + 1 + index));
  for (const row of app) {
    const race = row.resultSession.race;
    const league = leagueShortLabel(row.resultSession.league.code);
    const id = `s:${race.season.id}:${league}`;
    const entry: Entry = seasons.get(id) ?? { season: race.season.name, sortOrder: appSeasonOrder.get(race.season.id) ?? archiveMax + 1, league, team: null, standing: null, races: [], teams: [], appSeasonId: race.season.id };
    const track = publicRaceTrack(race);
    entry.races.push({
      round: race.round,
      raceName: track.name,
      countryCode: track.countryCode,
      position: row.finalPosition ?? row.position,
      status: appStatus(row.baseStatus),
      pole: row.polePosition,
      fastestLap: row.fastestLap,
      points: row.racePoints + row.bonusPoints,
    });
    entry.teams.push(row.representedTeam.organization?.name ?? row.representedTeam.name);
    seasons.set(id, entry);
  }

  // Final standing per season and league.
  for (const entry of seasons.values()) {
    entry.team = mostCommon(entry.teams);
    if (entry.archiveSeasonId) {
      const { standings } = await getArchiveSeasonDetail(entry.archiveSeasonId);
      const index = standings.findIndex((row) => keys.has(row.key));
      if (index >= 0) entry.standing = { position: index + 1, of: standings.length };
    }
  }
  const appStandings = await prisma.driverStanding.findMany({
    where: { driverId },
    select: { position: true, championship: { select: { seasonId: true, league: { select: { code: true } }, _count: { select: { driverStandings: true } } } } },
  });
  for (const standing of appStandings) {
    const entry = seasons.get(`s:${standing.championship.seasonId}:${leagueShortLabel(standing.championship.league.code)}`);
    if (entry) entry.standing = { position: standing.position, of: standing.championship._count.driverStandings };
  }

  return computeCareerWrapped(
    driver.name.replace(/\s+F\d\b.*$/i, "").trim() || driver.name,
    [...seasons.values()].map((entry) => ({ season: entry.season, sortOrder: entry.sortOrder, league: entry.league, team: entry.team, standing: entry.standing, races: entry.races })),
  );
}
