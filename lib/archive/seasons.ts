import { getPrismaClient } from "@/lib/db/prisma";
import { financeArchiveTeam } from "./finance-rows";
import { displayDriverName } from "./rows";
import { teamStandings, type SeasonArchiveStanding, type TeamBranding } from "./season-view";

export type { SeasonArchiveStanding, SeasonArchiveTeamStanding, TeamBranding } from "./season-view";
export { teamStandings } from "./season-view";


/** Former seasons from the archive: calendar with dates, final standings. Read-only, for everyone in the league. */

export type SeasonArchiveSeason = { id: number; name: string; leagueCode: string; sortOrder: number; startsOn: string | null; endsOn: string | null; races: number; wrappedPublished: boolean };

export type SeasonArchiveRace = {
  id: number;
  round: number;
  name: string;
  date: string | null;
  winner: string | null;
  winnerTeam: string | null;
  winnerDriverId: number | null;
  winnerImageUrl: string | null;
  pole: string | null;
  fastestLap: string | null;
  starters: number;
};

function isoDay(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export async function listArchiveSeasons(): Promise<SeasonArchiveSeason[]> {
  const seasons = await getPrismaClient().archiveSeason.findMany({
    orderBy: [{ leagueCode: "asc" }, { sortOrder: "desc" }],
    select: { id: true, name: true, leagueCode: true, sortOrder: true, startsOn: true, endsOn: true, wrappedPublishedAt: true, _count: { select: { races: true } } },
  });
  return seasons.map((season) => ({
    id: season.id,
    name: season.name,
    leagueCode: season.leagueCode,
    sortOrder: season.sortOrder,
    startsOn: isoDay(season.startsOn),
    endsOn: isoDay(season.endsOn),
    races: season._count.races,
    wrappedPublished: Boolean(season.wrappedPublishedAt),
  }));
}

export async function getArchiveSeasonDetail(seasonId: number) {
  const races = await getPrismaClient().archiveRace.findMany({
    where: { seasonId },
    orderBy: { round: "asc" },
    select: {
      id: true,
      round: true,
      name: true,
      raceDate: true,
      results: {
        select: { driverKey: true, driverName: true, teamName: true, position: true, status: true, pole: true, fastestLap: true, points: true, driver: { select: { id: true, name: true, imageUrl: true } } },
      },
    },
  });

  const standings = new Map<string, SeasonArchiveStanding>();
  const calendar: SeasonArchiveRace[] = races.map((race) => {
    const nameOf = (result: (typeof race.results)[number]) => displayDriverName(result.driver?.name ?? result.driverName);
    const winner = race.results.find((result) => result.position === 1) ?? null;
    for (const result of race.results) {
      const key = result.driverKey;
      const row = standings.get(key) ?? {
        key,
        name: nameOf(result),
        team: null,
        points: 0,
        wins: 0,
        podiums: 0,
        races: 0,
        poles: 0,
        fastestLaps: 0,
        driverId: result.driver?.id ?? null,
        imageUrl: result.driver?.imageUrl ?? null,
      };
      row.points += result.points;
      if (result.status !== "DNS") row.races += 1;
      if (result.position === 1) row.wins += 1;
      if (result.position !== null && result.position <= 3) row.podiums += 1;
      if (result.pole) row.poles += 1;
      if (result.fastestLap) row.fastestLaps += 1;
      if (result.teamName) row.team = financeArchiveTeam(result.teamName) ?? result.teamName;
      standings.set(key, row);
    }
    return {
      id: race.id,
      round: race.round,
      name: race.name,
      date: isoDay(race.raceDate),
      winner: winner ? nameOf(winner) : null,
      winnerTeam: winner?.teamName ? financeArchiveTeam(winner.teamName) ?? winner.teamName : null,
      winnerDriverId: winner?.driver?.id ?? null,
      winnerImageUrl: winner?.driver?.imageUrl ?? null,
      pole: (() => { const hit = race.results.find((result) => result.pole); return hit ? nameOf(hit) : null; })(),
      fastestLap: (() => { const hit = race.results.find((result) => result.fastestLap); return hit ? nameOf(hit) : null; })(),
      starters: race.results.filter((result) => result.status !== "DNS").length,
    };
  });

  const table = [...standings.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums || a.name.localeCompare(b.name, "de"));
  return { calendar, standings: table, teams: teamStandings(table) };
}

export type DriverArchiveStanding = { seasonName: string; leagueCode: string; position: number; points: number };

/**
 * Last finished season of an app driver from the archive (position and points in that league), used when
 * the current season has no championship standing yet. Several leagues in that season → the best result.
 */
export async function getDriverLatestArchiveStanding(driverId: number): Promise<DriverArchiveStanding | null> {
  const prisma = getPrismaClient();
  const rows = await prisma.archiveResult.findMany({
    where: { driverId },
    select: { driverKey: true, race: { select: { season: { select: { id: true, name: true, leagueCode: true, sortOrder: true } } } } },
  });
  if (!rows.length) return null;
  const latest = Math.max(...rows.map((row) => row.race.season.sortOrder));
  const keys = new Set(rows.map((row) => row.driverKey));
  const seasons = new Map(rows.filter((row) => row.race.season.sortOrder === latest).map((row) => [row.race.season.id, row.race.season]));
  let best: DriverArchiveStanding | null = null;
  for (const season of seasons.values()) {
    const { standings } = await getArchiveSeasonDetail(season.id);
    const index = standings.findIndex((row) => keys.has(row.key));
    if (index < 0) continue;
    const entry = { seasonName: season.name, leagueCode: season.leagueCode, position: index + 1, points: standings[index].points };
    if (!best || entry.leagueCode.localeCompare(best.leagueCode, "de", { numeric: true }) < 0) best = entry;
  }
  return best;
}

/** Championships won in former seasons (P1 of a season/league in the archive) by an app driver. */
export async function countDriverArchiveTitles(driverId: number): Promise<number> {
  const rows = await getPrismaClient().archiveResult.findMany({
    where: { driverId },
    select: { driverKey: true, race: { select: { seasonId: true } } },
  });
  if (!rows.length) return 0;
  const keys = new Set(rows.map((row) => row.driverKey));
  let titles = 0;
  for (const seasonId of new Set(rows.map((row) => row.race.seasonId))) {
    const { standings } = await getArchiveSeasonDetail(seasonId);
    if (standings[0] && keys.has(standings[0].key)) titles += 1;
  }
  return titles;
}

/** Logos and colours of the app teams, keyed by the canonical archive team name ("Ferrari", "Racing Bulls" …). */
export async function getTeamBranding(): Promise<Map<string, TeamBranding>> {
  const organizations = await getPrismaClient().teamOrganization.findMany({
    orderBy: [{ active: "desc" }, { id: "desc" }],
    select: { name: true, color: true, logoUrl: true, active: true },
  });
  const branding = new Map<string, TeamBranding>();
  for (const organization of organizations) {
    const key = financeArchiveTeam(organization.name) ?? organization.name;
    const current = branding.get(key);
    // Prefer the active organisation, and one with a logo.
    if (!current || (!current.logoUrl && organization.logoUrl)) branding.set(key, { name: key, color: organization.color, logoUrl: organization.logoUrl });
  }
  return branding;
}
