/**
 * "Screenshot einlesen" in the Ergebnis-Center: reads game result screens
 * (qualifying, sprint, race), matches the gamertags to the league drivers and
 * builds result drafts. Pure functions only.
 */

import { QualifyingFormat, ResultSession, ResultStatus } from "@/domain";
import { formatTiming, parseFastestLapInput, parseGapInput } from "./result-engine";

export type ScreenshotKind = "race" | "sprint" | "qualifying" | "other";

const NOTE_PREFIX = "Screenshot: ";
const NOTE_SUFFIX = " – bitte Fahrer wählen";

/** Note kept on a row whose gamertag is not (yet) a driver of the app. */
export function screenshotNote(gamertag: string): string {
  return `${NOTE_PREFIX}${gamertag}${NOTE_SUFFIX}`;
}

/** The gamertag of such a row, so the editor can show it in the driver field. */
export function screenshotGamertag(notes: string | null | undefined): string | null {
  if (!notes?.startsWith(NOTE_PREFIX) || !notes.endsWith(NOTE_SUFFIX)) return null;
  return notes.slice(NOTE_PREFIX.length, notes.length - NOTE_SUFFIX.length).trim() || null;
}

export type ScreenshotRow = {
  /** Number as text, or DNF / DNS / DSQ */
  position: string;
  driver: string;
  team: string;
  /** Absolute time: race = winner's total time, qualifying = best lap. Never a "+" gap. */
  time: string;
  /** Gap as shown ("+0.545", "+1 Lap"); empty for the leader. */
  gap: string;
  bestLap: string;
  q1: string;
  q2: string;
  q3: string;
  uncertain: boolean;
};

export type ScreenshotReading = { kind: ScreenshotKind; rows: ScreenshotRow[] };

export type LeagueDriver = { id: number; name: string; number: number; discordName: string | null; eaName?: string | null; teamId: number | null };
export type LeagueTeam = { id: number; name: string; shortName: string };

const rowProperties = {
  position: { type: "string", description: "Position as a number (\"1\"), or DNF, DNS or DSQ." },
  driver: { type: "string", description: "Driver name / gamertag exactly as shown, or the matching known name." },
  team: { type: ["string", "null"], description: "Team as shown, or null." },
  time: { type: ["string", "null"], description: "ABSOLUTE time only (e.g. 1:32.835 or 45:12.345). Qualifying: best lap. Race: total race time. Never a value starting with +. null if the row only shows a gap." },
  gap: { type: ["string", "null"], description: "Gap value starting with + exactly as shown (e.g. +0.545, +1 Lap), null if none (pole / winner)." },
  bestLap: { type: ["string", "null"], description: "Race: best lap time column (e.g. 1:32.456), or null." },
  q1: { type: ["string", "null"], description: "Qualifying Q1 time if separate Q1/Q2/Q3 columns are shown, else null." },
  q2: { type: ["string", "null"], description: "Qualifying Q2 time, else null." },
  q3: { type: ["string", "null"], description: "Qualifying Q3 time, else null." },
  uncertain: { type: "boolean", description: "true if the name, position or a time was hard to read." },
} as const;

export const screenshotToolSchema = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: ["race", "sprint", "qualifying", "other"],
      description: "race = Grand Prix race result, sprint = sprint race result, qualifying = qualifying result, other = anything else.",
    },
    rows: { type: "array", description: "Every driver row in screen order. Never invent rows.", items: { type: "object", properties: rowProperties, required: ["position", "driver", "uncertain"] } },
  },
  required: ["kind", "rows"],
} as const;

export const screenshotGeminiSchema = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["race", "sprint", "qualifying", "other"] },
    rows: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          position: { type: "STRING" },
          driver: { type: "STRING" },
          team: { type: "STRING", nullable: true },
          time: { type: "STRING", nullable: true },
          gap: { type: "STRING", nullable: true },
          bestLap: { type: "STRING", nullable: true },
          q1: { type: "STRING", nullable: true },
          q2: { type: "STRING", nullable: true },
          q3: { type: "STRING", nullable: true },
          uncertain: { type: "BOOLEAN" },
        },
        required: ["position", "driver", "uncertain"],
      },
    },
  },
  required: ["kind", "rows"],
} as const;

export function screenshotPrompt(input: { league: string; race: string; knownDrivers: readonly string[] }): string {
  const known = input.knownDrivers.length
    ? `\n\nDrivers of this league (use exactly this spelling when a row clearly is one of them, otherwise keep the name as shown):\n${input.knownDrivers.join(" | ")}`
    : "";
  return [
    `This screenshot comes from the F1 video game, league ${input.league}, event ${input.race}.`,
    "Decide what it shows:",
    "- qualifying: qualifying classification (lap times, Q1/Q2/Q3 or one best time, no race time).",
    "- sprint: sprint race classification (often says SPRINT).",
    "- race: Grand Prix race classification (race time / gaps, points, pit stops).",
    "- other: anything else (then return no rows).",
    "Read every driver row in screen order, slowly and carefully:",
    "- position: the number in the position column; retired / DNF / \"Ausgeschieden\" → DNF, did not start → DNS, disqualified → DSQ.",
    "- driver: copy the name character by character. Pay attention to 0 (zero) vs O, 1 vs l vs I, 5 vs S.",
    "- time: ONLY absolute times like 1:32.835 (qualifying best lap) or 45:12.345 (race total). If the row shows +0.545 instead, put that into gap and leave time null.",
    "- gap: values starting with + (e.g. +0.545, +1 Lap). The leader/pole row has no gap.",
    "- bestLap: best lap column of a race, e.g. 1:32.456.",
    "- Use q1/q2/q3 only if the screen has those separate columns.",
    "- Every driver appears only once. Do not invent, merge or skip drivers. Answer only with the requested structure.",
  ].join("\n") + known;
}

function text(value: unknown, max = 160): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Status/position of one row; null when unreadable. */
export function screenshotPosition(value: string): { position: number | null; status: ResultStatus } | null {
  const clean = value.trim().toLowerCase().replace(/^p\s*/, "").replace(/\.$/, "");
  if (/^\d{1,2}$/.test(clean) && Number(clean) >= 1) return { position: Number(clean), status: ResultStatus.Finished };
  if (/^(dnf|ret|nc|ausfall|ausgeschieden|retired)$/.test(clean)) return { position: null, status: ResultStatus.Dnf };
  if (/^(dns|nicht gestartet)$/.test(clean)) return { position: null, status: ResultStatus.Dns };
  if (/^(dsq|disq|disqualifiziert)$/.test(clean)) return { position: null, status: ResultStatus.Dsq };
  return null;
}

export function parseScreenshotReading(value: unknown): ScreenshotReading | null {
  const input = value as { kind?: unknown; rows?: unknown } | null;
  if (!input || !Array.isArray(input.rows)) return null;
  const kind: ScreenshotKind = input.kind === "qualifying" || input.kind === "sprint" || input.kind === "other" ? input.kind : "race";
  const rows = input.rows.slice(0, 40).flatMap((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    const driver = text(row.driver);
    if (!driver) return [];
    const position = text(row.position, 8);
    return [{
      position,
      driver,
      team: text(row.team),
      time: text(row.time, 40),
      gap: text(row.gap, 40),
      bestLap: text(row.bestLap, 40),
      q1: text(row.q1, 40),
      q2: text(row.q2, 40),
      q3: text(row.q3, 40),
      uncertain: row.uncertain === true || !screenshotPosition(position),
    }];
  });
  return { kind, rows };
}

export function screenshotSession(kind: ScreenshotKind): ResultSession | null {
  if (kind === "qualifying") return ResultSession.Qualifying;
  if (kind === "sprint") return ResultSession.Sprint;
  if (kind === "race") return ResultSession.Race;
  return null;
}

function nameKey(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Like nameKey, but letters/digits that OCR mixes up count as the same (0/O, 1/l/I, 5/S, 8/B, 2/Z). */
export function looseNameKey(value: string): string {
  return nameKey(value).replace(/0/g, "o").replace(/[1i]/g, "l").replace(/5/g, "s").replace(/8/g, "b").replace(/2/g, "z");
}

/** Same gamertag, allowing for one misread character in longer names. */
export function sameGamertag(a: string, b: string): boolean {
  const left = looseNameKey(a);
  const right = looseNameKey(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return Math.min(left.length, right.length) >= 6 && editDistance(left, right) <= 1;
}

function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}

/**
 * Finds the league driver behind a gamertag: exact name / Discord name first,
 * then "contains" and finally a close spelling. Ambiguous matches return null.
 */
export function matchScreenshotDriver<T extends LeagueDriver>(name: string, drivers: readonly T[]): T | null {
  const key = looseNameKey(name);
  if (key.length < 2) return null;
  const candidates = (test: (value: string) => boolean) => {
    const found = drivers.filter((driver) => [driver.eaName ?? "", driver.name, driver.discordName ?? ""].some((value) => {
      const other = looseNameKey(value);
      return other.length >= 2 && test(other);
    }));
    return found.length === 1 ? found[0] : found.length > 1 ? undefined : null;
  };
  const exact = candidates((other) => other === key);
  if (exact !== null) return exact ?? null;
  const contains = candidates((other) => (key.length >= 4 && other.includes(key)) || (other.length >= 4 && key.includes(other)));
  if (contains !== null) return contains ?? null;
  const close = candidates((other) => editDistance(key, other) <= Math.max(1, Math.floor(Math.max(key.length, other.length) * 0.2)));
  return close ?? null;
}

/**
 * How close a typed / read name is to a driver (0 = contains it, higher = less similar).
 * Used to list "similar drivers" when a gamertag matches nobody exactly.
 */
export function driverSimilarity(query: string, driver: { name: string; discordName: string | null; eaName?: string | null }): number {
  const key = nameKey(query);
  if (!key) return 0;
  return Math.min(...[driver.eaName ?? "", driver.name, driver.discordName ?? ""].map((value) => {
    const other = nameKey(value);
    if (!other) return Number.POSITIVE_INFINITY;
    if (other.includes(key) || key.includes(other)) return 0;
    return editDistance(key, other) / Math.max(key.length, other.length);
  }));
}

export function matchScreenshotTeam(name: string, teams: readonly LeagueTeam[]): LeagueTeam | null {
  const key = nameKey(name);
  if (key.length < 2) return null;
  const found = teams.filter((team) => {
    const full = nameKey(team.name);
    const short = nameKey(team.shortName);
    return full === key || short === key || (key.length >= 4 && (full.includes(key) || key.includes(full)));
  });
  return found.length === 1 ? found[0] : null;
}

/**
 * Several screenshots of the same session (e.g. P1–14 and P5–19) become one list.
 * The same driver (also when one picture shows "Lenny0" and the other "LennyO") is kept
 * once, and the details of both pictures are combined (absolute time + gap, best lap …).
 */
export function mergeScreenshotRows(readings: readonly ScreenshotRow[][]): { rows: ScreenshotRow[]; merged: string[] } {
  const rows: ScreenshotRow[] = [];
  const merged: string[] = [];
  for (const reading of readings) {
    for (const row of reading) {
      const index = rows.findIndex((existing) => sameGamertag(existing.driver, row.driver));
      if (index < 0) {
        rows.push({ ...row });
        continue;
      }
      const existing = rows[index];
      if (existing.driver !== row.driver) merged.push(`${existing.driver} = ${row.driver}`);
      rows[index] = {
        ...existing,
        position: screenshotPosition(existing.position) ? existing.position : row.position,
        team: existing.team || row.team,
        time: lapText(existing.time) ? existing.time : lapText(row.time) ? row.time : existing.time || row.time,
        gap: existing.gap || row.gap,
        bestLap: lapText(existing.bestLap) ? existing.bestLap : row.bestLap,
        q1: existing.q1 || row.q1,
        q2: existing.q2 || row.q2,
        q3: existing.q3 || row.q3,
        uncertain: existing.uncertain && row.uncertain,
      };
    }
  }
  const order = (row: ScreenshotRow) => screenshotPosition(row.position)?.position ?? 1000;
  return { rows: rows.sort((a, b) => order(a) - order(b)), merged };
}

/** Only real lap / race times ("1:32.835", "45:12.345"); gaps like "+0.545" are refused. */
function lapText(value: string): string {
  const clean = value.replace(",", ".").trim();
  if (!/^(\d{1,2}:)?\d{1,2}:\d{2}\.\d{1,3}$/.test(clean)) return "";
  return parseFastestLapInput(clean) !== null ? clean : "";
}

/** "+0.545" / "+1:02.100" → milliseconds; laps or text → null. */
function gapMilliseconds(value: string): number | null {
  const clean = value.replace(",", ".").replace(/^\+\s*/, "").trim();
  if (!/^(\d{1,2}:)?\d{1,3}\.\d{1,3}$/.test(clean)) return null;
  return parseFastestLapInput(clean);
}

/** "+1 Lap", "1L", "+2 Runden" → "+1 Runde"; times stay; winner → "Sieger". */
export function screenshotGap(value: string, isWinner: boolean): string {
  if (isWinner) return "Sieger";
  const clean = value.replace(",", ".").trim();
  const laps = /^\+?\s*(\d+)\s*(l|lap|laps|rnd|runde|runden)$/i.exec(clean);
  if (laps) return `+${laps[1]} ${laps[1] === "1" ? "Runde" : "Runden"}`;
  const time = clean.startsWith("+") ? clean : clean ? `+${clean}` : "";
  return time && parseGapInput(time) ? time : "";
}

export type ScreenshotDraftRow = {
  driverId: number | null;
  representedTeamId: number | null;
  expectedDriverId: null;
  position: number;
  startingPosition: number | null;
  status: ResultStatus;
  gapInput: string;
  fastestLapInput: string;
  qualifyingTimeInput: string;
  qualifyingLaps: number;
  q1TimeInput: string;
  q1Laps: number;
  q2TimeInput: string;
  q2Laps: number;
  q3TimeInput: string;
  q3Laps: number;
  tireCompound: string;
  legacyFastestLap: boolean;
  polePosition: boolean;
  lapsCompleted: number;
  manualOverride: boolean;
  manualPenaltySeconds: number;
  manualDisqualified: boolean;
  licensePoints: number;
  gridPenalty: number;
  manualOverrideReason: null;
  notes: string | null;
  substitute: boolean;
};

export type ScreenshotDraft = {
  session: ResultSession;
  qualifyingFormat: QualifyingFormat | null;
  rows: ScreenshotDraftRow[];
  /** Position shown on the screenshot for each row (null for DNF/DNS/DSQ). */
  screenPositions: (number | null)[];
  matched: number;
  unmatched: string[];
  uncertain: number;
  /** Things to check before publishing (merged duplicates, odd times, missing positions …). */
  warnings: string[];
};

/**
 * Builds the editor draft for one session. Unknown gamertags stay as rows without a
 * driver (the name is kept in the notes) so nothing read from the screen gets lost.
 */
export function buildScreenshotDraft(input: {
  session: ResultSession;
  rows: readonly ScreenshotRow[];
  drivers: readonly LeagueDriver[];
  teams: readonly LeagueTeam[];
  /** Qualifying positions by driver id (for the race grid) */
  grid?: ReadonlyMap<number, number>;
  /** Format already chosen for this qualifying, if any */
  qualifyingFormat?: QualifyingFormat | null;
  /** Pole time already in the draft (when a further picture only shows P15 onwards with gaps). */
  poleTime?: string | null;
}): ScreenshotDraft {
  const qualifying = input.session === ResultSession.Qualifying;
  const partsShown = input.rows.filter((row) => row.q2 || row.q3).length > 0;
  const qualifyingFormat = qualifying ? input.qualifyingFormat ?? (partsShown ? QualifyingFormat.Full : QualifyingFormat.Short) : null;
  const used = new Set<number>();
  const unmatched: string[] = [];
  const warnings: string[] = [];
  let matched = 0;

  // Qualifying: pole time + gap gives the lap time of rows that only show "+0.545".
  const poleRow = input.rows.find((row) => screenshotPosition(row.position)?.position === 1) ?? input.rows[0];
  const shownPole = poleRow && screenshotPosition(poleRow.position)?.position === 1 ? lapText(poleRow.time) : "";
  const poleText = shownPole || lapText(input.poleTime ?? "");
  const poleMs = qualifying && poleText ? parseFastestLapInput(poleText) : null;
  const absoluteLap = (row: ScreenshotRow): string => {
    const direct = lapText(row.time);
    if (direct) return direct;
    const gap = gapMilliseconds(row.gap || (row.time.trim().startsWith("+") ? row.time : ""));
    return poleMs !== null && gap !== null ? formatTiming(poleMs + gap) : "";
  };
  // Race: a list with total times for everyone gets its gaps from the winner's time.
  const winnerRow = !qualifying ? input.rows.find((row) => screenshotPosition(row.position)?.position === 1) : undefined;
  const winnerMs = winnerRow ? raceTimeMilliseconds(winnerRow.time) : null;
  const raceGap = (row: ScreenshotRow, isWinner: boolean): string => {
    if (isWinner) return "Sieger";
    const shown = row.gap || (row.time.trim().startsWith("+") ? row.time : "");
    if (shown) return screenshotGap(shown, false);
    const total = raceTimeMilliseconds(row.time);
    return winnerMs !== null && total !== null && total >= winnerMs ? `+${formatTiming(total - winnerMs)}` : "";
  };

  const rows = input.rows.map((row, index): ScreenshotDraftRow => {
    const parsed = screenshotPosition(row.position) ?? { position: null, status: ResultStatus.Finished };
    const candidate = matchScreenshotDriver(row.driver, input.drivers);
    const driver = candidate && !used.has(candidate.id) ? candidate : null;
    if (candidate && !driver) warnings.push(`${row.driver} sieht aus wie ${candidate.name}, der schon weiter oben steht – bitte prüfen.`);
    if (driver) {
      used.add(driver.id);
      matched += 1;
    } else unmatched.push(row.driver);
    // Teamschmiede: a driver can drive for another team when needed – the team on the
    // screenshot wins (team points go there), his own team is only the fallback.
    const shownTeam = row.team ? matchScreenshotTeam(row.team, input.teams) : null;
    const team = shownTeam?.id ?? driver?.teamId ?? null;
    if (driver && shownTeam && driver.teamId && shownTeam.id !== driver.teamId) {
      const own = input.teams.find((item) => item.id === driver.teamId);
      warnings.push(`${driver.name} fährt laut Bild für ${shownTeam.name}${own ? ` (in der App: ${own.name})` : ""} – Teampunkte gehen an ${shownTeam.name}.`);
    }
    const isWinner = !qualifying && parsed.position === 1;
    const lap = qualifying ? absoluteLap(row) : "";
    const noTime = qualifying && !lap && !lapText(row.q1);
    return {
      driverId: driver?.id ?? null,
      representedTeamId: team,
      expectedDriverId: null,
      position: index + 1,
      startingPosition: !qualifying && driver ? input.grid?.get(driver.id) ?? null : null,
      status: qualifying && noTime && parsed.status === ResultStatus.Finished ? ResultStatus.Dnf : parsed.status,
      gapInput: qualifying ? "" : parsed.status === ResultStatus.Finished ? raceGap(row, isWinner) : "",
      fastestLapInput: qualifying ? "" : lapText(row.bestLap),
      qualifyingTimeInput: qualifying && qualifyingFormat === QualifyingFormat.Short ? lap : "",
      qualifyingLaps: 0,
      q1TimeInput: qualifying && qualifyingFormat === QualifyingFormat.Full ? lapText(row.q1) || lap : "",
      q1Laps: 0,
      q2TimeInput: qualifying && qualifyingFormat === QualifyingFormat.Full ? lapText(row.q2) : "",
      q2Laps: 0,
      q3TimeInput: qualifying && qualifyingFormat === QualifyingFormat.Full ? lapText(row.q3) : "",
      q3Laps: 0,
      tireCompound: "",
      legacyFastestLap: false,
      polePosition: false,
      lapsCompleted: 0,
      manualOverride: false,
      manualPenaltySeconds: 0,
      manualDisqualified: false,
      licensePoints: 0,
      gridPenalty: 0,
      manualOverrideReason: null,
      notes: driver ? null : screenshotNote(row.driver),
      substitute: false,
    };
  });
  // Plausibility: every place once, no holes, qualifying times getting slower down the list.
  const positions = input.rows.map((row) => screenshotPosition(row.position)?.position ?? null).filter((value): value is number => value !== null);
  const duplicates = [...new Set(positions.filter((value, index) => positions.indexOf(value) !== index))];
  if (duplicates.length) warnings.push(`Platz ${duplicates.join(", ")} steht mehrfach auf den Bildern – bitte Reihenfolge prüfen.`);
  if (positions.length) {
    const lowest = Math.min(...positions);
    const missing = Array.from({ length: Math.max(...positions) - lowest + 1 }, (_, index) => lowest + index).filter((value) => !positions.includes(value));
    if (missing.length) warnings.push(`Platz ${missing.join(", ")} fehlt – ist ein Bild abgeschnitten?`);
  }
  if (qualifying) {
    let previous: { ms: number; driver: string } | null = null;
    for (const [index, row] of rows.entries()) {
      const ms = row.qualifyingTimeInput ? parseFastestLapInput(row.qualifyingTimeInput) : null;
      if (ms === null || row.status !== ResultStatus.Finished) continue;
      if (previous && ms < previous.ms) warnings.push(`P${index + 1} ${input.rows[index].driver} ist schneller als ${previous.driver} davor – Zeit oder Reihenfolge prüfen.`);
      previous = { ms, driver: input.rows[index].driver };
    }
    const timeless = rows.filter((row, index) => !row.qualifyingTimeInput && !row.q1TimeInput && screenshotPosition(input.rows[index].position)?.status === ResultStatus.Finished).length;
    if (timeless && poleMs === null) warnings.push("Ohne Pole-Zeit konnten Zeiten aus dem Abstand nicht berechnet werden – lade das Bild mit P1 mit hoch.");
  }
  for (const row of input.rows) if (row.uncertain) warnings.push(`Unsicher gelesen: ${row.position || "?"} ${row.driver}`);

  return {
    session: input.session,
    qualifyingFormat,
    rows,
    screenPositions: input.rows.map((row) => screenshotPosition(row.position)?.position ?? null),
    matched,
    unmatched,
    uncertain: input.rows.filter((row) => row.uncertain).length,
    warnings,
  };
}

/** "1:23:45.678", "45:12.345" → milliseconds. */
function raceTimeMilliseconds(value: string): number | null {
  const match = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(value.trim());
  if (!match) return null;
  const [, hours = "0", minutes, seconds, fraction] = match;
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(fraction.padEnd(3, "0"));
}

/** Last safety net: one row per driver and per gamertag, positions 1…n. */
export function dedupeDraftRows<T extends MergeableRow>(rows: readonly T[]): { rows: T[]; removed: string[] } {
  const kept: T[] = [];
  const removed: string[] = [];
  for (const row of [...rows].sort((a, b) => a.position - b.position)) {
    const tag = screenshotGamertag(row.notes);
    const duplicate = kept.some((other) => (row.driverId !== null && other.driverId === row.driverId)
      || (tag !== null && screenshotGamertag(other.notes) !== null && sameGamertag(tag, screenshotGamertag(other.notes)!)));
    if (duplicate) removed.push(tag ?? `Fahrer #${row.driverId}`);
    else kept.push(row);
  }
  return { rows: kept.map((row, index) => ({ ...row, position: index + 1 })), removed };
}

/** A further screenshot continues the list (e.g. P15–P22) instead of starting at P1. */
export function continuesList(screenPositions: readonly (number | null)[]): boolean {
  const numbers = screenPositions.filter((position): position is number => position !== null);
  return numbers.length ? Math.min(...numbers) > 1 : screenPositions.length > 0;
}

type MergeableRow = { position: number; driverId: number | null; notes?: string | null };

/**
 * Adds the rows of a further screenshot to the existing draft: rows from P(first new) on
 * and the same drivers are replaced, everything above stays. Positions are renumbered.
 */
export function appendScreenshotRows<T extends MergeableRow>(existing: readonly T[], added: readonly T[], screenPositions: readonly (number | null)[]): T[] {
  const numbers = screenPositions.filter((position): position is number => position !== null);
  const firstNew = numbers.length ? Math.min(...numbers) : Number.POSITIVE_INFINITY;
  const addedDrivers = new Set(added.flatMap((row) => (row.driverId ? [row.driverId] : [])));
  const addedTags = added.flatMap((row) => {
    const tag = screenshotGamertag(row.notes);
    return tag ? [tag] : [];
  });
  const kept = [...existing]
    .sort((a, b) => a.position - b.position)
    .filter((row) => row.position < firstNew)
    .filter((row) => !(row.driverId && addedDrivers.has(row.driverId)))
    .filter((row) => {
      const tag = screenshotGamertag(row.notes);
      return !tag || !addedTags.some((other) => sameGamertag(tag, other));
    });
  const ordered = added.map((row, index) => ({ row, order: screenPositions[index] ?? 1000 + index }));
  return [...kept.map((row) => ({ row, order: row.position })), ...ordered]
    .sort((a, b) => a.order - b.order)
    .map(({ row }, index) => ({ ...row, position: index + 1 }));
}
