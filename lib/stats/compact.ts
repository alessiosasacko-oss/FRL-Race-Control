// Compact form of the statistics entries for the data cache.
// Thousands of archive + live results as plain objects would exceed the 2 MB limit of
// Next's data cache; repeating strings go into one table and each entry becomes a short tuple.
import type { StatsEntry } from "./aggregate";

const KINDS: StatsEntry["kind"][] = ["race", "sprint", "pole"];

/** [driverKey, driverId, driverName, league, season, seasonOrder, raceKey, kind, position, status, fastestLap, points, team, countryCode] */
type Row = [number, number, number, number, number, number, number, number, number, number, 0 | 1, number, number, number];

export type CompactStats = { strings: string[]; rows: Row[] };

export function compactStats(entries: readonly StatsEntry[]): CompactStats {
  const strings: string[] = [];
  const index = new Map<string, number>();
  // -1 stands for null.
  const ref = (value: string | null): number => {
    if (value === null) return -1;
    let id = index.get(value);
    if (id === undefined) {
      id = strings.length;
      strings.push(value);
      index.set(value, id);
    }
    return id;
  };
  const rows = entries.map(
    (entry): Row => [
      ref(entry.driverKey),
      entry.driverId ?? -1,
      ref(entry.driverName),
      ref(entry.league),
      ref(entry.season),
      entry.seasonOrder,
      ref(entry.raceKey),
      KINDS.indexOf(entry.kind),
      entry.position ?? -1,
      ref(entry.status),
      entry.fastestLap ? 1 : 0,
      entry.points,
      ref(entry.team),
      ref(entry.countryCode),
    ],
  );
  return { strings, rows };
}

export function expandStats({ strings, rows }: CompactStats): StatsEntry[] {
  const text = (id: number): string | null => (id < 0 ? null : strings[id]);
  return rows.map((row) => ({
    driverKey: strings[row[0]],
    driverId: row[1] < 0 ? null : row[1],
    driverName: strings[row[2]],
    league: strings[row[3]],
    season: strings[row[4]],
    seasonOrder: row[5],
    raceKey: strings[row[6]],
    kind: KINDS[row[7]],
    position: row[8] < 0 ? null : row[8],
    status: strings[row[9]],
    fastestLap: row[10] === 1,
    points: row[11],
    team: text(row[12]),
    countryCode: text(row[13]),
  }));
}
