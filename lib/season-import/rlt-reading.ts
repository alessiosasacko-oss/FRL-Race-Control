/**
 * Reading Racing League Tools result graphics (the "Offizielle Endergebnisse" pictures in the
 * #fX-ergebnisse channels) for a season import. Pure: prompt, schemas and parsing.
 */

export type RltSessionKind = "qualifying" | "race";

export type RltRow = {
  position: number;
  status: "FINISHED" | "DNF" | "DSQ" | "DNS";
  driver: string;
  team: string;
  /** Race: total time of the winner / lapped text; qualifying: lap time. */
  timeMs: number | null;
  gapMs: number | null;
  lapsBehind: number;
  bestLapMs: number | null;
  points: number | null;
  laps: number | null;
  grid: number | null;
  penaltySeconds: number;
};

export type RltReading = { kind: RltSessionKind; rows: RltRow[] };

const rowProperties = {
  position: { type: "STRING", description: "Position number in the first column." },
  driver: { type: "STRING", description: "Driver name exactly as printed (first name + last name)." },
  team: { type: "STRING", nullable: true, description: "Team name as printed." },
  time: { type: "STRING", nullable: true, description: "TIME column: lap time, total race time, '+1.234', '+1 LAP', 'DNF', 'DSQ', 'DNS' or empty." },
  gap: { type: "STRING", nullable: true, description: "GAP column if there is one (qualifying), else empty." },
  best: { type: "STRING", nullable: true, description: "BEST lap column if there is one." },
  points: { type: "STRING", nullable: true, description: "POINTS column ('+25', '0') if there is one." },
  laps: { type: "STRING", nullable: true, description: "LAPS column if there is one." },
  grid: { type: "STRING", nullable: true, description: "GRID column if there is one." },
  penalty: { type: "STRING", nullable: true, description: "Penalty marker next to the time, e.g. '+5 SEC', else empty." },
} as const;

export const rltGeminiSchema = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["qualifying", "race", "other"] },
    rows: { type: "ARRAY", items: { type: "OBJECT", properties: rowProperties, required: ["position", "driver"] } },
  },
  required: ["kind", "rows"],
} as const;

export const rltToolSchema = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["qualifying", "race", "other"] },
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: Object.fromEntries(Object.entries(rowProperties).map(([key, value]) => [key, { type: "string", description: value.description }])),
        required: ["position", "driver"],
      },
    },
  },
  required: ["kind", "rows"],
} as const;

export function rltPrompt(expected: RltSessionKind, knownDrivers: readonly string[]): string {
  const known = knownDrivers.length ? `\n\nKnown drivers (use this spelling when a row clearly is one of them, otherwise keep the printed name):\n${knownDrivers.join(" | ")}` : "";
  return `This is a "Racing League Tools" result graphic of a Formula 1 game league (title like "QUALIFYING CLASSIFICATION" or "RACE CLASSIFICATION").
It should be a ${expected === "qualifying" ? "qualifying" : "race"} classification. Set kind to "qualifying" or "race" from the title, or "other" if it is not a classification table.
Read EVERY row of the table, top to bottom, including retired (DNF) drivers at the bottom. Ignore the winner/fastest portrait on the right and the "FASTEST" line under the table.
Copy the values exactly as printed: position number, driver name (first + last name, keep the spelling), team, TIME, GAP, BEST, POINTS, LAPS, GRID and a penalty marker like "+5 SEC" if shown. Leave a value empty when the column does not exist. Never invent rows or values.${known}`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** "1:23.456", "23.456", "1:02:03.456", "49:04.773" → ms */
export function parseClock(value: string): number | null {
  const clean = value.replace(/^\+/, "").replace(",", ".").trim();
  const match = /^(?:(\d{1,2}):)?(?:(\d{1,2}):)?(\d{1,2})(?:\.(\d{1,3}))?$/.exec(clean);
  if (!match) return null;
  const parts = [match[1], match[2]].filter((part) => part !== undefined).map(Number);
  const seconds = Number(match[3]);
  const fraction = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  let total = 0;
  if (parts.length === 2) total = parts[0] * 3600 + parts[1] * 60;
  else if (parts.length === 1) total = parts[0] * 60;
  return (total + seconds) * 1000 + fraction;
}

function intOf(value: string): number | null {
  const match = /-?\d+/.exec(value);
  return match ? Number(match[0]) : null;
}

/** Turns the model's answer into rows; null when it is not a classification. */
export function parseRltReading(answer: unknown, expected: RltSessionKind): RltReading | null {
  if (typeof answer !== "object" || answer === null) return null;
  const record = answer as { kind?: unknown; rows?: unknown };
  const kind = record.kind === "qualifying" || record.kind === "race" ? record.kind : null;
  if (!kind || !Array.isArray(record.rows)) return null;
  const rows: RltRow[] = [];
  for (const raw of record.rows) {
    if (typeof raw !== "object" || raw === null) continue;
    const item = raw as Record<string, unknown>;
    const driver = text(item.driver);
    const position = intOf(text(item.position));
    if (!driver || position === null || position < 1 || position > 30) continue;
    const time = text(item.time).toUpperCase();
    const gap = text(item.gap);
    let status: RltRow["status"] = "FINISHED";
    if (/\bDSQ\b|\bDQ\b/.test(time)) status = "DSQ";
    else if (/\bDNS\b/.test(time)) status = "DNS";
    else if (/\bDNF\b|\bRET\b/.test(time)) status = "DNF";
    const lapsMatch = /\+?\s*(\d+)\s*(LAP|LAPS|RUNDE|RUNDEN)\b/.exec(time);
    let timeMs: number | null = null;
    let gapMs: number | null = null;
    if (status === "FINISHED" && !lapsMatch) {
      if (time.startsWith("+")) gapMs = parseClock(time);
      else timeMs = parseClock(time);
    }
    if (gap && gapMs === null && gap.startsWith("+")) gapMs = parseClock(gap);
    const penalty = intOf(text(item.penalty));
    const points = intOf(text(item.points));
    rows.push({
      position,
      status,
      driver,
      team: text(item.team),
      timeMs,
      gapMs,
      lapsBehind: lapsMatch ? Number(lapsMatch[1]) : 0,
      bestLapMs: parseClock(text(item.best)) ?? null,
      points: points === null ? null : Math.abs(points),
      laps: intOf(text(item.laps)),
      grid: intOf(text(item.grid)),
      penaltySeconds: penalty !== null && penalty > 0 && penalty <= 60 ? penalty : 0,
    });
  }
  if (!rows.length) return null;
  // Keep the printed order; drop duplicates the model may repeat.
  const seen = new Set<string>();
  const unique = rows.sort((a, b) => a.position - b.position).filter((row) => {
    const key = `${row.position}:${row.driver.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { kind, rows: unique };
}

/** Name without league suffixes (" F2", " F3 TC", " COTC") and accents, for matching drivers. */
export function driverKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(f[1-9]|tc|cotc|co-tc|res|reserve)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const TEAM_KEYWORDS: Array<[RegExp, string]> = [
  [/racing bulls|\brb\b|visa cash|alphatauri/i, "racing bulls"],
  [/red bull/i, "red bull"],
  [/mercedes/i, "mercedes"],
  [/ferrari/i, "ferrari"],
  [/mclaren/i, "mclaren"],
  [/alpine/i, "alpine"],
  [/williams/i, "williams"],
  [/aston/i, "aston martin"],
  [/cadillac/i, "cadillac"],
  [/haas/i, "haas"],
  [/audi|sauber|kick/i, "audi"],
];

/** "AMD Mercedes F1 Team" → "mercedes"; null when no known team. */
export function teamKey(name: string): string | null {
  for (const [pattern, key] of TEAM_KEYWORDS) if (pattern.test(name)) return key;
  return null;
}

/** "Thomas TOM" → "Thomas Tom" (RLT prints last names in capitals). */
export function displayName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => (word.length > 1 && word === word.toUpperCase() && /[A-ZÄÖÜ]/.test(word) ? word.charAt(0) + word.slice(1).toLowerCase().replace(/-([a-zäöü])/g, (_, c: string) => `-${c.toUpperCase()}`) : word))
    .join(" ");
}
