import "server-only";

import type { DiscordChannelPurpose } from "@/domain/enums";
import { getPrismaClient } from "@/lib/db/prisma";

/**
 * Posts one image straight to a Discord channel through the REST API (no
 * gateway connection, works on serverless). The bot needs "Send Messages" and
 * "Attach Files" in the channel.
 */

export class DiscordPostError extends Error {
  constructor(public readonly code: "BOT_TOKEN_MISSING" | "CHANNEL_MISSING" | "FORBIDDEN" | "CHANNEL_NOT_FOUND" | "FAILED", message?: string) {
    super(message ?? code);
    this.name = "DiscordPostError";
  }
}

export const discordPostMessages: Record<DiscordPostError["code"], string> = {
  BOT_TOKEN_MISSING: "Der Discord-Bot ist nicht eingerichtet (DISCORD_BOT_TOKEN fehlt).",
  CHANNEL_MISSING: "Für diese Grafik ist kein Discord-Kanal festgelegt (Admin → Automatisierung → Discord).",
  FORBIDDEN: "Der Bot darf in diesem Kanal nicht schreiben oder keine Dateien senden.",
  CHANNEL_NOT_FOUND: "Der eingestellte Discord-Kanal existiert nicht mehr.",
  FAILED: "Discord hat die Grafik nicht angenommen. Bitte erneut versuchen.",
};

/** Channel for a purpose: the league's own channel, for global graphics the GLOBAL one. */
export async function channelForPurpose(purpose: DiscordChannelPurpose, leagueId: number | null) {
  const mapping = await getPrismaClient().discordChannelMapping.findFirst({
    where: {
      enabled: true,
      purpose,
      scopeKey: leagueId ? `LEAGUE:${leagueId}` : "GLOBAL",
      guildSettings: { enabled: true },
    },
    orderBy: { id: "asc" },
    select: { channelId: true, channelName: true },
  });
  return mapping;
}

export async function postImageToDiscord(input: {
  channelId: string;
  content: string;
  fileName: string;
  png: Buffer;
}): Promise<{ messageId: string }> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new DiscordPostError("BOT_TOKEN_MISSING");
  for (let attempt = 0; attempt < 3; attempt++) {
    const form = new FormData();
    form.set("payload_json", JSON.stringify({
      content: input.content.slice(0, 1900),
      attachments: [{ id: 0, filename: input.fileName }],
      allowed_mentions: { parse: [] },
    }));
    form.set("files[0]", new Blob([new Uint8Array(input.png)], { type: "image/png" }), input.fileName);
    const response = await fetch(`https://discord.com/api/v10/channels/${input.channelId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bot ${token}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) {
      const message = await response.json() as { id?: string };
      return { messageId: message.id ?? "" };
    }
    if (response.status === 429) {
      const body = await response.json().catch(() => null) as { retry_after?: number } | null;
      await new Promise((resolve) => setTimeout(resolve, Math.min(10, Number(body?.retry_after ?? 1)) * 1000));
      continue;
    }
    if (response.status === 403) throw new DiscordPostError("FORBIDDEN");
    if (response.status === 404) throw new DiscordPostError("CHANNEL_NOT_FOUND");
    throw new DiscordPostError("FAILED", `DISCORD_HTTP_${response.status}`);
  }
  throw new DiscordPostError("FAILED", "DISCORD_RATE_LIMITED");
}
