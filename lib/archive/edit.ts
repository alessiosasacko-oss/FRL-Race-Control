import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";

export type ArchiveEditSeason = { number: number; name: string };

export type ArchiveEditRound = {
  round: number;
  name: string;
  date: string | null;
  /** One archived race per league that drove this round. */
  leagues: Array<{ leagueCode: string; raceId: number; results: number; winner: string | null }>;
};

export type ArchiveEditRace = {
  id: number;
  round: number;
  name: string;
  date: string | null;
  seasonName: string;
  seasonNumber: number;
  leagueCode: string;
  rows: Array<{
    position: number | null;
    status: string;
    driverName: string;
    team: string | null;
    pole: boolean;
    fastestLap: boolean;
    points: number;
  }>;
};

const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

/** Former seasons, newest first ("Saison 7" groups F1–F7). */
export async function listArchiveEditSeasons(): Promise<ArchiveEditSeason[]> {
  const seasons = await getPrismaClient().archiveSeason.findMany({ orderBy: [{ sortOrder: "desc" }, { leagueCode: "asc" }], select: { name: true, sortOrder: true } });
  const groups = new Map<number, ArchiveEditSeason>();
  for (const season of seasons) if (!groups.has(season.sortOrder)) groups.set(season.sortOrder, { number: season.sortOrder, name: season.name });
  return [...groups.values()];
}

/** Every round of a former season with the leagues that have it. */
export async function getArchiveEditRounds(seasonNumber: number): Promise<ArchiveEditRound[]> {
  const races = await getPrismaClient().archiveRace.findMany({
    where: { season: { sortOrder: seasonNumber } },
    orderBy: [{ round: "asc" }],
    select: {
      id: true, round: true, name: true, raceDate: true,
      season: { select: { leagueCode: true } },
      _count: { select: { results: true } },
      results: { where: { position: 1 }, select: { driverName: true }, take: 1 },
    },
  });
  const rounds = new Map<number, ArchiveEditRound>();
  for (const race of races) {
    const entry = rounds.get(race.round) ?? { round: race.round, name: race.name, date: day(race.raceDate), leagues: [] };
    if (!entry.date && race.raceDate) entry.date = day(race.raceDate);
    entry.leagues.push({ leagueCode: race.season.leagueCode, raceId: race.id, results: race._count.results, winner: race.results[0]?.driverName ?? null });
    rounds.set(race.round, entry);
  }
  for (const entry of rounds.values()) entry.leagues.sort((a, b) => a.leagueCode.localeCompare(b.leagueCode, "de", { numeric: true }));
  return [...rounds.values()].sort((a, b) => a.round - b.round);
}

export async function getArchiveEditRace(raceId: number): Promise<ArchiveEditRace | null> {
  const race = await getPrismaClient().archiveRace.findUnique({
    where: { id: raceId },
    select: {
      id: true, round: true, name: true, raceDate: true,
      season: { select: { name: true, sortOrder: true, leagueCode: true } },
      results: { select: { position: true, status: true, driverName: true, teamName: true, pole: true, fastestLap: true, points: true } },
    },
  });
  if (!race) return null;
  const rows = [...race.results].sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.driverName.localeCompare(b.driverName, "de"));
  return {
    id: race.id, round: race.round, name: race.name, date: day(race.raceDate),
    seasonName: race.season.name, seasonNumber: race.season.sortOrder, leagueCode: race.season.leagueCode,
    rows: rows.map((row) => ({ position: row.position, status: row.status, driverName: row.driverName, team: row.teamName, pole: row.pole, fastestLap: row.fastestLap, points: row.points })),
  };
}

/** Team names used in a former season (suggestions while editing). */
export async function archiveSeasonTeams(seasonNumber: number, leagueCode: string): Promise<string[]> {
  const rows = await getPrismaClient().archiveResult.findMany({
    where: { race: { season: { sortOrder: seasonNumber, leagueCode } }, teamName: { not: null } },
    distinct: ["teamName"],
    select: { teamName: true },
  });
  return rows.map((row) => row.teamName as string).sort((a, b) => a.localeCompare(b, "de"));
}
