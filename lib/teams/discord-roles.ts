import "server-only";

import { unstable_cache } from "next/cache";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";

/**
 * Lightweight Discord REST access (no gateway connection), suitable for
 * serverless requests. Every failure degrades to "no roles": the team area
 * then still works for app team members.
 */

async function guildId(): Promise<string | null> {
  const fromEnvironment = process.env.DISCORD_GUILD_ID?.trim();
  if (fromEnvironment) return fromEnvironment;
  const settings = await getPrismaClient().discordGuildSettings.findFirst({
    where: { enabled: true },
    orderBy: { id: "asc" },
    select: { guildId: true },
  });
  return settings?.guildId ?? null;
}

async function discordGet<T>(path: string): Promise<T | null> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return null;
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(4_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`DISCORD_HTTP_${response.status}`);
  return (await response.json()) as T;
}

const memberRoleIds = unstable_cache(
  async (discordUserId: string): Promise<string[]> => {
    try {
      const guild = await guildId();
      if (!guild) return [];
      const member = await discordGet<{ roles?: unknown }>(
        `/guilds/${guild}/members/${discordUserId}`,
      );
      return Array.isArray(member?.roles)
        ? member.roles.filter((role): role is string => typeof role === "string")
        : [];
    } catch (error: unknown) {
      logger.warn("Discord member roles unavailable", {
        reason: error instanceof Error ? error.message : "unknown",
      });
      return [];
    }
  },
  ["team-area-discord-member-roles"],
  { revalidate: 120 },
);

export async function getDiscordMemberRoleIds(
  discordUserId: string | null,
): Promise<Set<string>> {
  if (!discordUserId || !/^\d{15,25}$/.test(discordUserId)) return new Set();
  return new Set(await memberRoleIds(discordUserId));
}

export type DiscordRoleOption = { id: string; name: string; color: string | null };
export type DiscordChannelOption = { id: string; name: string };

/** Text channels of the server, in Discord's order (for the driver-number list picker). */
export async function getDiscordGuildTextChannels(): Promise<DiscordChannelOption[] | null> {
  try {
    const guild = await guildId();
    if (!guild) return null;
    const channels = await discordGet<Array<{ id: string; name?: string; type?: number; position?: number }>>(`/guilds/${guild}/channels`);
    if (!channels) return null;
    return channels
      .filter((channel) => channel.type === 0 || channel.type === 5)
      .sort((left, right) => (left.position ?? 0) - (right.position ?? 0))
      .map((channel) => ({ id: channel.id, name: channel.name ?? channel.id }));
  } catch (error: unknown) {
    logger.warn("Discord guild channels unavailable", {
      reason: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

/** Guild roles for the admin role picker (managed/bot roles and @everyone excluded). */
export async function getDiscordGuildRoles(): Promise<DiscordRoleOption[] | null> {
  try {
    const guild = await guildId();
    if (!guild) return null;
    const roles = await discordGet<
      Array<{ id: string; name: string; color: number; managed: boolean; position: number }>
    >(`/guilds/${guild}/roles`);
    if (!roles) return null;
    return roles
      .filter((role) => !role.managed && role.id !== guild)
      .sort((left, right) => right.position - left.position)
      .map((role) => ({
        id: role.id,
        name: role.name,
        color: role.color ? `#${role.color.toString(16).padStart(6, "0")}` : null,
      }));
  } catch (error: unknown) {
    logger.warn("Discord guild roles unavailable", {
      reason: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}
