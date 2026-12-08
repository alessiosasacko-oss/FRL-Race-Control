import "server-only";
import { chunkLogins, parseStreams, parseTwitchUser, type LiveStream, type TwitchUser } from "./streams";

export type LiveStatus =
  | { configured: false; streams: Map<string, LiveStream> }
  | { configured: true; streams: Map<string, LiveStream>; error?: string; checkedAt: string };

const CACHE_MS = 60_000;
let token: { value: string; expiresAt: number } | null = null;
let cache: { key: string; at: number; status: LiveStatus } | null = null;

function credentials() {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function twitchConfigured(): boolean {
  return credentials() !== null;
}

/** App access token (client credentials) – only public data, no user login needed. */
async function appToken(clientId: string, clientSecret: string, fresh = false): Promise<string> {
  if (!fresh && token && token.expiresAt > Date.now() + 60_000) return token.value;
  const response = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }),
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`TWITCH_TOKEN_${response.status}`);
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("TWITCH_TOKEN_EMPTY");
  token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return token.value;
}

async function fetchChunk(logins: string[], clientId: string, clientSecret: string, version: string): Promise<LiveStream[]> {
  const query = new URLSearchParams({ first: "100" });
  for (const login of logins) query.append("user_login", login);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`https://api.twitch.tv/helix/streams?${query.toString()}`, {
      headers: { "Client-Id": clientId, Authorization: `Bearer ${await appToken(clientId, clientSecret, attempt > 0)}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (response.status === 401 && attempt === 0) continue; // token expired early – fetch a new one once
    if (!response.ok) throw new Error(`TWITCH_STREAMS_${response.status}`);
    return parseStreams(await response.json(), version);
  }
  throw new Error("TWITCH_STREAMS_401");
}

/** Which of these channels are live right now (cached for a minute per server instance). */
export async function getLiveStreams(logins: readonly string[]): Promise<LiveStatus> {
  const keys = credentials();
  if (!keys) return { configured: false, streams: new Map() };
  const chunks = chunkLogins(logins);
  const key = chunks.flat().sort().join(",");
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.status;
  const version = String(Math.floor(Date.now() / CACHE_MS));
  try {
    const results = await Promise.all(chunks.map((chunk) => fetchChunk(chunk, keys.clientId, keys.clientSecret, version)));
    const status: LiveStatus = { configured: true, streams: new Map(results.flat().map((stream) => [stream.login, stream])), checkedAt: new Date().toISOString() };
    cache = { key, at: Date.now(), status };
    return status;
  } catch (error: unknown) {
    console.error("[twitch] live check failed", error instanceof Error ? error.message : "unknown");
    // Keep showing the last good answer for a while instead of an empty page.
    if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS * 5) return cache.status;
    return { configured: true, streams: new Map(), error: "Twitch ist gerade nicht erreichbar.", checkedAt: new Date().toISOString() };
  }
}

export type TwitchUserLookup = { status: "found"; user: TwitchUser } | { status: "missing" } | { status: "unavailable" };

const userCache = new Map<string, { at: number; result: TwitchUserLookup }>();

/** Does this Twitch account exist? Answers are kept 10 minutes; "unavailable" when Twitch is not set up or down. */
export async function lookupTwitchUser(login: string): Promise<TwitchUserLookup> {
  const keys = credentials();
  if (!keys) return { status: "unavailable" };
  const cached = userCache.get(login);
  if (cached && Date.now() - cached.at < 600_000) return cached.result;
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`https://api.twitch.tv/helix/users?${new URLSearchParams({ login }).toString()}`, {
        headers: { "Client-Id": keys.clientId, Authorization: `Bearer ${await appToken(keys.clientId, keys.clientSecret, attempt > 0)}` },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (response.status === 401 && attempt === 0) continue;
      if (response.status === 400) return { status: "missing" }; // Twitch rejects logins it can never have
      if (!response.ok) throw new Error(`TWITCH_USERS_${response.status}`);
      const user = parseTwitchUser(await response.json());
      const result: TwitchUserLookup = user ? { status: "found", user } : { status: "missing" };
      if (userCache.size > 500) userCache.clear();
      userCache.set(login, { at: Date.now(), result });
      return result;
    }
    return { status: "unavailable" };
  } catch (error: unknown) {
    console.error("[twitch] user lookup failed", error instanceof Error ? error.message : "unknown");
    return { status: "unavailable" };
  }
}

/** Login name for a Twitch user id (the id is what a Twitch sign-in proves). */
export async function twitchLoginForUserId(userId: string): Promise<string | null> {
  const keys = credentials();
  if (!keys || !/^\d{1,20}$/.test(userId)) return null;
  try {
    const response = await fetch(`https://api.twitch.tv/helix/users?${new URLSearchParams({ id: userId }).toString()}`, {
      headers: { "Client-Id": keys.clientId, Authorization: `Bearer ${await appToken(keys.clientId, keys.clientSecret)}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    return parseTwitchUser(await response.json())?.login ?? null;
  } catch {
    return null;
  }
}
