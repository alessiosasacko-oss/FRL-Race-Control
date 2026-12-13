import { getPrismaClient } from "@/lib/db/prisma";

/** Former seasons from the archive: calendar with dates, final standings. Read-only, for everyone in the league. */

export type SeasonArchiveSeason = { id: number; name: string; leagueCode: string; sortOrder: number; startsOn: string | null; endsOn: string | null; races: number };

export type SeasonArchiveRace = {
  id: number;
  round: number;
  name: string;
  date: string | null;
  winner: string | null;
  winnerTeam: string | null;
  pole: string | null;
  fastestLap: string | null;
  starters: number;
};

export type SeasonArchiveStanding = { key: string; name: string; team: string | null; points: number; wins: number; podiums: number; races: number };

function isoDay(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export async function listArchiveSeasons(): Promise<SeasonArchiveSeason[]> {
  const seasons = await getPrismaClient().archiveSeason.findMany({
    orderBy: [{ leagueCode: "asc" }, { sortOrder: "desc" }],
    select: { id: true, name: true, leagueCode: true, sortOrder: true, startsOn: true, endsOn: true, _count: { select: { races: true } } },
  });
  return seasons.map((season) => ({
    id: season.id,
    name: season.name,
    leagueCode: season.leagueCode,
    sortOrder: season.sortOrder,
    startsOn: isoDay(season.startsOn),
    endsOn: isoDay(season.endsOn),
    races: season._count.races,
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
        select: { driverKey: true, driverName: true, teamName: true, position: true, status: true, pole: true, fastestLap: true, points: true, driver: { select: { name: true } } },
      },
    },
  });

  const standings = new Map<string, SeasonArchiveStanding>();
  const calendar: SeasonArchiveRace[] = races.map((race) => {
    const nameOf = (result: (typeof race.results)[number]) => result.driver?.name ?? result.driverName;
    const winner = race.results.find((result) => result.position === 1) ?? null;
    for (const result of race.results) {
      const key = result.driverKey;
      const row = standings.get(key) ?? { key, name: nameOf(result), team: null, points: 0, wins: 0, podiums: 0, races: 0 };
      row.points += result.points;
      if (result.status !== "DNS") row.races += 1;
      if (result.position === 1) row.wins += 1;
      if (result.position !== null && result.position <= 3) row.podiums += 1;
      if (result.teamName) row.team = result.teamName;
      standings.set(key, row);
    }
    return {
      id: race.id,
      round: race.round,
      name: race.name,
      date: isoDay(race.raceDate),
      winner: winner ? nameOf(winner) : null,
      winnerTeam: winner?.teamName ?? null,
      pole: (() => { const hit = race.results.find((result) => result.pole); return hit ? nameOf(hit) : null; })(),
      fastestLap: (() => { const hit = race.results.find((result) => result.fastestLap); return hit ? nameOf(hit) : null; })(),
      starters: race.results.filter((result) => result.status !== "DNS").length,
    };
  });

  const table = [...standings.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums || a.name.localeCompare(b.name, "de"));
  return { calendar, standings: table };
}
