import "server-only";

import sharp from "sharp";
import { getPrismaClient } from "@/lib/db/prisma";
import { countryName } from "@/lib/countries";
import { discordGet } from "@/lib/discord/driver-roster";
import { configuredGuildId } from "@/lib/discord/member-sync";
import { reconcileDriverCareerStatsMany } from "@/lib/drivers/career-stats";
import { claimArchiveResults, importArchiveRaces, knownDriverNames } from "./archive";
import {
  archiveChannelLeague,
  archiveSeasonLabel,
  cleanRaceName,
  isArchiveResultChannel,
  latestPerRace,
  parseArchiveCaption,
  pickTableImages,
  type ArchiveAttachment,
  type ArchiveScanEntry,
} from "./discord-archive-parse";
import { validateArchiveRows, type ArchiveRowDraft } from "./rows";
import { readResultImage, VisionError } from "./vision";
import { mergeVisionReading, type VisionReading } from "./vision-format";

type RawChannel = { id: string; name?: string; type?: number; position?: number; parent_id?: string | null };
type RawMessage = { id: string; content?: string; timestamp?: string; attachments?: ArchiveAttachment[] };

export class DiscordArchiveError extends Error {}

/** Older posts are read page by page (100 per request); 30 pages cover years of results. */
const MAX_PAGES = 30;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function token(): string {
  const value = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!value) throw new DiscordArchiveError("Der Discord-Bot ist nicht eingerichtet (DISCORD_BOT_TOKEN fehlt).");
  return value;
}

async function guildChannels(): Promise<RawChannel[]> {
  const guildId = await configuredGuildId();
  if (!guildId) throw new DiscordArchiveError("Es ist noch kein Discord-Server verbunden.");
  const result = await discordGet<RawChannel[]>(`/guilds/${guildId}/channels`, token());
  if (!result.body) throw new DiscordArchiveError("Die Kanäle des Discord-Servers konnten nicht gelesen werden.");
  return result.body;
}

export type ArchiveChannel = { id: string; name: string; league: string; suggested: boolean };

/** Text channels with a league number; result channels ("fX-ergebnisse") are pre-selected. */
export async function listArchiveChannels(): Promise<ArchiveChannel[]> {
  const channels = await guildChannels();
  return channels
    .filter((channel) => (channel.type === 0 || channel.type === 5) && channel.name && archiveChannelLeague(channel.name))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((channel) => ({ id: channel.id, name: channel.name!, league: archiveChannelLeague(channel.name!)!, suggested: isArchiveResultChannel(channel.name!) }));
}

async function readAllMessages(channelId: string): Promise<{ messages: RawMessage[]; readable: boolean }> {
  const all: RawMessage[] = [];
  let before: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result: { status: number; body: RawMessage[] | null } = await discordGet<RawMessage[]>(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`, token());
    if (!result.body) return { messages: all, readable: page > 0 };
    all.push(...result.body);
    before = result.body.at(-1)?.id ?? null;
    if (result.body.length < 100 || !before) break;
  }
  return { messages: all, readable: true };
}

export type ArchiveScanResult = {
  entries: (ArchiveScanEntry & { channelName: string; imported: boolean })[];
  problems: string[];
};

/** Finds every result post ("R8 S7 …" with pictures) in the chosen channels. Nothing is saved. */
export async function scanArchiveChannels(channelIds: readonly string[]): Promise<ArchiveScanResult> {
  const channels = new Map((await guildChannels()).map((channel) => [channel.id, channel]));
  const found: (ArchiveScanEntry & { channelName: string })[] = [];
  const problems: string[] = [];
  for (const channelId of channelIds) {
    const channel = channels.get(channelId);
    const league = channel?.name ? archiveChannelLeague(channel.name) : null;
    if (!channel?.name || !league) {
      problems.push(`Kanal ${channel?.name ?? channelId} hat keine Liga im Namen (z. B. „f1-ergebnisse“).`);
      continue;
    }
    const { messages, readable } = await readAllMessages(channelId);
    if (!readable) {
      problems.push(`#${channel.name} kann nicht gelesen werden – der Bot braucht dort „Kanal ansehen“ und „Nachrichtenverlauf lesen“.`);
      continue;
    }
    let posts = 0;
    for (const message of messages) {
      const caption = parseArchiveCaption(message.content ?? "");
      const tables = pickTableImages(message.attachments ?? []);
      if (!caption || !tables.length) continue;
      posts += 1;
      found.push({ channelId, channelName: channel.name, messageId: message.id, league, ...caption, tables: tables.length, postedAt: message.timestamp ?? "" });
    }
    if (!posts) problems.push(`In #${channel.name} wurden keine Ergebnis-Posts („R1 S7 …“ mit Bildern) gefunden.`);
  }
  const entries = latestPerRace(found) as (ArchiveScanEntry & { channelName: string })[];
  const imported = await getPrismaClient().archiveRace.findMany({
    where: { season: { name: { in: [...new Set(entries.map((entry) => archiveSeasonLabel(entry.season)))] } } },
    select: { round: true, season: { select: { name: true, leagueCode: true } } },
  });
  const done = new Set(imported.map((race: { round: number; season: { name: string; leagueCode: string } }) => `${race.season.leagueCode}|${race.season.name}|${race.round}`));
  return {
    entries: entries.map((entry) => ({ ...entry, imported: done.has(`${entry.league}|${archiveSeasonLabel(entry.season)}|${entry.round}`) })),
    problems,
  };
}

/** Downloads one picture and turns it into a JPEG the image AI accepts (max. 2000 px). */
async function tableImage(file: ArchiveAttachment): Promise<string> {
  const url = file.url ?? file.proxy_url;
  if (!url || !/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(url)) throw new DiscordArchiveError("Ein Bild hat keine gültige Discord-Adresse.");
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new DiscordArchiveError("Ein Bild konnte nicht von Discord geladen werden.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) throw new DiscordArchiveError("Ein Bild ist zu groß.");
  const jpeg = await sharp(bytes).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
  return jpeg.toString("base64");
}

export type ArchiveImportOutcome = {
  race: string;
  results: number;
  uncertain: number;
  unlinked: number;
  notes: string[];
};

/**
 * Reads the result pictures of one post with the image AI and saves the race in the
 * archive (an existing race of the same season, league and round is replaced).
 * Sprint posts are skipped like in the manual import.
 */
export async function importArchivePost(channelId: string, messageId: string): Promise<ArchiveImportOutcome> {
  const auth = token();
  const [channel, message] = await Promise.all([
    discordGet<RawChannel>(`/channels/${channelId}`, auth),
    discordGet<RawMessage>(`/channels/${channelId}/messages/${messageId}`, auth),
  ]);
  const league = channel.body?.name ? archiveChannelLeague(channel.body.name) : null;
  if (!league || !message.body) throw new DiscordArchiveError("Der Post konnte nicht mehr gelesen werden.");
  const caption = parseArchiveCaption(message.body.content ?? "");
  if (!caption) throw new DiscordArchiveError("Im Post steht keine Runde/Saison (z. B. „R8 S7“).");
  const season = archiveSeasonLabel(caption.season);
  const round = String(caption.round);
  if (caption.sprint) return { race: `${league} ${season} R${round} Sprint`, results: 0, uncertain: 0, unlinked: 0, notes: ["Sprint – wird im Archiv nicht gezählt."] };

  const files = pickTableImages(message.body.attachments ?? [], 2);
  if (!files.length) throw new DiscordArchiveError("Im Post ist kein Ergebnisbild.");
  const knownDrivers = await knownDriverNames();
  const context = `${league} ${season}, Runde ${round} – offizielles Endergebnis aus dem FRL-Discord`;
  const readings: VisionReading[] = [];
  const notes: string[] = [];
  for (const file of files) {
    try {
      readings.push(await readResultImage({ mediaType: "image/jpeg", base64: await tableImage(file), knownDrivers, context }));
    } catch (error: unknown) {
      if (error instanceof VisionError && error.code !== "UNREADABLE") throw error;
      notes.push("Ein Bild war kein lesbares Ergebnis.");
    }
  }
  const race = readings.filter((reading) => reading.kind === "race");
  if (!race.length) throw new DiscordArchiveError("Auf den Bildern wurde kein Rennergebnis erkannt.");
  const raceName = cleanRaceName(race[0].raceName) ?? (caption.countryCode ? `${countryName(caption.countryCode)} GP` : `Runde ${round}`);
  const target = { season, league, round, race: raceName };
  let rows: ArchiveRowDraft[] = [];
  // Race first, then qualifying (sets the pole on the race rows).
  for (const reading of [...race.slice(0, 1), ...readings.filter((item) => item.kind === "qualifying")]) {
    const merged = mergeVisionReading(rows, reading, target);
    rows = merged.rows;
    if (reading.kind === "qualifying") notes.push(merged.note);
  }
  const { races, errors } = validateArchiveRows(rows);
  if (errors.length) throw new DiscordArchiveError(`Nicht gespeichert: ${errors.slice(0, 2).map((error) => error.message).join(" · ")}`);
  const saved = await importArchiveRaces(races);
  const claimed = await claimArchiveResults();
  await reconcileDriverCareerStatsMany([...saved.affectedDriverIds, ...claimed.driverIds]);
  return {
    race: raceName,
    results: saved.results,
    uncertain: race[0].rows.filter((row) => row.uncertain).length,
    unlinked: saved.unlinkedNames,
    notes,
  };
}
