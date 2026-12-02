/**
 * Driver statistics across the archive (past seasons) and published live results.
 * Pure functions so the numbers can be tested without a database.
 */

export type StatsEntry = {
  /** "d:<driverId>" for app drivers, "n:<name key>" for former drivers without an account */
  driverKey: string;
  driverId: number | null;
  driverName: string;
  league: string;
  season: string;
  seasonOrder: number;
  /** Identifies the race (same for every driver of that race). */
  raceKey: string;
  /** Main race: counts for starts, wins, podiums, fastest laps. Sprint rows only add points. */
  kind: "race" | "sprint" | "pole";
  position: number | null;
  /** FIN, DNF, DNS or DSQ */
  status: string;
  fastestLap: boolean;
  points: number;
  team: string | null;
};

export type DriverStats = {
  driverKey: string;
  driverId: number | null;
  driverName: string;
  starts: number;
  wins: number;
  podiums: number;
  top10: number;
  poles: number;
  fastestLaps: number;
  dnfs: number;
  points: number;
  bestFinish: number | null;
  averageFinish: number | null;
  winRate: number;
  podiumRate: number;
  seasons: number;
  leagues: string[];
  teams: string[];
};

export const STATS_CATEGORIES = [
  { key: "wins", label: "Siege" },
  { key: "podiums", label: "Podien" },
  { key: "poles", label: "Poles" },
  { key: "fastestLaps", label: "Schnellste Runden" },
  { key: "points", label: "Punkte" },
  { key: "starts", label: "Rennen" },
  { key: "winRate", label: "Siegquote" },
  { key: "podiumRate", label: "Podiumsquote" },
] as const;

export type StatsCategory = (typeof STATS_CATEGORIES)[number]["key"];

/** Quotes are only ranked from this many races on, so 1 race / 1 win is not "100 %" at the top. */
export const RATE_MIN_STARTS = 5;

export function isStatsCategory(value: unknown): value is StatsCategory {
  return STATS_CATEGORIES.some((category) => category.key === value);
}

export function aggregateDriverStats(entries: readonly StatsEntry[]): DriverStats[] {
  type Working = DriverStats & { finishSum: number; finishCount: number; seasonKeys: Set<string>; leagueSet: Set<string>; teamSet: Set<string>; nameSeasonOrder: number };
  const drivers = new Map<string, Working>();
  for (const entry of entries) {
    let driver = drivers.get(entry.driverKey);
    if (!driver) {
      driver = {
        driverKey: entry.driverKey,
        driverId: entry.driverId,
        driverName: entry.driverName,
        starts: 0, wins: 0, podiums: 0, top10: 0, poles: 0, fastestLaps: 0, dnfs: 0, points: 0,
        bestFinish: null, averageFinish: null, winRate: 0, podiumRate: 0, seasons: 0, leagues: [], teams: [],
        finishSum: 0, finishCount: 0, seasonKeys: new Set(), leagueSet: new Set(), teamSet: new Set(), nameSeasonOrder: entry.seasonOrder,
      };
      drivers.set(entry.driverKey, driver);
    }
    // Keep the newest spelling of the name (app drivers always use their profile name).
    if (entry.seasonOrder >= driver.nameSeasonOrder && entry.driverId === null) {
      driver.driverName = entry.driverName;
      driver.nameSeasonOrder = entry.seasonOrder;
    }
    if (entry.driverId !== null) driver.driverId = entry.driverId;
    driver.seasonKeys.add(`${entry.seasonOrder}:${entry.season}`);
    driver.leagueSet.add(entry.league);
    if (entry.team) driver.teamSet.add(entry.team);

    if (entry.kind === "pole") {
      driver.poles += 1;
      continue;
    }
    driver.points += entry.points;
    if (entry.kind === "sprint") continue;
    if (entry.status === "DNS") continue;
    driver.starts += 1;
    if (entry.status === "DNF") driver.dnfs += 1;
    if (entry.fastestLap && entry.status !== "DSQ") driver.fastestLaps += 1;
    if (entry.status !== "FIN" || entry.position === null) continue;
    const position = entry.position;
    if (position === 1) driver.wins += 1;
    if (position <= 3) driver.podiums += 1;
    if (position <= 10) driver.top10 += 1;
    driver.bestFinish = driver.bestFinish === null ? position : Math.min(driver.bestFinish, position);
    driver.finishSum += position;
    driver.finishCount += 1;
  }

  return [...drivers.values()].map(({ finishSum, finishCount, seasonKeys, leagueSet, teamSet, nameSeasonOrder: _order, ...driver }) => ({
    ...driver,
    points: Math.round(driver.points * 100) / 100,
    averageFinish: finishCount ? Math.round((finishSum / finishCount) * 10) / 10 : null,
    winRate: driver.starts ? driver.wins / driver.starts : 0,
    podiumRate: driver.starts ? driver.podiums / driver.starts : 0,
    seasons: seasonKeys.size,
    leagues: [...leagueSet].sort((a, b) => a.localeCompare(b, "de", { numeric: true })),
    teams: [...teamSet].sort((a, b) => a.localeCompare(b, "de")),
  }));
}

export function rankDriverStats(drivers: readonly DriverStats[], category: StatsCategory): DriverStats[] {
  const rate = category === "winRate" || category === "podiumRate";
  const pool = rate ? drivers.filter((driver) => driver.starts >= RATE_MIN_STARTS) : drivers;
  const tieBreak: StatsCategory[] = ["wins", "podiums", "points", "starts"];
  return pool
    .filter((driver) => driver[category] > 0 || category === "starts")
    .filter((driver) => driver.starts > 0 || driver.poles > 0 || driver.points > 0)
    .sort((a, b) => {
      const difference = b[category] - a[category];
      if (difference !== 0) return difference;
      for (const key of tieBreak) if (b[key] !== a[key]) return b[key] - a[key];
      return a.driverName.localeCompare(b.driverName, "de");
    });
}

/** Overview numbers for the header of the statistics page. */
export function statsSummary(entries: readonly StatsEntry[], drivers: readonly DriverStats[]) {
  return {
    drivers: drivers.filter((driver) => driver.starts > 0).length,
    winners: drivers.filter((driver) => driver.wins > 0).length,
    seasons: new Set(entries.map((entry) => `${entry.seasonOrder}:${entry.season}`)).size,
    races: new Set(entries.filter((entry) => entry.kind === "race").map((entry) => entry.raceKey)).size,
  };
}
