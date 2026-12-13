/**
 * Finanzarchiv: frühere Finanzen (Kontostände, Gewinn/Verlust, Sponsoren, Transfers,
 * Marktwerte, Verträge) als eingefügte Tabelle. Reine Funktionen, damit sie testbar sind.
 */
import { archiveLeagueCode, parseArchiveDate } from "./rows";

export const FINANCE_ARCHIVE_KINDS = ["KONTOSTAND", "BILANZ", "HAUPTSPONSOR", "NEBENSPONSOR", "TRANSFER", "MARKTWERT", "VERTRAG", "INFO"] as const;
export type FinanceArchiveKind = (typeof FINANCE_ARCHIVE_KINDS)[number];

export const FINANCE_ARCHIVE_LIMITS = { rows: 8000, text: 200, detail: 500, team: 80, driver: 160 } as const;

export type FinanceArchiveRecord = {
  season: number;
  kind: FinanceArchiveKind;
  /** YYYY-MM-DD or null */
  date: string | null;
  team: string | null;
  league: string | null;
  driver: string | null;
  title: string;
  /** Euro as string (BigInt-safe), null when not given */
  amount: string | null;
  detail: string | null;
  /** Order inside the season (= line order of the paste) */
  sortOrder: number;
};

export type FinanceArchiveError = { row: number; message: string };

const KIND_ALIASES: Record<string, FinanceArchiveKind> = {
  kontostand: "KONTOSTAND",
  kontostaende: "KONTOSTAND",
  kontostände: "KONTOSTAND",
  balance: "KONTOSTAND",
  bilanz: "BILANZ",
  gewinn: "BILANZ",
  verlust: "BILANZ",
  "gewinn/verlust": "BILANZ",
  "gewinn / verlust": "BILANZ",
  gv: "BILANZ",
  "g/v": "BILANZ",
  hauptsponsor: "HAUPTSPONSOR",
  nebensponsor: "NEBENSPONSOR",
  transfer: "TRANSFER",
  fahrerkauf: "TRANSFER",
  marktwert: "MARKTWERT",
  vertrag: "VERTRAG",
  info: "INFO",
  sonstiges: "INFO",
};

/** Canonical team names (short, like the team organisations of the app). */
const TEAM_ALIASES: [RegExp, string][] = [
  [/mclaren/i, "McLaren"],
  [/racing ?bulls|vcarb|visa ?cash|alpha ?tauri|\brb\b(?! ?racing)|kick ?rb/i, "Racing Bulls"],
  [/red ?bull|redbull/i, "Red Bull Racing"],
  [/ferrari/i, "Ferrari"],
  [/mercedes|merc\b/i, "Mercedes"],
  [/aston/i, "Aston Martin"],
  [/williams/i, "Williams"],
  [/alpine/i, "Alpine"],
  [/haas/i, "Haas"],
  [/audi|sauber|kick sauber/i, "Audi"],
  [/cadillac/i, "Cadillac"],
];

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function financeArchiveTeam(value: string | null | undefined): string | null {
  const text = collapse(value ?? "").replace(/^@/, "");
  if (!text) return null;
  for (const [pattern, name] of TEAM_ALIASES) if (pattern.test(text)) return name;
  return text.slice(0, FINANCE_ARCHIVE_LIMITS.team);
}

export function financeArchiveKind(value: string): FinanceArchiveKind | null {
  const key = collapse(value).toLowerCase();
  if (!key) return null;
  if (KIND_ALIASES[key]) return KIND_ALIASES[key];
  const upper = key.toUpperCase() as FinanceArchiveKind;
  return FINANCE_ARCHIVE_KINDS.includes(upper) ? upper : null;
}

/** "Saison 3", "S3", "3" → 3 */
export function financeArchiveSeason(value: string): number | null {
  const match = /(\d{1,3})/.exec(value);
  const number = match ? Number(match[1]) : NaN;
  return Number.isInteger(number) && number >= 1 && number <= 999 ? number : null;
}

/**
 * Euro amounts as written in Discord: "182.348.000€", "-30,165,000 €", "+2.259.000",
 * "1,5 Mio", "25 Mio.", "- 500.000€", "0". Returns a whole number of euros as string.
 */
export function parseEuro(value: string | null | undefined): string | null {
  let text = (value ?? "").replace(/[€\s ]/g, "").replace(/euro/i, "");
  if (!text || text === "-" || text === "+") return null;
  const sign = /^[-−–]/.test(text) ? BigInt(-1) : BigInt(1);
  text = text.replace(/^[+\-−–]+/, "");
  const million = /mio\.?$/i.test(text);
  text = text.replace(/mio\.?$/i, "");
  if (!/^\d[\d.,]*$/.test(text)) return null;
  if (million) {
    const number = Number(text.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(number)) return null;
    return String(sign * BigInt(Math.round(number * 1_000_000)));
  }
  // Thousands separators: "1.234.567" / "1,234,567"; one separator with 1–2 trailing digits = decimals (cents are dropped)
  const groups = text.split(/[.,]/);
  let whole: string;
  if (groups.length === 1) whole = groups[0];
  else if (groups.slice(1).every((part) => part.length === 3)) whole = groups.join("");
  else if (groups.length === 2 && groups[1].length <= 2) whole = groups[0];
  else if (groups.length > 2 && groups.at(-1)!.length <= 2 && groups.slice(1, -1).every((part) => part.length === 3)) whole = groups.slice(0, -1).join("");
  else return null;
  if (!/^\d+$/.test(whole) || whole.length > 15) return null;
  return String(sign * BigInt(whole));
}

const HEADER_ALIASES: Record<string, readonly string[]> = {
  season: ["saison", "season", "s"],
  kind: ["art", "typ", "kategorie", "kind"],
  date: ["datum", "date", "tag"],
  team: ["team", "teams", "rennstall"],
  league: ["liga", "league", "f"],
  driver: ["fahrer", "driver", "name"],
  title: ["titel", "rennen", "ereignis", "bezeichnung", "sponsor", "title"],
  amount: ["betrag", "summe", "euro", "wert", "kontostand", "budget", "ablöse", "abloese", "amount"],
  detail: ["details", "detail", "ziel", "notiz", "info", "bemerkung"],
};

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

/**
 * Header line, then one record per line, e.g.
 * "Saison;Art;Datum;Team;Liga;Fahrer;Titel;Betrag;Details"
 * "7;Kontostand;2026-11-03;McLaren;;;nach Singapur;182348000;"
 */
export function parseFinanceArchiveTable(text: string): { records: FinanceArchiveRecord[]; errors: FinanceArchiveError[]; seasons: number[] } {
  const lines = text.replace(/\r/g, "").split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) return { records: [], errors: [{ row: 0, message: "Bitte die Kopfzeile und mindestens eine Zeile einfügen." }], seasons: [] };
  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const header = splitLine(lines[0], delimiter).map((cell) => collapse(cell).toLowerCase().replace(/[.:]/g, ""));
  const columns = new Map<string, number>();
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = header.findIndex((cell, position) => aliases.includes(cell) && ![...columns.values()].includes(position));
    if (index >= 0) columns.set(field, index);
  }
  if (!columns.has("season") || !columns.has("kind")) {
    return { records: [], errors: [{ row: 1, message: "Die Kopfzeile braucht mindestens die Spalten „Saison“ und „Art“." }], seasons: [] };
  }

  const records: FinanceArchiveRecord[] = [];
  const errors: FinanceArchiveError[] = [];
  const body = lines.slice(1, FINANCE_ARCHIVE_LIMITS.rows + 1);
  if (lines.length - 1 > FINANCE_ARCHIVE_LIMITS.rows) errors.push({ row: 0, message: `Höchstens ${FINANCE_ARCHIVE_LIMITS.rows} Zeilen auf einmal.` });

  body.forEach((line, offset) => {
    const row = offset + 2;
    const cells = splitLine(line, delimiter).map((cell) => cell.trim());
    const get = (field: string) => {
      const index = columns.get(field);
      return index === undefined ? "" : collapse(cells[index] ?? "");
    };
    const season = financeArchiveSeason(get("season"));
    const kind = financeArchiveKind(get("kind"));
    if (season === null) return void errors.push({ row, message: "Saison fehlt oder ist ungültig." });
    if (kind === null) return void errors.push({ row, message: `Unbekannte Art „${get("kind")}“.` });
    const rawDate = get("date");
    const date = parseArchiveDate(rawDate);
    if (rawDate && !date) return void errors.push({ row, message: "Datum bitte als TT.MM.JJJJ oder JJJJ-MM-TT." });
    const rawAmount = get("amount");
    const amount = parseEuro(rawAmount);
    if (rawAmount && amount === null) return void errors.push({ row, message: `Betrag „${rawAmount}“ nicht lesbar.` });
    const team = financeArchiveTeam(get("team"));
    const leagueText = get("league");
    const league = leagueText ? archiveLeagueCode(leagueText) : null;
    const driver = get("driver").slice(0, FINANCE_ARCHIVE_LIMITS.driver) || null;
    const title = get("title").slice(0, FINANCE_ARCHIVE_LIMITS.text);
    const detail = get("detail").slice(0, FINANCE_ARCHIVE_LIMITS.detail) || null;

    if ((kind === "KONTOSTAND" || kind === "BILANZ") && (!team || amount === null)) {
      return void errors.push({ row, message: "Kontostand und Gewinn/Verlust brauchen Team und Betrag." });
    }
    if ((kind === "HAUPTSPONSOR" || kind === "NEBENSPONSOR") && !title) return void errors.push({ row, message: "Beim Sponsor bitte den Namen in „Titel“ eintragen." });
    if ((kind === "TRANSFER" || kind === "MARKTWERT" || kind === "VERTRAG") && !driver) return void errors.push({ row, message: "Hier fehlt der Fahrer." });
    if (kind === "INFO" && !title && !detail) return void errors.push({ row, message: "Info ohne Text." });

    records.push({ season, kind, date, team, league, driver, title: title || "", amount, detail, sortOrder: offset });
  });

  const seasons = [...new Set(records.map((record) => record.season))].sort((a, b) => a - b);
  return { records, errors, seasons };
}
