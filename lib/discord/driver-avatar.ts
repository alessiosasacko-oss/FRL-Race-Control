/** Discord's image server: pictures from there follow the Discord profile automatically. */
export const DISCORD_IMAGE_HOST = "https://cdn.discordapp.com/";

/** True when the driver has no own picture yet (none, or only the Discord profile picture). */
export function isDiscordDefaultImage(imageUrl: string | null | undefined): boolean {
  return !imageUrl || imageUrl.startsWith(DISCORD_IMAGE_HOST);
}

/**
 * The driver's picture after a Discord sync. Own uploads are never touched; without
 * one the Discord profile picture is the standard picture. undefined = no change.
 */
export function nextDriverImage(current: string | null, discordAvatar: string | null | undefined): string | null | undefined {
  if (!isDiscordDefaultImage(current)) return undefined;
  if (discordAvatar === undefined) return undefined; // Discord member unknown – keep what is there
  const next = discordAvatar && discordAvatar.startsWith(DISCORD_IMAGE_HOST) ? discordAvatar : null;
  return next === current ? undefined : next;
}
