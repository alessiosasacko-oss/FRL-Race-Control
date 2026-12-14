/**
 * FRL Wrapped for the whole season (all leagues): champions, records, closest title fight,
 * team of the season. Pure – works on the same rows as the driver Wrapped.
 */
import type { WrappedRow, WrappedStanding } from "./compute";

export type SeasonLeader = { name: string; league: string; value: number };
export type SeasonChampion = { league: string; name: string; team: string | null; points: number; wins: number; gap: number | null; runnerUp: string | null };

export type SeasonWrapped = {
  races: number;
  leagues: string[];
  drivers: number;
  winners: number;
  champions: SeasonChampion[];
  closest: SeasonChampion | null;
  dominant: SeasonChampion | null;
  mostWins: SeasonLeader | null;
  mostPoles: SeasonLeader | null;
  mostPodiums: SeasonLeader | null;
  mostFastestLaps: SeasonLeader | null;
  mostPoints: SeasonLeader | null;
  teams: { name: string; points: number; wins: number }[];
  dnfs: number;
  mostDnfs: SeasonLeader | null;
  mostDifferentWinners: { league: string; winners: number } | null;
};

const byLeague = (a: string, b: string) => a.localeCompare(b, "de", { numeric: true });

function leader(entries: Map<string, { name: string; league: string; value: number }>): SeasonLeader | null {
  const best = [...entries.values()].filter((entry) => entry.value > 0).sort((a, b) => b.value - a.value || byLeague(a.league, b.league) || a.name.localeCompare(b.name, "de"))[0];
  return best ?? null;
}

export function computeSeasonWrapped(rows: readonly WrappedRow[], standings: readonly WrappedStanding[]): SeasonWrapped | null {
  const races = rows.filter((row) => row.session === "RACE");
  const started = races.filter((row) => row.status !== "DNS");
  if (started.length === 0) return null;
  const classified = started.filter((row) => row.status === "FIN" && row.position !== null);

  const key = (row: WrappedRow) => `${row.driverId}:${row.leagueCode}`;
  const counters = { wins: new Map(), poles: new Map(), podiums: new Map(), fastest: new Map(), points: new Map(), dnfs: new Map() } as Record<string, Map<string, { name: string; league: string; value: number }>>;
  const bump = (map: Map<string, { name: string; league: string; value: number }>, row: WrappedRow, amount = 1) => {
    const entry = map.get(key(row)) ?? { name: row.driverName, league: row.leagueCode, value: 0 };
    entry.value += amount;
    map.set(key(row), entry);
  };
  for (const row of classified) {
    if (row.position === 1) bump(counters.wins, row);
    if ((row.position as number) <= 3) bump(counters.podiums, row);
  }
  for (const row of started) {
    if (row.pole) bump(counters.poles, row);
    if (row.fastestLap) bump(counters.fastest, row);
    if (row.status === "DNF") bump(counters.dnfs, row);
    bump(counters.points, row, row.points);
  }

  const leagues = [...new Set(started.map((row) => row.leagueCode))].sort(byLeague);
  const nameOf = new Map(rows.map((row) => [`${row.driverId}`, row.driverName]));
  const teamOf = new Map<string, string>();
  for (const row of started) teamOf.set(key(row), row.teamName);

  const champions: SeasonChampion[] = [];
  for (const league of leagues) {
    const table = standings.filter((standing) => standing.leagueCode === league).sort((a, b) => a.position - b.position);
    const first = table[0];
    if (!first) continue;
    const second = table[1];
    const wins = counters.wins.get(`${first.driverId}:${league}`)?.value ?? 0;
    champions.push({
      league,
      name: nameOf.get(`${first.driverId}`) ?? "?",
      team: teamOf.get(`${first.driverId}:${league}`) ?? null,
      points: Math.round(first.points * 10) / 10,
      wins,
      gap: second ? Math.round((first.points - second.points) * 10) / 10 : null,
      runnerUp: second ? nameOf.get(`${second.driverId}`) ?? null : null,
    });
  }
  const withGap = champions.filter((champion) => champion.gap !== null);
  const closest = [...withGap].sort((a, b) => (a.gap as number) - (b.gap as number) || byLeague(a.league, b.league))[0] ?? null;
  const dominant = [...withGap].sort((a, b) => (b.gap as number) - (a.gap as number) || byLeague(a.league, b.league))[0] ?? null;

  const teams = new Map<string, { name: string; points: number; wins: number }>();
  for (const row of started) {
    if (row.teamName === "Ohne Team") continue;
    const team = teams.get(row.teamName) ?? { name: row.teamName, points: 0, wins: 0 };
    team.points += row.points;
    if (row.status === "FIN" && row.position === 1) team.wins += 1;
    teams.set(row.teamName, team);
  }

  const winnersPerLeague = leagues.map((league) => ({
    league,
    winners: new Set(classified.filter((row) => row.leagueCode === league && row.position === 1).map((row) => row.driverId)).size,
  }));

  return {
    races: new Set(races.map((row) => `${row.raceId}`)).size,
    leagues,
    drivers: new Set(started.map((row) => row.driverId)).size,
    winners: new Set(classified.filter((row) => row.position === 1).map((row) => row.driverId)).size,
    champions,
    closest,
    dominant: dominant && closest && dominant.league === closest.league ? null : dominant,
    mostWins: leader(counters.wins),
    mostPoles: leader(counters.poles),
    mostPodiums: leader(counters.podiums),
    mostFastestLaps: leader(counters.fastest),
    mostPoints: leader(counters.points),
    teams: [...teams.values()].map((team) => ({ ...team, points: Math.round(team.points * 10) / 10 })).sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, 3),
    dnfs: started.filter((row) => row.status === "DNF").length,
    mostDnfs: leader(counters.dnfs),
    mostDifferentWinners: [...winnersPerLeague].sort((a, b) => b.winners - a.winners || byLeague(a.league, b.league))[0] ?? null,
  };
}
