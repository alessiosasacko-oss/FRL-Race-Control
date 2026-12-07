export type LiveStream = {
  login: string;
  displayName: string;
  title: string;
  game: string;
  viewers: number;
  startedAt: string;
  thumbnailUrl: string;
};

type RawStream = {
  user_login?: unknown; user_name?: unknown; title?: unknown; game_name?: unknown;
  viewer_count?: unknown; started_at?: unknown; thumbnail_url?: unknown; type?: unknown;
};

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Twitch "Get Streams" answer → live streams by login. Only type "live" counts. */
export function parseStreams(body: unknown, thumbnailVersion = ""): LiveStream[] {
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  return (data as RawStream[]).flatMap((raw) => {
    const login = text(raw.user_login).toLowerCase();
    if (!login || (raw.type !== undefined && raw.type !== "live")) return [];
    const thumbnail = text(raw.thumbnail_url).replace("{width}", "640").replace("{height}", "360");
    return [{
      login,
      displayName: text(raw.user_name) || login,
      title: text(raw.title),
      game: text(raw.game_name),
      viewers: typeof raw.viewer_count === "number" ? raw.viewer_count : 0,
      startedAt: text(raw.started_at),
      // Twitch keeps the thumbnail URL fixed; a version keeps browsers from showing an old frame.
      thumbnailUrl: thumbnail && thumbnailVersion ? `${thumbnail}?v=${thumbnailVersion}` : thumbnail,
    }];
  });
}

/** Twitch takes at most 100 logins per request. */
export function chunkLogins(logins: readonly string[], size = 100): string[][] {
  const unique = [...new Set(logins.map((login) => login.toLowerCase()))];
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += size) chunks.push(unique.slice(index, index + size));
  return chunks;
}

/** "seit 1 Std. 12 Min." for a stream start. */
export function liveSince(startedAt: string, now = Date.now()): string {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return "";
  const minutes = Math.max(0, Math.floor((now - started) / 60000));
  const hours = Math.floor(minutes / 60);
  return hours ? `seit ${hours} Std. ${minutes % 60} Min.` : `seit ${minutes} Min.`;
}

export type TwitchUser = { id: string; login: string; displayName: string; imageUrl: string; broadcasterType: string };

/** Twitch "Get Users" answer → the first account, or null when the login does not exist. */
export function parseTwitchUser(body: unknown): TwitchUser | null {
  const data = (body as { data?: unknown })?.data;
  const raw = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (!raw || typeof raw.login !== "string" || !raw.login) return null;
  return {
    id: text(raw.id),
    login: raw.login.toLowerCase(),
    displayName: text(raw.display_name) || raw.login,
    imageUrl: text(raw.profile_image_url),
    broadcasterType: text(raw.broadcaster_type),
  };
}
