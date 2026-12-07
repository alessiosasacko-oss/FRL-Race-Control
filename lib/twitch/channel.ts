/** Twitch logins: 4–25 characters, letters, digits and underscores (older accounts may have 3). */
const LOGIN = /^[a-z0-9_]{3,25}$/;

/**
 * What people paste: "name", "@name", "twitch.tv/name", "https://www.twitch.tv/name/videos".
 * Returns the login in lower case, null for an empty field, "invalid" for anything else.
 */
export function normalizeTwitchLogin(input: string | null | undefined): string | null | "invalid" {
  let value = (input ?? "").trim();
  if (!value) return null;
  const url = /^(?:https?:\/\/)?(?:www\.|m\.)?twitch\.tv\/([^/?#\s]+)/i.exec(value);
  if (url) value = url[1];
  value = value.replace(/^@/, "").toLowerCase();
  return LOGIN.test(value) ? value : "invalid";
}

/** Twitch's own player. `parent` must be the host the page runs on, or Twitch refuses to play. */
export function twitchPlayerUrl(login: string, parent: string, muted: boolean): string {
  const params = new URLSearchParams({ channel: login, parent, muted: String(muted), autoplay: "true" });
  return `https://player.twitch.tv/?${params.toString()}`;
}

export function twitchChannelUrl(login: string): string {
  return `https://www.twitch.tv/${login}`;
}

/** Host without port, as Twitch expects it in `parent` ("localhost:3000" → "localhost"). */
export function embedParent(host: string | null | undefined): string {
  return (host ?? "").split(",")[0].trim().replace(/:\d+$/, "") || "frl-race-control.vercel.app";
}

/** The ?watch= list: known logins only, no doubles, at most four players. */
export function parseWatchList(raw: string | string[] | undefined, allowed: ReadonlySet<string>): string[] {
  const value = Array.isArray(raw) ? raw.join(",") : raw ?? "";
  const logins = value.split(",").map((item) => item.trim().toLowerCase()).filter((item) => allowed.has(item));
  return [...new Set(logins)].slice(0, 4);
}

/** Link target that adds or removes one channel from the current multi-view. */
export function toggleWatch(current: readonly string[], login: string): string[] {
  return current.includes(login) ? current.filter((item) => item !== login) : [...current, login].slice(-4);
}
