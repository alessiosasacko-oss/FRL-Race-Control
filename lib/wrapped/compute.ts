/**
 * FRL Wrapped: a driver's season in numbers, computed from published results.
 * Pure functions – the database rows are mapped to WrappedRow in queries.ts.
 */

export type WrappedSession = "RACE" | "SPRINT" | "QUALIFYING";
export type WrappedStatus = "FIN" | "DNF" | "DNS" | "DSQ";

export type WrappedRow = {
  raceId: number;
  round: number;
  raceName: string;
  countryCode: string | null;
  leagueCode: string;
  session: WrappedSession;
  driverId: number;
  driverName: string;
  teamId: number;
  teamName: string;
  teamColor: string | null;
  position: number | null;
  startingPosition: number | null;
  status: WrappedStatus;
  fastestLap: boolean;
  pole: boolean;
  points: number;
  penaltySeconds: number;
  licensePoints: number;
};

export type WrappedStanding = {
  driverId: number;
  leagueCode: string;
  position: number;
  points: number;
};

export type WrappedRace = {
  round: number;
  raceName: string;
  countryCode: string | null;
  position: number | null;
  status: WrappedStatus;
};

export type DriverWrapped = {
  driverId: number;
  driverName: string;
  league: string;
  team: { name: string; color: string | null };
  races: number;
  sprints: number;
  points: number;
  standing: { position: number; of: number } | null;
  /** Share of the league's drivers that finished the championship behind this driver. */
  betterThanPercent: number | null;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  pointsFinishes: number;
  dnfs: number;
  avgFinish: number | null;
  avgQuali: number | null;
  bestResult: (WrappedRace & { position: number }) | null;
  biggestClimb: { gained: number; from: number; to: number; raceName: string; countryCode: string | null } | null;
  positionsGained: number;
  teammate: { name: string; raceAhead: number; raceBehind: number; qualiAhead: number; qualiBehind: number } | null;
  rival: { name: string; battles: number } | null;
  /** null when the source has no penalty data (former seasons from the archive). */
  penalties: { count: number; seconds: number; licensePoints: number } | null;
  persona: { title: string; text: string };
  timeline: WrappedRace[];
};

const raceKey = (row: WrappedRow) => `${row.raceId}:${row.leagueCode}`;

function mostCommon<T>(values: readonly T[]): T | undefined {
  const counts = new Map<T, number>();
  let best: T | undefined;
  let bestCount = 0;
  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

/** Who finished ahead in one session: classified beats unclassified, then the lower position. */
function ahead(me: WrappedRow, other: WrappedRow): boolean | null {
  const meIn = me.status === "FIN" && me.position !== null;
  const otherIn = other.status === "FIN" && other.position !== null;
  if (meIn && otherIn) return (me.position as number) < (other.position as number);
  if (meIn !== otherIn) return meIn;
  return null;
}

function persona(wrapped: Omit<DriverWrapped, "persona">): { title: string; text: string } {
  if (wrapped.standing?.position === 1) {
    return { title: "Der Champion", text: "Ganz oben. Diese Saison gehörte dir." };
  }
  if (wrapped.wins >= 3) {
    return { title: "Der Seriensieger", text: `${wrapped.wins} Siege – wenn es zählt, stehst du ganz vorne.` };
  }
  if (wrapped.poles >= 3 || (wrapped.avgQuali !== null && wrapped.avgFinish !== null && wrapped.avgQuali + 2 <= wrapped.avgFinish)) {
    return { title: "Der Qualifying-Spezialist", text: "Auf eine schnelle Runde bist du kaum zu schlagen." };
  }
  if (wrapped.races > 0 && wrapped.positionsGained / wrapped.races >= 2) {
    return { title: "Der Aufholjäger", text: "Egal von wo du startest – nach vorne geht's immer." };
  }
  if (wrapped.races >= 3 && wrapped.dnfs === 0) {
    return { title: "Der Zuverlässige", text: "Jedes Rennen ins Ziel gebracht. Konstanz gewinnt Meisterschaften." };
  }
  if (wrapped.races >= 3 && wrapped.penalties && wrapped.penalties.count === 0) {
    return { title: "Der Saubermann", text: "Keine einzige Strafe. Hart, aber fair." };
  }
  return { title: "Der Kämpfer", text: "Du hast nie aufgegeben – und das hat man gesehen." };
}

export function computeDriverWrapped(
  rows: readonly WrappedRow[],
  driverId: number,
  standings: readonly WrappedStanding[] = [],
  options: { penaltiesKnown?: boolean } = {},
): DriverWrapped | null {
  const mine = rows.filter((row) => row.driverId === driverId);
  const raceRows = mine.filter((row) => row.session === "RACE");
  const started = raceRows.filter((row) => row.status !== "DNS");
  if (started.length === 0) return null;

  const sprintRows = mine.filter((row) => row.session === "SPRINT" && row.status !== "DNS");
  const qualiRows = mine.filter((row) => row.session === "QUALIFYING" && row.status !== "DNS" && row.position !== null);
  const classified = started.filter((row) => row.status === "FIN" && row.position !== null);
  const league = mostCommon(started.map((row) => row.leagueCode)) ?? started[0].leagueCode;
  const teamId = mostCommon(started.map((row) => row.teamId)) ?? started[0].teamId;
  const teamRow = started.find((row) => row.teamId === teamId) ?? started[0];
  const qualiByRace = new Map(qualiRows.map((row) => [raceKey(row), row]));

  // Positions gained: start (grid or qualifying) to finish.
  let positionsGained = 0;
  let biggestClimb: DriverWrapped["biggestClimb"] = null;
  for (const row of classified) {
    const from = row.startingPosition ?? qualiByRace.get(raceKey(row))?.position ?? null;
    if (from === null) continue;
    const gained = from - (row.position as number);
    positionsGained += gained;
    if (gained > 0 && (!biggestClimb || gained > biggestClimb.gained)) {
      biggestClimb = { gained, from, to: row.position as number, raceName: row.raceName, countryCode: row.countryCode };
    }
  }

  const best = [...classified].sort((a, b) => (a.position as number) - (b.position as number) || b.points - a.points || a.round - b.round)[0];

  // Teammate duel against the most frequent teammate.
  const teammateIds: number[] = [];
  for (const row of started) {
    for (const other of rows) {
      if (other.session === "RACE" && other.driverId !== driverId && other.teamId === row.teamId && raceKey(other) === raceKey(row)) {
        teammateIds.push(other.driverId);
      }
    }
  }
  const teammateId = mostCommon(teammateIds);
  let teammate: DriverWrapped["teammate"] = null;
  if (teammateId !== undefined) {
    const duel = { raceAhead: 0, raceBehind: 0, qualiAhead: 0, qualiBehind: 0 };
    let name = "";
    for (const row of mine) {
      if (row.session === "SPRINT") continue;
      const other = rows.find((candidate) => candidate.driverId === teammateId && candidate.session === row.session && raceKey(candidate) === raceKey(row));
      if (!other || row.status === "DNS" || other.status === "DNS") continue;
      name = other.driverName;
      const result = ahead(row, other);
      if (result === null) continue;
      if (row.session === "RACE") duel[result ? "raceAhead" : "raceBehind"] += 1;
      else duel[result ? "qualiAhead" : "qualiBehind"] += 1;
    }
    if (name && duel.raceAhead + duel.raceBehind + duel.qualiAhead + duel.qualiBehind > 0) teammate = { name, ...duel };
  }

  // Rival: the driver who most often crossed the line right next to you.
  const battles = new Map<number, { name: string; count: number }>();
  for (const row of classified) {
    for (const other of rows) {
      if (other.session !== "RACE" || other.driverId === driverId || raceKey(other) !== raceKey(row)) continue;
      if (other.status !== "FIN" || other.position === null) continue;
      if (Math.abs(other.position - (row.position as number)) !== 1) continue;
      const entry = battles.get(other.driverId) ?? { name: other.driverName, count: 0 };
      entry.count += 1;
      battles.set(other.driverId, entry);
    }
  }
  const topRival = [...battles.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "de"))[0];
  const rival = topRival && topRival.count >= 2 ? { name: topRival.name, battles: topRival.count } : null;

  const leagueStandings = standings.filter((standing) => standing.leagueCode === league);
  const myStanding = leagueStandings.find((standing) => standing.driverId === driverId);
  const standing = myStanding ? { position: myStanding.position, of: leagueStandings.length } : null;
  const betterThanPercent =
    standing && standing.of > 1 ? Math.round(((standing.of - standing.position) / (standing.of - 1)) * 100) : null;

  const penalized = [...raceRows, ...sprintRows].filter((row) => row.penaltySeconds > 0 || row.licensePoints > 0);

  const base: Omit<DriverWrapped, "persona"> = {
    driverId,
    driverName: started[0].driverName,
    league,
    team: { name: teamRow.teamName, color: teamRow.teamColor },
    races: started.length,
    sprints: sprintRows.length,
    points: Math.round([...raceRows, ...sprintRows].reduce((sum, row) => sum + row.points, 0) * 10) / 10,
    standing,
    betterThanPercent,
    wins: classified.filter((row) => row.position === 1).length,
    podiums: classified.filter((row) => (row.position as number) <= 3).length,
    poles: new Set([
      ...qualiRows.filter((row) => row.position === 1 && row.status === "FIN").map(raceKey),
      ...raceRows.filter((row) => row.pole).map(raceKey),
    ]).size,
    fastestLaps: raceRows.filter((row) => row.fastestLap).length,
    pointsFinishes: started.filter((row) => row.points > 0).length,
    dnfs: started.filter((row) => row.status === "DNF").length,
    avgFinish: average(classified.map((row) => row.position as number)),
    avgQuali: average(qualiRows.map((row) => row.position as number)),
    bestResult: best
      ? { round: best.round, raceName: best.raceName, countryCode: best.countryCode, position: best.position as number, status: best.status }
      : null,
    biggestClimb,
    positionsGained,
    teammate,
    rival,
    penalties: options.penaltiesKnown === false ? null : {
      count: penalized.length,
      seconds: Math.round(penalized.reduce((sum, row) => sum + row.penaltySeconds, 0)),
      licensePoints: penalized.reduce((sum, row) => sum + row.licensePoints, 0),
    },
    timeline: [...raceRows]
      .sort((a, b) => a.round - b.round)
      .map((row) => ({ round: row.round, raceName: row.raceName, countryCode: row.countryCode, position: row.position, status: row.status })),
  };
  return { ...base, persona: persona(base) };
}

/** Every driver with at least one started race in the given rows. */
export function wrappedDriverIds(rows: readonly WrappedRow[]): number[] {
  return [...new Set(rows.filter((row) => row.session === "RACE" && row.status !== "DNS").map((row) => row.driverId))];
}
