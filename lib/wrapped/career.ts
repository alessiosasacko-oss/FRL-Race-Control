/**
 * FRL Wrapped "Karriere": every season of a driver in one recap (archive + app).
 * Pure – the database rows are mapped in career-queries.ts.
 */
import type { WrappedStatus } from "./compute";

export type CareerRace = {
  round: number;
  raceName: string;
  countryCode: string | null;
  position: number | null;
  status: WrappedStatus;
  pole: boolean;
  fastestLap: boolean;
  points: number;
};

export type CareerSeasonInput = {
  season: string;
  sortOrder: number;
  league: string;
  team: string | null;
  standing: { position: number; of: number } | null;
  races: CareerRace[];
};

export type CareerSeason = {
  season: string;
  league: string;
  team: string | null;
  position: number | null;
  of: number | null;
  races: number;
  wins: number;
  podiums: number;
  points: number;
};

export type CareerWrapped = {
  driverName: string;
  seasons: CareerSeason[];
  seasonCount: number;
  firstSeason: string;
  lastSeason: string;
  leagues: string[];
  races: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  points: number;
  dnfs: number;
  titles: { season: string; league: string }[];
  bestSeason: CareerSeason | null;
  firstRace: { season: string; league: string; raceName: string; countryCode: string | null; position: number | null; status: WrappedStatus } | null;
  firstWin: { season: string; league: string; raceName: string; countryCode: string | null } | null;
  bestFinish: number | null;
  teams: string[];
  persona: { title: string; text: string };
};

const leagueRank = (league: string) => Number(/(\d+)/.exec(league)?.[1] ?? 99);

function persona(career: Omit<CareerWrapped, "persona">): { title: string; text: string } {
  if (career.titles.length >= 2) return { title: "Die Legende", text: `${career.titles.length} Titel – dein Name steht für Erfolg in der FRL.` };
  if (career.titles.length === 1) return { title: "Der Champion", text: `Einmal ganz oben: ${career.titles[0].league} in ${career.titles[0].season}.` };
  if (career.wins >= 10) return { title: "Der Seriensieger", text: `${career.wins} Siege – wenn du vorne stehst, bleibst du da.` };
  if (career.seasonCount >= 5) return { title: "Das Urgestein", text: `${career.seasonCount} Saisons dabei – ohne dich wäre die FRL nicht dieselbe.` };
  if (career.podiums >= 5) return { title: "Der Podiumsjäger", text: "Immer wieder unter den Top 3 – auf dich muss man achten." };
  if (career.leagues.length >= 3) return { title: "Der Allrounder", text: `In ${career.leagues.length} Ligen gefahren – du kannst jedes Auto.` };
  return { title: "Der Kämpfer", text: "Jedes Rennen zählt – und du warst dabei." };
}

export function computeCareerWrapped(driverName: string, input: readonly CareerSeasonInput[]): CareerWrapped | null {
  const entries = [...input]
    .map((entry) => ({ ...entry, races: [...entry.races].sort((a, b) => a.round - b.round), started: entry.races.filter((race) => race.status !== "DNS") }))
    .filter((entry) => entry.started.length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder || leagueRank(a.league) - leagueRank(b.league));
  if (!entries.length) return null;

  const seasons: CareerSeason[] = entries.map((entry) => {
    const classified = entry.started.filter((race) => race.status === "FIN" && race.position !== null);
    return {
      season: entry.season,
      league: entry.league,
      team: entry.team,
      position: entry.standing?.position ?? null,
      of: entry.standing?.of ?? null,
      races: entry.started.length,
      wins: classified.filter((race) => race.position === 1).length,
      podiums: classified.filter((race) => (race.position as number) <= 3).length,
      points: Math.round(entry.started.reduce((sum, race) => sum + race.points, 0) * 10) / 10,
    };
  });

  const all = entries.flatMap((entry) => entry.started.map((race) => ({ ...race, season: entry.season, league: entry.league })));
  const classified = all.filter((race) => race.status === "FIN" && race.position !== null);
  const firstWin = classified.find((race) => race.position === 1) ?? null;
  const first = all[0];

  // Best season: a title first, then the higher league, the better position, more points.
  const bestSeason =
    [...seasons].sort(
      (a, b) =>
        Number(b.position === 1) - Number(a.position === 1) ||
        leagueRank(a.league) - leagueRank(b.league) ||
        (a.position ?? 999) - (b.position ?? 999) ||
        b.points - a.points,
    )[0] ?? null;

  const teams: string[] = [];
  for (const entry of entries) if (entry.team && !teams.includes(entry.team)) teams.push(entry.team);

  const base: Omit<CareerWrapped, "persona"> = {
    driverName,
    seasons,
    seasonCount: new Set(entries.map((entry) => entry.season)).size,
    firstSeason: entries[0].season,
    lastSeason: entries.at(-1)!.season,
    leagues: [...new Set(entries.map((entry) => entry.league))].sort((a, b) => leagueRank(a) - leagueRank(b)),
    races: all.length,
    wins: classified.filter((race) => race.position === 1).length,
    podiums: classified.filter((race) => (race.position as number) <= 3).length,
    poles: all.filter((race) => race.pole).length,
    fastestLaps: all.filter((race) => race.fastestLap && race.status !== "DSQ").length,
    points: Math.round(all.reduce((sum, race) => sum + race.points, 0) * 10) / 10,
    dnfs: all.filter((race) => race.status === "DNF").length,
    titles: seasons.filter((season) => season.position === 1).map((season) => ({ season: season.season, league: season.league })),
    bestSeason,
    firstRace: first ? { season: first.season, league: first.league, raceName: first.raceName, countryCode: first.countryCode, position: first.position, status: first.status } : null,
    firstWin: firstWin ? { season: firstWin.season, league: firstWin.league, raceName: firstWin.raceName, countryCode: firstWin.countryCode } : null,
    bestFinish: classified.length ? Math.min(...classified.map((race) => race.position as number)) : null,
    teams,
  };
  return { ...base, persona: persona(base) };
}
