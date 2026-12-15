// Pure helpers for the season archive (no database), so they can be tested.

export type SeasonArchiveStanding = {
  key: string;
  name: string;
  team: string | null;
  points: number;
  wins: number;
  podiums: number;
  races: number;
  poles: number;
  fastestLaps: number;
  driverId: number | null;
  imageUrl: string | null;
};

export type SeasonArchiveTeamStanding = { team: string; points: number; wins: number; podiums: number; drivers: number };

export type TeamBranding = { name: string; color: string | null; logoUrl: string | null };

/** Team table of an archived season: points of every driver who raced for the team (last team per driver). */
export function teamStandings(drivers: readonly SeasonArchiveStanding[]): SeasonArchiveTeamStanding[] {
  const teams = new Map<string, SeasonArchiveTeamStanding>();
  for (const driver of drivers) {
    if (!driver.team) continue;
    const row = teams.get(driver.team) ?? { team: driver.team, points: 0, wins: 0, podiums: 0, drivers: 0 };
    row.points += driver.points;
    row.wins += driver.wins;
    row.podiums += driver.podiums;
    row.drivers += 1;
    teams.set(driver.team, row);
  }
  return [...teams.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.team.localeCompare(b.team, "de"));
}

