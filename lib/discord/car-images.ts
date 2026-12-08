import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";
import { ownedTeamLogoPaths, removeTeamLogoFiles, uploadTeamCarImage } from "@/lib/storage/team-logo-storage";
import { discordGet } from "./driver-roster";
import { carPickReplaces, isCarChannelName, pickCarImages, type CarIssue, type CarMessage } from "./car-images-parse";

type RawChannel = { id: string; name?: string; type?: number };
export type CarSyncResult = { channel: string | null; updated: string[]; issues: CarIssue[] };

const MAX_BYTES = 15 * 1024 * 1024;

async function readMessages(channelId: string, token: string, pages: number): Promise<CarMessage[] | null> {
  const all: CarMessage[] = [];
  let before: string | null = null;
  for (let page = 0; page < pages; page++) {
    const result: { status: number; body: CarMessage[] | null } = await discordGet<CarMessage[]>(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`, token);
    if (!result.body) return page === 0 ? null : all;
    all.push(...result.body);
    before = result.body.at(-1)?.id ?? null;
    if (result.body.length < 100 || !before) break;
  }
  return all;
}

async function download(url: string): Promise<Uint8Array | null> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) return null;
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length > MAX_BYTES ? null : bytes;
}

/**
 * Reads the car-image channel and stores the newest car picture of every team.
 * The channel is the one picked in the Discord settings, otherwise found by its
 * name ("team-autos", "autobilder", …). Pictures already stored are skipped.
 * full = read up to 500 messages (manual run) instead of the newest 100.
 */
export async function syncTeamCarImages(guildId: string, full = false): Promise<CarSyncResult> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return { channel: null, updated: [], issues: [] };
  const prisma = getPrismaClient();
  const settings = await prisma.discordGuildSettings.findFirst({ where: { guildId }, select: { carImageChannelId: true } });

  let channel: RawChannel | null = null;
  const channels = await discordGet<RawChannel[]>(`/guilds/${guildId}/channels`, token);
  const textChannels = (channels.body ?? []).filter((item) => item.type === 0 || item.type === 5);
  if (settings?.carImageChannelId) {
    channel = textChannels.find((item) => item.id === settings.carImageChannelId) ?? (channels.body ? null : { id: settings.carImageChannelId });
    if (!channel) return { channel: null, updated: [], issues: [{ discordName: "Autobilder", message: "der eingestellte Autobilder-Kanal existiert nicht mehr" }] };
  } else {
    channel = textChannels.find((item) => isCarChannelName(item.name ?? "")) ?? null;
    if (!channel) return { channel: null, updated: [], issues: [] };
  }
  const channelName = channel.name ?? channel.id;

  const messages = await readMessages(channel.id, token, full ? 5 : 1);
  if (!messages) return { channel: channelName, updated: [], issues: [{ discordName: "Autobilder", message: `#${channelName} kann nicht gelesen werden – der Bot braucht dort „Nachrichtenverlauf lesen“` }] };

  const teams = await prisma.teamOrganization.findMany({
    where: { archivedAt: null },
    select: { id: true, name: true, shortName: true, discordRoleId: true, carImageUrl: true, carImageSourceId: true },
  });
  const { picks, issues } = pickCarImages(messages, teams);
  const updated: string[] = [];
  for (const pick of picks) {
    const team = teams.find((item) => item.id === pick.organizationId);
    if (!team || !carPickReplaces(team.carImageSourceId, pick)) continue;
    if (pick.size && pick.size > MAX_BYTES) {
      issues.push({ discordName: team.name, message: "Autobild ist größer als 15 MB" });
      continue;
    }
    try {
      const bytes = await download(pick.url);
      if (!bytes) {
        issues.push({ discordName: team.name, message: "Autobild konnte nicht geladen werden" });
        continue;
      }
      const carImageUrl = await uploadTeamCarImage(bytes, team.id);
      await prisma.teamOrganization.update({ where: { id: team.id }, data: { carImageUrl, carImageSourceId: pick.sourceId } });
      updated.push(team.name);
      const old = ownedTeamLogoPaths(team.carImageUrl, team.id);
      if (old.length) await removeTeamLogoFiles(old).catch(() => undefined);
    } catch (error: unknown) {
      logger.warn("discord.car-image.failed", { organizationId: team.id, error: error instanceof Error ? error.message : String(error) });
      issues.push({ discordName: team.name, message: "Autobild konnte nicht gespeichert werden (Format PNG, JPG oder WEBP)" });
    }
  }
  return { channel: channelName, updated, issues };
}
