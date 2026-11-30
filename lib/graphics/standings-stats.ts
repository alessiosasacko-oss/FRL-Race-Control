/**
 * Season statistics for the championship graphics (driver and team tables).
 * Pure functions: the service loads the published results, this file counts.
 */

export type StatSession = "RACE" | "SPRINT" | "QUALIFYING";

export type StatResult = {
  raceId: number;
  round: number;
  session: StatSession;
  /** Driver id (driver table) or team name (team table). */
  key: string;
  position: number | null;
  status: string;
  fastestLap: boolean;
  polePosition: boolean;
  points: number;
  licensePoints: number;
};

export type StandingStats = {
  p1: number;
  p2: number;
  p3: number;
  top5: number;
  top10: number;
  bestRace: number | null;
  avgRace: number | null;
  bestQualifying: number | null;
  fastestLaps: number;
  poles: number;
  dnf: number;
  dsq: number;
  licensePoints: number;
  events: number;
};

const classified = (status: string) => status === "FINISHED";

export function emptyStats(): StandingStats {
  return { p1: 0, p2: 0, p3: 0, top5: 0, top10: 0, bestRace: null, avgRace: null, bestQualifying: null, fastestLaps: 0, poles: 0, dnf: 0, dsq: 0, licensePoints: 0, events: 0 };
}

export function computeStandingStats(results: readonly StatResult[]): Map<string, StandingStats> {
  const stats = new Map<string, StandingStats & { raceSum: number; raceCount: number; eventIds: Set<number>; poleIds: Set<number> }>();
  const entry = (key: string) => {
    let value = stats.get(key);
    if (!value) {
      value = { ...emptyStats(), raceSum: 0, raceCount: 0, eventIds: new Set(), poleIds: new Set() };
      stats.set(key, value);
    }
    return value;
  };
  for (const result of results) {
    const value = entry(result.key);
    value.licensePoints += result.licensePoints;
    if (result.session === "QUALIFYING") {
      if (result.position !== null && result.position > 0 && result.status !== "DSQ" && result.status !== "DNS") {
        value.bestQualifying = value.bestQualifying === null ? result.position : Math.min(value.bestQualifying, result.position);
        if (result.position === 1) value.poleIds.add(result.raceId);
      }
      continue;
    }
    if (result.session !== "RACE") continue;
    if (result.status !== "DNS") value.eventIds.add(result.raceId);
    if (result.polePosition) value.poleIds.add(result.raceId);
    if (result.fastestLap) value.fastestLaps += 1;
    if (result.status === "DSQ") value.dsq += 1;
    else if (result.status === "DNF" || result.status === "RETIRED") value.dnf += 1;
    if (!classified(result.status) || result.position === null || result.position <= 0) continue;
    const position = result.position;
    if (position === 1) value.p1 += 1;
    if (position === 2) value.p2 += 1;
    if (position === 3) value.p3 += 1;
    if (position <= 5) value.top5 += 1;
    if (position <= 10) value.top10 += 1;
    value.bestRace = value.bestRace === null ? position : Math.min(value.bestRace, position);
    value.raceSum += position;
    value.raceCount += 1;
  }
  return new Map([...stats].map(([key, value]) => [key, {
    p1: value.p1, p2: value.p2, p3: value.p3, top5: value.top5, top10: value.top10,
    bestRace: value.bestRace,
    avgRace: value.raceCount ? Math.round((value.raceSum / value.raceCount) * 10) / 10 : null,
    bestQualifying: value.bestQualifying,
    fastestLaps: value.fastestLaps, poles: value.poleIds.size, dnf: value.dnf, dsq: value.dsq,
    licensePoints: value.licensePoints, events: value.eventIds.size,
  }]));
}

/**
 * Position change since the previous round: the current order compared with the
 * order by points without the latest round. Positive = places gained.
 */
export function positionChanges(
  results: readonly StatResult[],
  currentOrder: readonly string[],
): Map<string, number> {
  const rounds = [...new Set(results.map((result) => result.round))].sort((a, b) => a - b);
  if (rounds.length < 2) return new Map(currentOrder.map((key) => [key, 0]));
  const latest = rounds[rounds.length - 1];
  const previousPoints = new Map<string, number>(currentOrder.map((key) => [key, 0]));
  for (const result of results) {
    if (result.round === latest || !previousPoints.has(result.key)) continue;
    previousPoints.set(result.key, previousPoints.get(result.key)! + result.points);
  }
  const currentIndex = new Map(currentOrder.map((key, index) => [key, index]));
  const previousOrder = [...currentOrder].sort((a, b) =>
    previousPoints.get(b)! - previousPoints.get(a)! || currentIndex.get(a)! - currentIndex.get(b)!);
  const previousIndex = new Map(previousOrder.map((key, index) => [key, index]));
  return new Map(currentOrder.map((key, index) => [key, previousIndex.get(key)! - index]));
}

/** Column values in the order of {@link standingStatColumns}. */
export const standingStatColumns = ["P1", "P2", "P3", "TOP 5", "TOP 10", "BEST R", "AVG R", "BEST Q", "FL", "POLE", "DNF", "DSQ", "SP", "RENNEN"] as const;
export const teamStatColumns = ["P1", "P2", "P3", "TOP 5", "TOP 10", "BEST R", "BEST Q", "FL", "POLE", "DNF", "RENNEN"] as const;

const count = (value: number) => (value > 0 ? String(value) : "");
const place = (value: number | null) => (value === null ? "" : `P${value}`);

export function driverStatValues(stats: StandingStats): string[] {
  return [count(stats.p1), count(stats.p2), count(stats.p3), count(stats.top5), count(stats.top10), place(stats.bestRace),
    stats.avgRace === null ? "" : `P${stats.avgRace.toFixed(1)}`, place(stats.bestQualifying), count(stats.fastestLaps),
    count(stats.poles), count(stats.dnf), count(stats.dsq), count(stats.licensePoints), String(stats.events)];
}

export function teamStatValues(stats: StandingStats): string[] {
  return [count(stats.p1), count(stats.p2), count(stats.p3), count(stats.top5), count(stats.top10), place(stats.bestRace),
    place(stats.bestQualifying), count(stats.fastestLaps), count(stats.poles), count(stats.dnf), String(stats.events)];
}
