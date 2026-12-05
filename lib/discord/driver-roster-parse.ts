/**
 * Reads the driver-number lists the league keeps in Discord (#f1-fahrernummer …
 * #f6-fahrernummer). One line per number, e.g. in the raw message text:
 *
 *   "8 - <@123456789012345678> 🇨🇿 Garrovin"
 *
 * The mention carries the Discord user id, the flag the nationality and the
 * rest of the line the EA name. Lines without a mention but with a written
 * name ("13 - Louis Senna [F2] 🇩🇪 soulix013") are matched by name instead.
 * Lines with only a number ("9 -") are free numbers.
 */
import { normalizeCountryCode } from "@/lib/countries";

export type RosterEntry = {
  leagueCode: string;
  number: number;
  /** null when the line names the driver as plain text instead of an @mention. */
  discordId: string | null;
  /** The written name of a line without @mention. */
  name: string | null;
  countryCode: string | null;
  eaName: string | null;
};

/**
 * Comparable form of a driver name: without tags like "[F2]", "F2", "CoTC",
 * case, accents and punctuation – "Louis Senna [F2]" and "Louis Senna F2" match.
 */
export function rosterNameKey(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter((token) => !/^(f\d(\/\w+)?|co-?tc|tc|cotc|res|ersatz)$/i.test(token))
    .join(" ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const REGIONAL_A = 0x1f1e6;
const REGIONAL_Z = 0x1f1ff;

/** "🇩🇪" → "DE"; England/Scotland/Wales tag flags → "GB". */
function flagToCountry(text: string): { code: string | null; rest: string; before: string; after: string } {
  const symbols = [...text];
  for (let index = 0; index < symbols.length; index++) {
    const first = symbols[index].codePointAt(0) ?? 0;
    const second = symbols[index + 1]?.codePointAt(0) ?? 0;
    if (first >= REGIONAL_A && first <= REGIONAL_Z && second >= REGIONAL_A && second <= REGIONAL_Z) {
      const code = String.fromCharCode(first - REGIONAL_A + 65, second - REGIONAL_A + 65);
      const before = symbols.slice(0, index).join("");
      const after = symbols.slice(index + 2).join("");
      return { code: normalizeCountryCode(code), rest: before + after, before, after };
    }
    // 🏴 followed by tag characters (gbeng, gbsct, gbwls) and a cancel tag.
    if (first === 0x1f3f4 && (symbols[index + 1]?.codePointAt(0) ?? 0) >= 0xe0061) {
      let end = index + 1;
      while (end < symbols.length && (symbols[end].codePointAt(0) ?? 0) >= 0xe0020 && (symbols[end].codePointAt(0) ?? 0) <= 0xe007f) end++;
      const before = symbols.slice(0, index).join("");
      const after = symbols.slice(end).join("");
      return { code: "GB", rest: before + after, before, after };
    }
  }
  return { code: null, rest: text, before: text, after: "" };
}

function cleanEaName(value: string): string | null {
  const cleaned = value
    .replace(/<a?:\w+:\d+>/g, " ") // custom emoji
    .replace(/<[@#][!&]?\d+>/g, " ") // further mentions
    .replace(/\*\*|\*|~~|`|\|\|/g, "") // markdown (underscores stay: they are part of many EA names)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, " ") // other emoji
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^_(.+)_$/, "$1") // _italic_
    .replace(/^[-–—:|,]+\s*/, "")
    .trim();
  return cleaned ? cleaned.slice(0, 64) : null;
}

const LINE = /^\s*(?:[*_~>]+\s*)*(\d{1,3})\s*(?:[*_~]+\s*)*[-–—:.)]\s*(.*)$/;
const MENTION = /<@!?(\d{15,22})>/;

export function parseRosterMessage(content: string, leagueCode: string): RosterEntry[] {
  const entries: RosterEntry[] = [];
  for (const line of content.split(/\r?\n/)) {
    const match = LINE.exec(line);
    if (!match) continue;
    const number = Number(match[1]);
    if (!Number.isInteger(number)) continue;
    const mention = MENTION.exec(match[2]);
    if (mention) {
      const afterMention = match[2].slice((mention.index ?? 0) + mention[0].length);
      const { code, rest } = flagToCountry(afterMention);
      entries.push({ leagueCode, number, discordId: mention[1], name: null, countryCode: code, eaName: cleanEaName(rest) });
      continue;
    }
    // No @mention: "Name [F2] 🇩🇪 EA-Name" – the flag (or the closing tag bracket) separates the two.
    const text = match[2];
    const flag = flagToCountry(text);
    const code = flag.code;
    let name: string | null = null;
    let ea: string | null = null;
    if (code) {
      name = cleanEaName(flag.before);
      ea = cleanEaName(flag.after);
    } else if (text.includes("]")) {
      const at = text.lastIndexOf("]") + 1;
      name = cleanEaName(text.slice(0, at));
      ea = cleanEaName(text.slice(at));
    } else {
      name = cleanEaName(text);
    }
    if (!name && !ea) continue; // free number
    entries.push({ leagueCode, number, discordId: null, name, countryCode: code, eaName: ea });
  }
  return entries;
}

/** "︙f2-fahrernummer" → "F2". Other channels → null. */
export function rosterChannelLeague(channelName: string): string | null {
  const match = /f\s*-?\s*([1-9])[^a-z0-9]*fahrer-?nummer/i.exec(channelName);
  return match ? `F${match[1]}` : null;
}

/**
 * Combines all list messages of all leagues. Newer messages win, so an updated
 * list can simply be posted again below the old one.
 */
export function mergeRoster(messages: ReadonlyArray<{ leagueCode: string; content: string }>): Map<string, RosterEntry> {
  const roster = new Map<string, RosterEntry>();
  for (const message of messages) {
    for (const entry of parseRosterMessage(message.content, message.leagueCode)) {
      roster.set(entry.discordId ?? `name:${entry.leagueCode}:${rosterNameKey(entry.name ?? entry.eaName)}`, entry);
    }
  }
  return roster;
}

export type RosterCandidate<T> = { item: T; leagueCode: string; keys: ReadonlySet<string> };
export type RosterNameMatch<T> =
  | { kind: "exact" | "similar"; item: T; key: string }
  | { kind: "ambiguous"; count: number }
  | { kind: "none" };

/** "pasi" ↔ "pasifts": one name contains the other, the shorter has at least 4 characters. */
function similarKeys(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.includes(short);
}

/**
 * Finds the list line of a driver without a Discord link. Exact names first
 * (own league wins on doubles); only if nothing matches exactly, a similar name
 * in the driver's own league – and only when exactly one line fits.
 */
export function matchRosterName<T>(
  driverKeys: readonly string[],
  driverLeague: string | null,
  candidates: ReadonlyArray<RosterCandidate<T>>,
): RosterNameMatch<T> {
  const keys = driverKeys.filter((key) => key.length >= 3);
  if (keys.length === 0) return { kind: "none" };

  let exact = candidates.filter((candidate) => keys.some((key) => candidate.keys.has(key)));
  if (exact.length > 1 && driverLeague) {
    const sameLeague = exact.filter((candidate) => candidate.leagueCode === driverLeague);
    if (sameLeague.length > 0) exact = sameLeague;
  }
  if (exact.length === 1) {
    const key = [...exact[0].keys].find((value) => keys.includes(value)) ?? keys[0];
    return { kind: "exact", item: exact[0].item, key };
  }
  if (exact.length > 1) return { kind: "ambiguous", count: exact.length };
  if (!driverLeague) return { kind: "none" };

  const similar = candidates.filter(
    (candidate) => candidate.leagueCode === driverLeague && [...candidate.keys].some((entryKey) => keys.some((key) => similarKeys(key, entryKey))),
  );
  if (similar.length === 1) {
    const key = [...similar[0].keys].find((entryKey) => keys.some((value) => similarKeys(value, entryKey))) ?? keys[0];
    return { kind: "similar", item: similar[0].item, key };
  }
  if (similar.length > 1) return { kind: "ambiguous", count: similar.length };
  return { kind: "none" };
}
