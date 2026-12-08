export type H2HSession = "RACE" | "SPRINT" | "QUALIFYING";
export type H2HStatus = "FINISHED" | "DNF" | "DNS" | "DSQ" | "RETIRED";

export type H2HResultRow = {
  raceId: number;
  raceName: string;
  round: number;
  session: H2HSession;
  position: number | null;
  status: H2HStatus;
  points: number;
  fastestLap: boolean;
  pole: boolean;
};

export type H2HDriverStats = {
  points: number;
  races: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  dnfs: number;
  avgFinish: number | null;
};

export type H2HDuelRace = { raceId: number; raceName: string; round: number; a: number | null; b: number | null; winner: "a" | "b" | null };
export type H2HDuel = { a: number; b: number; races: H2HDuelRace[] };

const classified = (row: H2HResultRow) => row.status === "FINISHED" && row.position !== null;

export function driverStats(rows: readonly H2HResultRow[]): H2HDriverStats {
  const races = rows.filter((row) => row.session === "RACE");
  const finishes = races.filter(classified).map((row) => row.position as number);
  return {
    points: Math.round(rows.reduce((sum, row) => sum + row.points, 0) * 10) / 10,
    races: races.length,
    wins: finishes.filter((position) => position === 1).length,
    podiums: finishes.filter((position) => position <= 3).length,
    poles: rows.filter((row) => row.pole || (row.session === "QUALIFYING" && row.position === 1)).reduce((ids, row) => ids.add(row.raceId), new Set<number>()).size,
    fastestLaps: races.filter((row) => row.fastestLap).length,
    dnfs: races.filter((row) => row.status !== "FINISHED").length,
    avgFinish: finishes.length ? Math.round((finishes.reduce((sum, position) => sum + position, 0) / finishes.length) * 10) / 10 : null,
  };
}

/** Who finished ahead in each race both took part in. Not classified loses against classified. */
export function duel(rowsA: readonly H2HResultRow[], rowsB: readonly H2HResultRow[], session: H2HSession): H2HDuel {
  const bByRace = new Map(rowsB.filter((row) => row.session === session).map((row) => [row.raceId, row]));
  const races: H2HDuelRace[] = [];
  for (const a of rowsA.filter((row) => row.session === session)) {
    const b = bByRace.get(a.raceId);
    if (!b) continue;
    const aRank = session === "QUALIFYING" ? a.position : classified(a) ? a.position : null;
    const bRank = session === "QUALIFYING" ? b.position : classified(b) ? b.position : null;
    const winner = aRank === null && bRank === null ? null : bRank === null || (aRank !== null && aRank < bRank) ? "a" : "b";
    races.push({ raceId: a.raceId, raceName: a.raceName, round: a.round, a: a.position, b: b.position, winner });
  }
  races.sort((x, y) => x.round - y.round);
  return { a: races.filter((race) => race.winner === "a").length, b: races.filter((race) => race.winner === "b").length, races };
}

/** Bar widths for the mirrored comparison; `lowerIsBetter` for averages. */
export function barShares(a: number | null, b: number | null, lowerIsBetter = false): [number, number] {
  if (a === null && b === null) return [0, 0];
  if (lowerIsBetter) {
    const inv = (value: number | null) => (value === null || value <= 0 ? 0 : 1 / value);
    const max = Math.max(inv(a), inv(b));
    return max ? [Math.round((inv(a) / max) * 100), Math.round((inv(b) / max) * 100)] : [0, 0];
  }
  const max = Math.max(a ?? 0, b ?? 0);
  return max ? [Math.round(((a ?? 0) / max) * 100), Math.round(((b ?? 0) / max) * 100)] : [0, 0];
}
