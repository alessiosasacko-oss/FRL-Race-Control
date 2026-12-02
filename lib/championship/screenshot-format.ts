/**
 * "Screenshot einlesen" in the Ergebnis-Center: reads game result screens
 * (qualifying, sprint, race), matches the gamertags to the league drivers and
 * builds result drafts. Pure functions only.
 */

import { QualifyingFormat, ResultSession, ResultStatus } from "@/domain";
import { parseFastestLapInput, parseGapInput } from "./result-engine";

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
  /** Race: winner's total time or gap ("+5.123", "+1 Runde"). Qualifying: best time. */
  time: string;
  bestLap: string;
  q1: string;
  q2: string;
  q3: string;
  uncertain: boolean;
};

export type ScreenshotReading = { kind: ScreenshotKind; rows: ScreenshotRow[] };

export type LeagueDriver = { id: number; name: string; number: number; discordName: string | null; teamId: number | null };
export type LeagueTeam = { id: number; name: string; shortName: string };

const rowProperties = {
  position: { type: "string", description: "Position as a number (\"1\"), or DNF, DNS or DSQ." },
  driver: { type: "string", description: "Driver name / gamertag exactly as shown, or the matching known name." },
  team: { type: ["string", "null"], description: "Team as shown, or null." },
  time: { type: ["string", "null"], description: "Race: TIME/GAP column as shown (winner total time, others like +5.123 or +1 Lap). Qualifying: the best lap time. null if empty." },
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
    "Read every driver row in screen order:",
    "- position: the number; retired / DNF / \"Ausgeschieden\" → DNF, did not start → DNS, disqualified → DSQ.",
    "- time: copy the time/gap column exactly (e.g. 45:12.345, +5.123, +1 Lap).",
    "- bestLap: best lap column of a race, e.g. 1:32.456.",
    "- For qualifying put the best time in time; use q1/q2/q3 only if the screen has those separate columns.",
    "Do not invent, merge or skip drivers. Answer only with the requested structure.",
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
  const key = nameKey(name);
  if (key.length < 2) return null;
  const candidates = (test: (value: string) => boolean) => {
    const found = drivers.filter((driver) => [driver.name, driver.discordName ?? ""].some((value) => {
      const other = nameKey(value);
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
export function driverSimilarity(query: string, driver: { name: string; discordName: string | null }): number {
  const key = nameKey(query);
  if (!key) return 0;
  return Math.min(...[driver.name, driver.discordName ?? ""].map((value) => {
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

/** Several screenshots of the same session (e.g. split lists) become one list in position order. */
export function mergeScreenshotRows(readings: readonly ScreenshotRow[][]): ScreenshotRow[] {
  const byDriver = new Map<string, ScreenshotRow>();
  for (const rows of readings) for (const row of rows) if (!byDriver.has(nameKey(row.driver))) byDriver.set(nameKey(row.driver), row);
  const order = (row: ScreenshotRow) => screenshotPosition(row.position)?.position ?? 1000;
  return [...byDriver.values()].sort((a, b) => order(a) - order(b));
}

function lapText(value: string): string {
  const clean = value.replace(",", ".").trim();
  return clean && parseFastestLapInput(clean) !== null ? clean : "";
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
}): ScreenshotDraft {
  const qualifying = input.session === ResultSession.Qualifying;
  const partsShown = input.rows.filter((row) => row.q2 || row.q3).length > 0;
  const qualifyingFormat = qualifying ? input.qualifyingFormat ?? (partsShown ? QualifyingFormat.Full : QualifyingFormat.Short) : null;
  const used = new Set<number>();
  const unmatched: string[] = [];
  let matched = 0;

  const rows = input.rows.map((row, index): ScreenshotDraftRow => {
    const parsed = screenshotPosition(row.position) ?? { position: null, status: ResultStatus.Finished };
    const candidate = matchScreenshotDriver(row.driver, input.drivers);
    const driver = candidate && !used.has(candidate.id) ? candidate : null;
    if (driver) {
      used.add(driver.id);
      matched += 1;
    } else unmatched.push(row.driver);
    const team = driver?.teamId ?? matchScreenshotTeam(row.team, input.teams)?.id ?? null;
    const isWinner = !qualifying && parsed.position === 1;
    const noTime = qualifying && !lapText(row.time) && !lapText(row.q1);
    return {
      driverId: driver?.id ?? null,
      representedTeamId: team,
      expectedDriverId: null,
      position: index + 1,
      startingPosition: !qualifying && driver ? input.grid?.get(driver.id) ?? null : null,
      status: qualifying && noTime && parsed.status === ResultStatus.Finished ? ResultStatus.Dnf : parsed.status,
      gapInput: qualifying ? "" : parsed.status === ResultStatus.Finished ? screenshotGap(row.time, isWinner) : "",
      fastestLapInput: qualifying ? "" : lapText(row.bestLap),
      qualifyingTimeInput: qualifying && qualifyingFormat === QualifyingFormat.Short ? lapText(row.time) : "",
      qualifyingLaps: 0,
      q1TimeInput: qualifying && qualifyingFormat === QualifyingFormat.Full ? lapText(row.q1 || row.time) : "",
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
      manualOverrideReason: null,
      notes: driver ? null : screenshotNote(row.driver),
      substitute: false,
    };
  });
  return {
    session: input.session,
    qualifyingFormat,
    rows,
    screenPositions: input.rows.map((row) => screenshotPosition(row.position)?.position ?? null),
    matched,
    unmatched,
    uncertain: input.rows.filter((row) => row.uncertain).length,
  };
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
  const addedTags = new Set(added.flatMap((row) => {
    const tag = screenshotGamertag(row.notes);
    return tag ? [nameKey(tag)] : [];
  }));
  const kept = [...existing]
    .sort((a, b) => a.position - b.position)
    .filter((row) => row.position < firstNew)
    .filter((row) => !(row.driverId && addedDrivers.has(row.driverId)))
    .filter((row) => {
      const tag = screenshotGamertag(row.notes);
      return !tag || !addedTags.has(nameKey(tag));
    });
  const ordered = added.map((row, index) => ({ row, order: screenPositions[index] ?? 1000 + index }));
  return [...kept.map((row) => ({ row, order: row.position })), ...ordered]
    .sort((a, b) => a.order - b.order)
    .map(({ row }, index) => ({ ...row, position: index + 1 }));
}
