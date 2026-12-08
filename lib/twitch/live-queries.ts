import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { getLiveStreams } from "./api";
import type { LiveStream } from "./streams";

export type LiveDriver = {
  driverId: number;
  name: string;
  number: number;
  imageUrl: string | null;
  teamName: string | null;
  teamColor: string | null;
  login: string;
  /** Channel proven by a Twitch sign-in. */
  verified: boolean;
  stream: LiveStream;
};

export type LiveLeagueGroup = { leagueId: number | null; code: string; name: string; color: string | null; drivers: LiveDriver[] };

export type LiveOverview = {
  configured: boolean;
  error?: string;
  channelCount: number;
  liveCount: number;
  groups: LiveLeagueGroup[];
  /** Every saved channel – a player stays open even if the stream drops for a moment. */
  knownLogins: string[];
};

/** Active drivers with a Twitch channel, checked against Twitch and grouped by league. */
export async function getLiveOverview(): Promise<LiveOverview> {
  const drivers = await getPrismaClient().driver.findMany({
    where: { active: true, twitchLogin: { not: null } },
    select: {
      id: true, name: true, number: true, imageUrl: true, twitchLogin: true, twitchVerifiedAt: true,
      team: { select: { name: true, color: true } },
      league: { select: { id: true, code: true, name: true, color: true, displayOrder: true } },
    },
  });
  const withLogin = drivers.filter((driver): driver is typeof driver & { twitchLogin: string } => Boolean(driver.twitchLogin));
  const knownLogins = withLogin.map((driver) => driver.twitchLogin);
  if (!withLogin.length) return { configured: true, channelCount: 0, liveCount: 0, groups: [], knownLogins };

  const status = await getLiveStreams(knownLogins);
  const groups = new Map<string, LiveLeagueGroup & { order: number }>();
  for (const driver of withLogin) {
    const stream = status.streams.get(driver.twitchLogin);
    if (!stream) continue;
    const key = driver.league ? `l${driver.league.id}` : "none";
    const group = groups.get(key) ?? {
      leagueId: driver.league?.id ?? null,
      code: driver.league?.code ?? "–",
      name: driver.league?.name ?? "Ohne Liga",
      color: driver.league?.color ?? null,
      order: driver.league?.displayOrder ?? Number.MAX_SAFE_INTEGER,
      drivers: [],
    };
    group.drivers.push({
      driverId: driver.id, name: driver.name, number: driver.number, imageUrl: driver.imageUrl,
      teamName: driver.team?.name ?? null, teamColor: driver.team?.color ?? null,
      login: driver.twitchLogin, verified: Boolean(driver.twitchVerifiedAt), stream,
    });
    groups.set(key, group);
  }
  const sorted = [...groups.values()]
    .sort((a, b) => a.order - b.order || a.code.localeCompare(b.code))
    .map(({ order: _order, ...group }) => ({ ...group, drivers: group.drivers.sort((a, b) => b.stream.viewers - a.stream.viewers || a.name.localeCompare(b.name)) }));
  return {
    configured: status.configured,
    error: status.configured ? status.error : undefined,
    channelCount: withLogin.length,
    liveCount: sorted.reduce((sum, group) => sum + group.drivers.length, 0),
    groups: sorted,
    knownLogins,
  };
}

export type LiveSummary = { liveCount: number; leagues: { code: string; count: number }[]; names: string[] };

let summaryCache: { at: number; value: LiveSummary } | null = null;

/** Small answer for the LIVE badge in the top bar; shared for 30 s so hundreds of open tabs cost one query. */
export async function getLiveSummary(): Promise<LiveSummary> {
  if (summaryCache && Date.now() - summaryCache.at < 30_000) return summaryCache.value;
  const overview = await getLiveOverview();
  const value: LiveSummary = {
    liveCount: overview.configured ? overview.liveCount : 0,
    leagues: overview.groups.map((group) => ({ code: group.code, count: group.drivers.length })),
    names: overview.groups.flatMap((group) => group.drivers.map((driver) => driver.name)).slice(0, 6),
  };
  summaryCache = { at: Date.now(), value };
  return value;
}
