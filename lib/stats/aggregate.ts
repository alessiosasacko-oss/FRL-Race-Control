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
  /** ISO country of the driver (null when unknown, e.g. former drivers without a nation). */
  countryCode: string | null;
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
  countryCode: string | null;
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
        bestFinish: null, averageFinish: null, winRate: 0, podiumRate: 0, seasons: 0, leagues: [], teams: [], countryCode: null,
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
    if (entry.countryCode) driver.countryCode = entry.countryCode;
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

/* ------------------------------------------------------------------ */
/* Championships: driver champions and TCWM (team) champions          */
/* ------------------------------------------------------------------ */

export type StandingRow = { key: string; name: string; points: number; position: number; driverId?: number | null; countryCode?: string | null };

/** Saved standings of an app season (driver and team WM of one league). */
export type LiveChampionship = {
  season: string;
  seasonOrder: number;
  league: string;
  finished: boolean;
  drivers: StandingRow[];
  teams: StandingRow[];
};

export type Champion = {
  season: string;
  seasonOrder: number;
  league: string;
  kind: "driver" | "team";
  key: string;
  name: string;
  points: number;
  /** false while the season is still running ("führt") */
  finished: boolean;
  driverId: number | null;
  countryCode: string | null;
};

function rank(rows: { key: string; name: string; points: number; wins: number; driverId?: number | null; countryCode?: string | null }[]): StandingRow[] {
  return [...rows]
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name, "de"))
    .map((row, index) => ({ key: row.key, name: row.name, points: Math.round(row.points * 100) / 100, position: index + 1, driverId: row.driverId ?? null, countryCode: row.countryCode ?? null }));
}

/** Driver and team tables of every season/league, worked out from the results (used for the archive). */
export function computedStandings(entries: readonly StatsEntry[]): Map<string, { season: string; seasonOrder: number; league: string; drivers: StandingRow[]; teams: StandingRow[] }> {
  const groups = new Map<string, { season: string; seasonOrder: number; league: string; drivers: Map<string, { key: string; name: string; points: number; wins: number; driverId: number | null; countryCode: string | null }>; teams: Map<string, { key: string; name: string; points: number; wins: number }> }>();
  for (const entry of entries) {
    const id = `${entry.season}\u0000${entry.league}`;
    let group = groups.get(id);
    if (!group) {
      group = { season: entry.season, seasonOrder: entry.seasonOrder, league: entry.league, drivers: new Map(), teams: new Map() };
      groups.set(id, group);
    }
    const win = entry.kind === "race" && entry.status === "FIN" && entry.position === 1 ? 1 : 0;
    const driver = group.drivers.get(entry.driverKey) ?? { key: entry.driverKey, name: entry.driverName, points: 0, wins: 0, driverId: entry.driverId, countryCode: entry.countryCode };
    driver.points += entry.points;
    driver.wins += win;
    if (entry.countryCode) driver.countryCode = entry.countryCode;
    group.drivers.set(entry.driverKey, driver);
    if (entry.team) {
      const teamKey = entry.team.toLowerCase();
      const team = group.teams.get(teamKey) ?? { key: `t:${teamKey}`, name: entry.team, points: 0, wins: 0 };
      team.points += entry.points;
      team.wins += win;
      group.teams.set(teamKey, team);
    }
  }
  return new Map([...groups].map(([id, group]) => [id, {
    season: group.season,
    seasonOrder: group.seasonOrder,
    league: group.league,
    drivers: rank([...group.drivers.values()]),
    teams: rank([...group.teams.values()]),
  }]));
}

/**
 * Champions of every season and league. Archive seasons are worked out from the
 * results (always finished); app seasons use the saved standings.
 */
export function buildChampions(archiveEntries: readonly StatsEntry[], live: readonly LiveChampionship[]): Champion[] {
  const champions: Champion[] = [];
  const liveIds = new Set(live.map((item) => `${item.season}\u0000${item.league}`));
  const add = (base: { season: string; seasonOrder: number; league: string; finished: boolean }, kind: Champion["kind"], row: StandingRow | undefined) => {
    if (!row || row.points <= 0) return;
    champions.push({ ...base, kind, key: row.key, name: row.name, points: row.points, driverId: row.driverId ?? null, countryCode: row.countryCode ?? null });
  };
  for (const [id, standing] of computedStandings(archiveEntries)) {
    if (liveIds.has(id)) continue;
    const base = { season: standing.season, seasonOrder: standing.seasonOrder, league: standing.league, finished: true };
    add(base, "driver", standing.drivers[0]);
    add(base, "team", standing.teams[0]);
  }
  for (const item of live) {
    const base = { season: item.season, seasonOrder: item.seasonOrder, league: item.league, finished: item.finished };
    add(base, "driver", item.drivers.find((row) => row.position === 1));
    add(base, "team", item.teams.find((row) => row.position === 1));
  }
  return champions.sort((a, b) => b.seasonOrder - a.seasonOrder || a.season.localeCompare(b.season, "de") || a.league.localeCompare(b.league, "de", { numeric: true }));
}

/** Finished driver titles per driver key. */
export function driverTitles(champions: readonly Champion[]): Map<string, number> {
  const titles = new Map<string, number>();
  for (const champion of champions) if (champion.kind === "driver" && champion.finished) titles.set(champion.key, (titles.get(champion.key) ?? 0) + 1);
  return titles;
}

/* ------------------------------------------------------------------ */
/* Nations                                                            */
/* ------------------------------------------------------------------ */

export type NationStats = { countryCode: string; drivers: number; starts: number; wins: number; podiums: number; poles: number; points: number; titles: number };

export function aggregateNations(drivers: readonly DriverStats[], titles: ReadonlyMap<string, number>): { nations: NationStats[]; unknownDrivers: number } {
  const nations = new Map<string, NationStats>();
  let unknownDrivers = 0;
  for (const driver of drivers) {
    if (!driver.countryCode) {
      if (driver.starts > 0) unknownDrivers += 1;
      continue;
    }
    const nation = nations.get(driver.countryCode) ?? { countryCode: driver.countryCode, drivers: 0, starts: 0, wins: 0, podiums: 0, poles: 0, points: 0, titles: 0 };
    nation.drivers += 1;
    nation.starts += driver.starts;
    nation.wins += driver.wins;
    nation.podiums += driver.podiums;
    nation.poles += driver.poles;
    nation.points += driver.points;
    nation.titles += titles.get(driver.driverKey) ?? 0;
    nations.set(driver.countryCode, nation);
  }
  return {
    nations: [...nations.values()]
      .map((nation) => ({ ...nation, points: Math.round(nation.points * 100) / 100 }))
      .sort((a, b) => b.wins - a.wins || b.titles - a.titles || b.podiums - a.podiums || b.points - a.points || a.countryCode.localeCompare(b.countryCode)),
    unknownDrivers,
  };
}

/* ------------------------------------------------------------------ */
/* One driver: season by season                                       */
/* ------------------------------------------------------------------ */

export type DriverSeasonRow = {
  season: string;
  seasonOrder: number;
  league: string;
  teams: string[];
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  dnfs: number;
  points: number;
  bestFinish: number | null;
  /** Position in that season's driver WM (null when unknown) */
  championshipPosition: number | null;
  finished: boolean;
};

/**
 * One row per season and league the driver raced in. The WM position comes from the
 * saved standings for app seasons and from the results for archived seasons.
 */
export function driverSeasons(entries: readonly StatsEntry[], driverKey: string, live: readonly LiveChampionship[]): DriverSeasonRow[] {
  const own = entries.filter((entry) => entry.driverKey === driverKey);
  const ids = [...new Set(own.map((entry) => `${entry.season}\u0000${entry.league}`))];
  const computed = computedStandings(entries.filter((entry) => ids.includes(`${entry.season}\u0000${entry.league}`)));
  return ids.map((id) => {
    const rows = own.filter((entry) => `${entry.season}\u0000${entry.league}` === id);
    const [stats] = aggregateDriverStats(rows);
    const first = rows[0];
    const saved = live.find((item) => item.season === first.season && item.league === first.league);
    const position = saved
      ? saved.drivers.find((row) => row.key === driverKey)?.position ?? null
      : computed.get(id)?.drivers.find((row) => row.key === driverKey)?.position ?? null;
    return {
      season: first.season,
      seasonOrder: first.seasonOrder,
      league: first.league,
      teams: stats.teams,
      starts: stats.starts,
      wins: stats.wins,
      podiums: stats.podiums,
      poles: stats.poles,
      fastestLaps: stats.fastestLaps,
      dnfs: stats.dnfs,
      points: stats.points,
      bestFinish: stats.bestFinish,
      championshipPosition: position,
      finished: saved ? saved.finished : true,
    };
  }).sort((a, b) => b.seasonOrder - a.seasonOrder || a.league.localeCompare(b.league, "de", { numeric: true }));
}

/** URL-safe key for a driver's statistics page ("d123" or "n" + base64url of the name key). */
export function statsDriverSlug(driverKey: string): string {
  return driverKey.startsWith("d:") ? `d${driverKey.slice(2)}` : `n${Buffer.from(driverKey.slice(2), "utf8").toString("base64url")}`;
}

export function driverKeyFromSlug(slug: string): string | null {
  if (/^d\d{1,9}$/.test(slug)) return `d:${slug.slice(1)}`;
  if (/^n[A-Za-z0-9_-]{1,300}$/.test(slug)) {
    const name = Buffer.from(slug.slice(1), "base64url").toString("utf8");
    return name ? `n:${name}` : null;
  }
  return null;
}
