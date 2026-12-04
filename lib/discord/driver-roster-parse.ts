/**
 * Reads the driver-number lists the league keeps in Discord (#f1-fahrernummer …
 * #f6-fahrernummer). One line per number, e.g. in the raw message text:
 *
 *   "8 - <@123456789012345678> 🇨🇿 Garrovin"
 *
 * The mention carries the Discord user id, the flag the nationality and the
 * rest of the line the EA name. Lines without a mention are free numbers.
 */
import { normalizeCountryCode } from "@/lib/countries";

export type RosterEntry = {
  leagueCode: string;
  number: number;
  discordId: string;
  countryCode: string | null;
  eaName: string | null;
};

const REGIONAL_A = 0x1f1e6;
const REGIONAL_Z = 0x1f1ff;

/** "🇩🇪" → "DE"; England/Scotland/Wales tag flags → "GB". */
function flagToCountry(text: string): { code: string | null; rest: string } {
  const symbols = [...text];
  for (let index = 0; index < symbols.length; index++) {
    const first = symbols[index].codePointAt(0) ?? 0;
    const second = symbols[index + 1]?.codePointAt(0) ?? 0;
    if (first >= REGIONAL_A && first <= REGIONAL_Z && second >= REGIONAL_A && second <= REGIONAL_Z) {
      const code = String.fromCharCode(first - REGIONAL_A + 65, second - REGIONAL_A + 65);
      symbols.splice(index, 2);
      return { code: normalizeCountryCode(code), rest: symbols.join("") };
    }
    // 🏴 followed by tag characters (gbeng, gbsct, gbwls) and a cancel tag.
    if (first === 0x1f3f4 && (symbols[index + 1]?.codePointAt(0) ?? 0) >= 0xe0061) {
      let end = index + 1;
      while (end < symbols.length && (symbols[end].codePointAt(0) ?? 0) >= 0xe0020 && (symbols[end].codePointAt(0) ?? 0) <= 0xe007f) end++;
      symbols.splice(index, end - index);
      return { code: "GB", rest: symbols.join("") };
    }
  }
  return { code: null, rest: text };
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
    const mention = MENTION.exec(match[2]);
    if (!mention || !Number.isInteger(number)) continue;
    const afterMention = match[2].slice((mention.index ?? 0) + mention[0].length);
    const { code, rest } = flagToCountry(afterMention);
    entries.push({ leagueCode, number, discordId: mention[1], countryCode: code, eaName: cleanEaName(rest) });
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
    for (const entry of parseRosterMessage(message.content, message.leagueCode)) roster.set(entry.discordId, entry);
  }
  return roster;
}
