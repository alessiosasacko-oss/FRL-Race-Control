/**
 * Discord archive import: reads the result posts of the old seasons
 * ("@F1 R8 S7 Offizielle Endergebnisse 🇨🇳" + result pictures). Pure functions, tested.
 */

export type ArchiveCaption = { season: number; round: number; sprint: boolean; countryCode: string | null };

export type ArchiveAttachment = {
  url?: string;
  proxy_url?: string;
  filename?: string;
  content_type?: string;
  width?: number | null;
  height?: number | null;
  size?: number;
};

/** "R8 S7 Offizielle Endergebnisse 🇨🇳" → season 7, round 8, China. Null when it is not a result post. */
export function parseArchiveCaption(content: string): ArchiveCaption | null {
  const text = content.replace(/<[@#][&!]?\d+>/g, " ").replace(/\*|_|~|`/g, " ");
  const round = /(?:^|[^a-z0-9])(?:r|runde|round)\s*0*(\d{1,2})(?![0-9])/i.exec(text);
  const season = /(?:^|[^a-z0-9])(?:s|season|saison)\s*0*(\d{1,2})(?![0-9])/i.exec(text);
  if (!round || !season) return null;
  const flag = /([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/u.exec(text);
  const countryCode = flag
    ? String.fromCharCode(flag[1].codePointAt(0)! - 0x1f1e6 + 65, flag[2].codePointAt(0)! - 0x1f1e6 + 65)
    : null;
  return { season: Number(season[1]), round: Number(round[1]), sprint: /sprint/i.test(text), countryCode };
}

/** "🏁┇f1-ergebnisse" → F1. Null for channels without a league number. */
export function archiveChannelLeague(name: string): string | null {
  const match = /(?:^|[^a-z0-9])f\s*-?\s*([1-9])(?![0-9])/i.exec(name.normalize("NFKD"));
  return match ? `F${match[1]}` : null;
}

/** Result channels are suggested; standings channels ("tabellen") are not needed, races give the points. */
export function isArchiveResultChannel(name: string): boolean {
  return archiveChannelLeague(name) !== null && /ergebnis|result/i.test(name);
}

function isImage(file: ArchiveAttachment): boolean {
  return (file.content_type ?? "").startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.filename ?? "");
}

/**
 * The result tables of a post: wide screenshots (the game's classification screens).
 * Portrait graphics (pole, front row, speed master …) are skipped. Without size
 * information the first pictures are used.
 */
export function pickTableImages(files: readonly ArchiveAttachment[], max = 3): ArchiveAttachment[] {
  const images = files.filter(isImage);
  const sized = images.filter((file) => file.width && file.height);
  if (sized.length === images.length && images.length) {
    return sized.filter((file) => file.width! / file.height! >= 1.25).slice(0, max);
  }
  return images.slice(0, max);
}

export type ArchiveScanEntry = {
  channelId: string;
  messageId: string;
  league: string;
  season: number;
  round: number;
  sprint: boolean;
  countryCode: string | null;
  tables: number;
  postedAt: string;
};

/** A race posted twice (e.g. corrected results) counts once: the newest post wins. */
export function latestPerRace(entries: readonly ArchiveScanEntry[]): ArchiveScanEntry[] {
  const best = new Map<string, ArchiveScanEntry>();
  for (const entry of entries) {
    const key = `${entry.league}|${entry.season}|${entry.round}|${entry.sprint ? "S" : "R"}`;
    const current = best.get(key);
    if (!current || BigInt(entry.messageId) > BigInt(current.messageId)) best.set(key, entry);
  }
  return [...best.values()].sort((a, b) => a.league.localeCompare(b.league) || a.season - b.season || a.round - b.round || Number(a.sprint) - Number(b.sprint));
}

/** Season name used in the archive ("Saison 7"), same spelling as the manual import. */
export function archiveSeasonLabel(season: number): string {
  return `Saison ${season}`;
}

/** "SHANGHAI GRAND PRIX 2026" → "Shanghai Grand Prix". */
export function cleanRaceName(raw: string | null | undefined): string | null {
  const text = (raw ?? "").replace(/\b(19|20)\d{2}\b/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const lower = text === text.toUpperCase() ? text.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, gap: string, letter: string) => gap + letter.toUpperCase()) : text;
  return lower.slice(0, 120);
}
