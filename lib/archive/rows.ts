/**
 * Archive of past seasons: shared row format for the editable import table,
 * pasted tables and the image recognition. Pure functions only (used on the
 * client for the preview and on the server for the import).
 */

export const ARCHIVE_STATUSES = ["FIN", "DNF", "DNS", "DSQ"] as const;
export type ArchiveStatus = (typeof ARCHIVE_STATUSES)[number];

/** Standard points for P1–P10 when a screenshot shows no points. */
export const ARCHIVE_DEFAULT_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] as const;

export const ARCHIVE_LIMITS = {
  rows: 3000,
  name: 160,
  season: 120,
  league: 12,
  round: 60,
} as const;

/** One editable row: everything is text so the table can hold half-typed values. */
export type ArchiveRowDraft = {
  season: string;
  league: string;
  round: string;
  race: string;
  /** Number or DNF / DNS / DSQ */
  position: string;
  driver: string;
  team: string;
  pole: boolean;
  fastestLap: boolean;
  /** Empty = standard points from the position */
  points: string;
  /** Race day, optional: 2026-10-07 or 07.10.2026 */
  date?: string;
};

export type ArchiveResultRow = {
  season: string;
  seasonOrder: number;
  league: string;
  round: number;
  race: string;
  position: number | null;
  status: ArchiveStatus;
  driverName: string;
  driverKey: string;
  team: string | null;
  pole: boolean;
  fastestLap: boolean;
  points: number;
  pointsCalculated: boolean;
};

export type ArchiveRace = {
  season: string;
  seasonOrder: number;
  league: string;
  round: number;
  race: string;
  /** Race day as YYYY-MM-DD, or null when unknown */
  date: string | null;
  results: ArchiveResultRow[];
};

/** "2026-10-07", "07.10.2026" or "7.10.26" → "2026-10-07"; anything else → null. */
export function parseArchiveDate(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  let year: number, month: number, day: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(text);
  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (german) [day, month, year] = [Number(german[1]), Number(german[2]), Number(german[3].length === 2 ? `20${german[3]}` : german[3])];
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || year < 2020 || year > 2100) return null;
  return date.toISOString().slice(0, 10);
}

export type ArchiveRowError = { row: number; message: string };

export function emptyArchiveRow(defaults: Partial<ArchiveRowDraft> = {}): ArchiveRowDraft {
  return { season: "", league: "", round: "", race: "", position: "", driver: "", team: "", pole: false, fastestLap: false, points: "", ...defaults };
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Same driver across seasons: case, accents and extra spaces do not matter. */
export function archiveDriverKey(name: string): string {
  return collapse(name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .slice(0, ARCHIVE_LIMITS.name);
}

/** League and role tags in app / Discord names: "F2", "FRL-F3", "Reserve", "Ersatzfahrer", "TC", "CoTC" … */
const NAME_TAG = /^(?:(?:frl[-_]?)?f\d{1,2}|frl|reserve|res|ersatz|ersatzfahrer|rookie|stammfahrer|tc|co[-_]?tc|teamchef|co[-_]?teamchef)$/;

/**
 * Key of an app driver name without league / role tags, so "Alessio Losacco F2",
 * "[F2] Alessio Losacco" or "Alessio Losacco | F3 Reserve" find "Alessio Losacco"
 * in the archive. Returns null when nothing was removed (or nothing would be left).
 */
export function archiveDriverKeyWithoutTags(name: string): string | null {
  const full = archiveDriverKey(name);
  const words = full
    .split(/[\s|/()[\]{},;:•·]+/)
    .map((word) => word.replace(/^[-–—_.]+|[-–—_.]+$/g, ""))
    .map((word) => word.replace(/-(?:frl[-_]?)?f\d{1,2}$/, ""))
    .filter((word) => word && !NAME_TAG.test(word));
  if (!words.some((word) => /\p{L}/u.test(word))) return null;
  const stripped = words.join(" ");
  return stripped !== full ? stripped : null;
}

/**
 * Display name without league / role tags, keeping the spelling:
 * "Lennart von Hof F1" → "Lennart von Hof", "[F2] Alessio Losacco" → "Alessio Losacco",
 * "Jonas Black F1 TC" → "Jonas Black". Names that are only tags stay as they are.
 */
export function displayDriverName(name: string): string {
  const words = collapse(name)
    .split(/[\s|/()[\]{},;:•·]+/)
    .map((word) => word.replace(/^[-–—_.]+|[-–—_.]+$/g, ""))
    .filter(Boolean);
  const kept = words.filter((word) => !NAME_TAG.test(archiveDriverKey(word)));
  return kept.some((word) => /\p{L}/u.test(word)) && kept.length < words.length ? kept.join(" ") : collapse(name);
}

/** "FRL-F1", "f1", "F 1" → "F1". Other codes are kept (upper case). */
export function archiveLeagueCode(value: string): string {
  const series = /F\s*(\d+)/i.exec(value);
  return (series ? `F${series[1]}` : collapse(value).toUpperCase()).slice(0, ARCHIVE_LIMITS.league);
}

/** "Saison 3" → 3, "S7" → 7; used to sort seasons. */
export function archiveSeasonOrder(name: string): number {
  const number = /(\d+)/.exec(name)?.[1];
  return number ? Number(number) : 0;
}

/** "Saison 3", "3", "s3" → "Saison 3" so the same season is never split by spelling. */
export function archiveSeasonName(value: string): string {
  const clean = collapse(value);
  if (/^(s(aison|eason)?\s*)?\d+$/i.test(clean)) return `Saison ${archiveSeasonOrder(clean)}`;
  return clean.slice(0, ARCHIVE_LIMITS.season);
}

const statusAliases: Record<string, ArchiveStatus> = {
  dnf: "DNF",
  ret: "DNF",
  ausfall: "DNF",
  ausgefallen: "DNF",
  nc: "DNF",
  dns: "DNS",
  "nicht gestartet": "DNS",
  dsq: "DSQ",
  disq: "DSQ",
  disqualifiziert: "DSQ",
};

export function parseArchivePosition(value: string): { position: number | null; status: ArchiveStatus } | null {
  const clean = collapse(value).toLowerCase().replace(/^p\s*/, "").replace(/\.$/, "");
  if (/^\d{1,2}$/.test(clean)) {
    const position = Number(clean);
    return position >= 1 && position <= 40 ? { position, status: "FIN" } : null;
  }
  const status = statusAliases[clean];
  return status ? { position: null, status } : null;
}

export function parseArchiveFlag(value: string | boolean | null | undefined): boolean {
  if (typeof value === "boolean") return value;
  return /^(x|✓|✔|ja|j|yes|y|1|true|wahr|pole|sr|fl)$/i.test(collapse(value ?? ""));
}

function parsePoints(value: string): number | null {
  const clean = collapse(value).replace(",", ".");
  if (clean === "") return null;
  const number = Number(clean);
  return Number.isFinite(number) && number >= 0 && number <= 200 ? number : NaN;
}

export function defaultArchivePoints(position: number | null): number {
  return position !== null && position >= 1 && position <= ARCHIVE_DEFAULT_POINTS.length ? ARCHIVE_DEFAULT_POINTS[position - 1] : 0;
}

function isBlank(row: ArchiveRowDraft): boolean {
  return !row.driver.trim() && !row.position.trim() && !row.team.trim() && !row.points.trim();
}

/**
 * Checks every row and groups them into races. Empty rows are ignored.
 * Row numbers in errors are 1-based, like in the table.
 */
export function validateArchiveRows(drafts: readonly ArchiveRowDraft[]): { races: ArchiveRace[]; errors: ArchiveRowError[]; rowCount: number } {
  const errors: ArchiveRowError[] = [];
  const races = new Map<string, ArchiveRace>();
  let rowCount = 0;
  if (drafts.length > ARCHIVE_LIMITS.rows) {
    return { races: [], errors: [{ row: 0, message: `Höchstens ${ARCHIVE_LIMITS.rows} Zeilen auf einmal.` }], rowCount: 0 };
  }

  drafts.forEach((draft, index) => {
    const row = index + 1;
    if (isBlank(draft)) return;
    rowCount += 1;
    const season = archiveSeasonName(draft.season);
    const league = archiveLeagueCode(draft.league);
    const roundText = collapse(draft.round).replace(/^r(unde)?\s*/i, "");
    const round = Number(roundText);
    const driverName = collapse(draft.driver).slice(0, ARCHIVE_LIMITS.name);
    const position = parseArchivePosition(draft.position);
    const points = parsePoints(draft.points);
    const problems: string[] = [];
    if (!season) problems.push("Saison fehlt");
    if (!league) problems.push("Liga fehlt");
    if (!/^\d+$/.test(roundText) || round < 1 || round > ARCHIVE_LIMITS.round) problems.push("Runde muss eine Zahl sein");
    if (!driverName) problems.push("Fahrer fehlt");
    if (!position) problems.push("Platz muss eine Zahl oder DNF/DNS/DSQ sein");
    if (Number.isNaN(points)) problems.push("Punkte müssen eine Zahl sein");
    const date = parseArchiveDate(draft.date);
    if (draft.date?.trim() && !date) problems.push("Datum bitte als TT.MM.JJJJ oder JJJJ-MM-TT");
    if (problems.length) {
      errors.push({ row, message: problems.join(" · ") });
      return;
    }
    const key = `${season}\u0000${league}\u0000${round}`;
    const raceName = collapse(draft.race).slice(0, ARCHIVE_LIMITS.name);
    let race = races.get(key);
    if (!race) {
      race = { season, seasonOrder: archiveSeasonOrder(season), league, round, race: raceName || `Runde ${round}`, date, results: [] };
      races.set(key, race);
    } else {
      if (raceName && race.race === `Runde ${round}`) race.race = raceName;
      if (date && !race.date) race.date = date;
    }
    const driverKey = archiveDriverKey(driverName);
    if (race.results.some((result) => result.driverKey === driverKey)) {
      errors.push({ row, message: `${driverName} steht in ${season} ${league} Runde ${round} doppelt` });
      return;
    }
    if (position!.position !== null && race.results.some((result) => result.position === position!.position)) {
      errors.push({ row, message: `Platz ${position!.position} ist in ${season} ${league} Runde ${round} doppelt vergeben` });
      return;
    }
    race.results.push({
      season,
      seasonOrder: race.seasonOrder,
      league,
      round,
      race: race.race,
      position: position!.position,
      status: position!.status,
      driverName,
      driverKey,
      team: collapse(draft.team).slice(0, ARCHIVE_LIMITS.name) || null,
      pole: parseArchiveFlag(draft.pole),
      fastestLap: parseArchiveFlag(draft.fastestLap),
      points: points ?? defaultArchivePoints(position!.position),
      pointsCalculated: points === null,
    });
  });

  for (const race of races.values()) {
    if (race.results.filter((result) => result.pole).length > 1) errors.push({ row: 0, message: `${race.season} ${race.league} Runde ${race.round}: mehr als eine Pole` });
    if (race.results.filter((result) => result.fastestLap).length > 1) errors.push({ row: 0, message: `${race.season} ${race.league} Runde ${race.round}: mehr als eine schnellste Runde` });
    race.results.sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  }

  const sorted = [...races.values()].sort((a, b) => a.seasonOrder - b.seasonOrder || a.league.localeCompare(b.league) || a.round - b.round);
  return { races: sorted, errors, rowCount };
}

const headerAliases: Record<keyof ArchiveRowDraft, readonly string[]> = {
  season: ["saison", "season", "s"],
  league: ["liga", "league", "klasse"],
  round: ["runde", "round", "r", "rd"],
  race: ["rennen", "race", "strecke", "gp", "grand prix", "track"],
  position: ["platz", "pos", "position", "p", "pl"],
  driver: ["fahrer", "driver", "name", "spieler"],
  team: ["team"],
  pole: ["pole", "pole position"],
  fastestLap: ["sr", "schnellste runde", "fl", "fastest lap", "fastestlap", "schnellste"],
  points: ["punkte", "pkt", "pts", "points"],
  date: ["datum", "date", "renntag", "tag"],
};

function splitLine(line: string, delimiter: string): string[] {
  if (delimiter !== ",") return line.split(delimiter);
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

/**
 * Pasted table (Excel / Google Sheets copy = tabs, or CSV with ; or ,).
 * The first line must name the columns, e.g. "Saison;Liga;Runde;Rennen;Platz;Fahrer;Team;Pole;SR;Punkte".
 */
export function parseArchiveTable(text: string, defaults: Partial<ArchiveRowDraft> = {}): { rows: ArchiveRowDraft[]; error: string | null } {
  const lines = text.replace(/\r/g, "").split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) return { rows: [], error: "Bitte die Kopfzeile und mindestens eine Ergebniszeile einfügen." };
  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const header = splitLine(lines[0], delimiter).map((cell) => collapse(cell).toLowerCase().replace(/[.:]/g, ""));
  const columns = new Map<keyof ArchiveRowDraft, number>();
  for (const [field, aliases] of Object.entries(headerAliases) as [keyof ArchiveRowDraft, readonly string[]][]) {
    const index = header.findIndex((cell) => aliases.includes(cell));
    if (index >= 0) columns.set(field, index);
  }
  if (!columns.has("driver") || !columns.has("position")) {
    return { rows: [], error: "Die Kopfzeile braucht mindestens die Spalten „Platz“ und „Fahrer“." };
  }
  const rows = lines.slice(1, ARCHIVE_LIMITS.rows + 1).map((line) => {
    const cells = splitLine(line, delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));
    const get = (field: keyof ArchiveRowDraft) => {
      const index = columns.get(field);
      return index === undefined ? "" : cells[index] ?? "";
    };
    return emptyArchiveRow({
      ...defaults,
      ...(columns.has("season") ? { season: get("season") } : {}),
      ...(columns.has("league") ? { league: get("league") } : {}),
      ...(columns.has("round") ? { round: get("round") } : {}),
      ...(columns.has("race") ? { race: get("race") } : {}),
      position: get("position"),
      driver: get("driver"),
      team: get("team"),
      pole: parseArchiveFlag(get("pole")),
      fastestLap: parseArchiveFlag(get("fastestLap")),
      points: get("points"),
      ...(columns.has("date") ? { date: get("date") } : {}),
    });
  });
  return { rows, error: null };
}
