import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { logger } from "@/lib/observability/logger";
import { matchRosterName, mergeRoster, rosterChannelLeague, rosterNameKey, type RosterEntry } from "./driver-roster-parse";

type RosterLoad = { roster: Map<string, RosterEntry>; channels: string[]; problems: string[] };
type RawChannel = { id: string; name?: string; type?: number };
type RawMessage = { id?: string; content?: string };

let cache: { at: number; key: string; value: RosterLoad } | null = null;
const CACHE_MS = 60_000;

export async function discordGet<T>(path: string, token: string): Promise<{ status: number; body: T | null }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 429) {
      const retry = Number(((await response.json().catch(() => null)) as { retry_after?: number } | null)?.retry_after ?? 1);
      await new Promise((resolve) => setTimeout(resolve, Math.min(5, retry) * 1000));
      continue;
    }
    return { status: response.status, body: response.ok ? ((await response.json()) as T) : null };
  }
  return { status: 429, body: null };
}

/** At most this many messages per list channel (10 pages of 100). */
const MAX_LIST_MESSAGES = 1000;

/**
 * Every message of a channel, newest first. Discord hands out at most 100 per
 * request, so older pages are fetched with ?before= until the channel is read.
 */
async function readChannelMessages(channelId: string, token: string): Promise<{ status: number; body: RawMessage[] | null; truncated: boolean }> {
  const all: RawMessage[] = [];
  let before: string | null = null;
  while (all.length < MAX_LIST_MESSAGES) {
    const page: { status: number; body: RawMessage[] | null } = await discordGet<RawMessage[]>(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`, token);
    if (!page.body) return all.length ? { status: page.status, body: all, truncated: false } : { status: page.status, body: null, truncated: false };
    all.push(...page.body);
    const oldest = page.body.at(-1)?.id;
    if (page.body.length < 100 || !oldest) return { status: page.status, body: all, truncated: false };
    before = oldest;
  }
  return { status: 200, body: all, truncated: true };
}

/**
 * Reads the driver-number list of every league: the channel picked in the
 * Discord settings, otherwise the one named "#fX-fahrernummer". Needs the bot to
 * see the channels and – in the Discord developer portal – the "Message Content Intent".
 * fresh = skip the one-minute cache (manual refresh).
 */
export async function loadDriverRoster(guildId: string, fresh = false): Promise<RosterLoad> {
  const configured = await getPrismaClient().league.findMany({
    where: { discordNumberChannelId: { not: null } },
    select: { code: true, discordNumberChannelId: true },
  });
  const key = `${guildId}|${configured.map((league) => `${league.code}:${league.discordNumberChannelId}`).join(",")}`;
  if (!fresh && cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.value;
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return { roster: new Map(), channels: [], problems: [] };

  const problems: string[] = [];
  const channels = await discordGet<RawChannel[]>(`/guilds/${guildId}/channels`, token);
  if (!channels.body) throw new Error(`DISCORD_CHANNELS_HTTP_${channels.status}`);
  const textChannels = channels.body.filter((channel) => channel.type === 0 || channel.type === 5);
  const picked = new Map(configured.map((league) => [leagueShortLabel(league.code), league.discordNumberChannelId as string]));
  const pickedIds = new Set(picked.values());
  const lists: Array<{ id: string; name: string; leagueCode: string }> = [];
  for (const [leagueCode, channelId] of picked) {
    const channel = textChannels.find((candidate) => candidate.id === channelId);
    if (!channel) problems.push(`${leagueCode}: der eingestellte Fahrernummer-Kanal existiert nicht mehr`);
    else lists.push({ id: channel.id, name: channel.name ?? channel.id, leagueCode });
  }
  // Leagues without a picked channel: found by the channel name.
  for (const channel of textChannels) {
    const leagueCode = rosterChannelLeague(channel.name ?? "");
    if (!leagueCode || picked.has(leagueCode) || pickedIds.has(channel.id)) continue;
    lists.push({ id: channel.id, name: channel.name ?? "", leagueCode });
  }

  const messages: Array<{ leagueCode: string; content: string }> = [];
  let sawMessagesWithoutText = false;
  for (const list of lists) {
    const result = await readChannelMessages(list.id, token);
    if (!result.body) {
      problems.push(`#${list.name}: Bot kann den Kanal nicht lesen (${result.status})`);
      continue;
    }
    if (result.truncated) problems.push(`#${list.name}: mehr als ${MAX_LIST_MESSAGES} Nachrichten – nur die neuesten wurden gelesen`);
    // Discord returns newest first – oldest first so newer lists win.
    for (const message of [...result.body].reverse()) {
      if (!message.content) {
        sawMessagesWithoutText = true;
        continue;
      }
      messages.push({ leagueCode: list.leagueCode, content: message.content });
    }
  }
  if (sawMessagesWithoutText && messages.length === 0) {
    problems.push("Nachrichten ohne Text – im Discord Developer Portal beim Bot den „Message Content Intent“ einschalten");
  }

  const value = { roster: mergeRoster(messages), channels: lists.map((list) => list.name), problems };
  cache = { at: Date.now(), key, value };
  return value;
}

export type RosterChange = { discordName: string; message: string };

type RosterUser = { userId: number; discordId: string; displayName: string };
type MemberNames = { nickname: string | null; globalName: string | null; username: string };

type RosterDriver = {
  id: number;
  userId: number | null;
  name: string;
  number: number;
  countryCode: string;
  eaName: string | null;
  leagueId: number | null;
  league: { code: string } | null;
};

/**
 * Discord wins: number, nationality and EA name of the drivers are taken from
 * the lists. Registered drivers are found by their Discord id; everyone else
 * (no app account, or a line written without @mention) by name or EA name –
 * but only when exactly one line fits. A number already used by someone else
 * in the same league moves that driver to the next free number.
 */
export async function applyDriverRoster(
  prisma: ReturnType<typeof getPrismaClient>,
  guildId: string,
  users: readonly RosterUser[],
  options: { members?: ReadonlyMap<string, MemberNames>; includeUnlinked?: boolean; fresh?: boolean } = {},
): Promise<{ changes: RosterChange[]; issues: RosterChange[]; read: { channels: string[]; entries: number }; discordIds: Map<number, string> }> {
  const changes: RosterChange[] = [];
  /** Driver → Discord account of his list line (for drivers without an app account: the profile picture). */
  const discordIds = new Map<number, string>();
  const issues: RosterChange[] = [];
  const { roster, channels, problems } = await loadDriverRoster(guildId, options.fresh);
  const read = { channels, entries: roster.size };
  for (const problem of problems) issues.push({ discordName: "Fahrernummern", message: problem });
  if (channels.length === 0) issues.push({ discordName: "Fahrernummern", message: "Keine #fX-fahrernummer-Kanäle gefunden (oder der Bot sieht sie nicht)" });
  if (channels.length === 0 || roster.size === 0) return { changes, issues, read, discordIds };

  const byUser = new Map(users.map((user) => [user.userId, user]));
  const drivers: RosterDriver[] = await prisma.driver.findMany({
    where: options.includeUnlinked
      ? { OR: [{ userId: { in: users.map((user) => user.userId) } }, { active: true }] }
      : { userId: { in: users.map((user) => user.userId) } },
    select: { id: true, userId: true, name: true, number: true, countryCode: true, eaName: true, leagueId: true, league: { select: { code: true } } },
  });

  const apply = async (driver: RosterDriver, entry: RosterEntry, label: string, how: string) => {
    if (entry.discordId) discordIds.set(driver.id, entry.discordId);
    const driverLeague = driver.league ? leagueShortLabel(driver.league.code) : null;
    const numberApplies = driver.leagueId !== null && driverLeague === entry.leagueCode;
    if (!numberApplies && driverLeague && entry.number !== driver.number) {
      issues.push({ discordName: label, message: `steht in der ${entry.leagueCode}-Nummernliste, fährt laut Rolle aber ${driverLeague}` });
    }

    const data: { number?: number; countryCode?: string; flag?: string; eaName?: string } = {};
    const notes: string[] = [];
    if (numberApplies && entry.number !== driver.number) {
      data.number = entry.number;
      notes.push(`Nummer ${driver.number} → ${entry.number}`);
    }
    if (entry.countryCode && entry.countryCode !== driver.countryCode) {
      data.countryCode = entry.countryCode;
      data.flag = entry.countryCode;
      notes.push(`Nation ${driver.countryCode} → ${entry.countryCode}`);
    }
    if (entry.eaName && entry.eaName !== driver.eaName) {
      data.eaName = entry.eaName;
      notes.push(`EA-Name ${entry.eaName}`);
    }
    if (notes.length === 0) return;

    try {
      await prisma.$transaction(async (transaction) => {
        if (data.number !== undefined && driver.leagueId !== null) {
          const holder = await transaction.driver.findFirst({
            where: { leagueId: driver.leagueId, number: data.number, id: { not: driver.id } },
            select: { id: true, name: true },
          });
          if (holder) {
            const taken = new Set(
              (await transaction.driver.findMany({ where: { leagueId: driver.leagueId }, select: { number: true } })).map((row) => row.number),
            );
            let free = 2;
            while (taken.has(free) || free === data.number) free++;
            await transaction.driver.update({ where: { id: holder.id }, data: { number: free } });
            notes.push(`${holder.name} bekommt dafür vorerst die ${free}`);
          }
        }
        await transaction.driver.update({ where: { id: driver.id }, data });
      });
      changes.push({ discordName: label, message: `${notes.join(", ")}${how}` });
    } catch (error: unknown) {
      logger.warn("Driver roster update failed", { driverId: driver.id, reason: error instanceof Error ? error.message : "unknown" });
      issues.push({ discordName: label, message: "Fahrernummer-Liste konnte nicht übernommen werden" });
    }
  };

  // 1. Registered drivers: by Discord id.
  const usedEntries = new Set<RosterEntry>();
  const handled = new Set<number>();
  for (const driver of drivers) {
    const user = driver.userId ? byUser.get(driver.userId) : undefined;
    const entry = user ? roster.get(user.discordId) : undefined;
    if (!user || !entry) continue;
    usedEntries.add(entry);
    handled.add(driver.id);
    await apply(driver, entry, user.displayName, "");
  }
  // Lines of registered users are theirs – never handed to someone else by name.
  for (const user of users) {
    const entry = roster.get(user.discordId);
    if (entry) usedEntries.add(entry);
  }

  // 2. Everyone else: by name (written name, Discord name behind the @, or EA name).
  const open = [...roster.values()].filter((entry) => !usedEntries.has(entry));
  const candidates = open.map((entry) => {
    const member = entry.discordId ? options.members?.get(entry.discordId) : undefined;
    const names = entry.discordId
      ? [member?.nickname, member?.globalName, member?.username, entry.eaName]
      : [entry.name, entry.eaName];
    return { item: entry, leagueCode: entry.leagueCode, keys: new Set(names.map(rosterNameKey).filter((key) => key.length >= 3)) };
  });
  const entryLabel = (entry: RosterEntry) => {
    const member = entry.discordId ? options.members?.get(entry.discordId) : undefined;
    return member?.nickname ?? member?.globalName ?? member?.username ?? entry.name ?? entry.eaName ?? `#${entry.number}`;
  };
  for (const driver of drivers) {
    if (handled.has(driver.id)) continue;
    const driverLeague = driver.league ? leagueShortLabel(driver.league.code) : null;
    const match = matchRosterName([rosterNameKey(driver.name), rosterNameKey(driver.eaName)], driverLeague, candidates);
    if (match.kind === "exact") {
      await apply(driver, match.item, driver.name, " (über den Namen erkannt)");
    } else if (match.kind === "similar") {
      await apply(driver, match.item, driver.name, ` (ähnlicher Name „${entryLabel(match.item)}“ in der ${match.item.leagueCode}-Liste)`);
    } else if (match.kind === "ambiguous") {
      issues.push({ discordName: driver.name, message: `passt auf ${match.count} Zeilen der Fahrernummer-Listen – bitte eindeutig schreiben` });
    } else if (!driver.userId) {
      issues.push({
        discordName: driver.name,
        message: `in keiner Fahrernummer-Liste gefunden${driverLeague ? ` (${driverLeague})` : ""} – Namen in der Liste prüfen oder einmal mit Discord anmelden`,
      });
    }
  }
  return { changes, issues, read, discordIds };
}
