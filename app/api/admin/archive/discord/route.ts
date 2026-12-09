import { DiscordArchiveError, listArchiveChannels, scanArchiveChannels } from "@/lib/archive/discord-archive";
import { archiveRouteGuard } from "@/lib/archive/discord-archive-route";

export const runtime = "nodejs";
export const maxDuration = 120;

function failure(error: unknown, label: string) {
  if (error instanceof DiscordArchiveError) return Response.json({ message: error.message }, { status: 400 });
  console.error(`[archive-discord] ${label} failed.`, { error: error instanceof Error ? error.message : "unknown" });
  return Response.json({ message: "Discord konnte gerade nicht gelesen werden. Bitte nochmal versuchen." }, { status: 502 });
}

/** Channels of the connected Discord server that carry a league number. */
export async function GET(request: Request) {
  const denied = await archiveRouteGuard(request);
  if (denied) return denied;
  try {
    return Response.json({ channels: await listArchiveChannels() });
  } catch (error: unknown) {
    return failure(error, "Channel list");
  }
}

/** Scans the chosen channels for result posts. Nothing is saved. */
export async function POST(request: Request) {
  const denied = await archiveRouteGuard(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { channelIds?: unknown } | null;
  const channelIds = Array.isArray(body?.channelIds) ? body.channelIds.filter((id): id is string => typeof id === "string" && /^\d{5,25}$/.test(id)).slice(0, 20) : [];
  if (!channelIds.length) return Response.json({ message: "Bitte mindestens einen Kanal wählen." }, { status: 400 });
  try {
    return Response.json(await scanArchiveChannels(channelIds));
  } catch (error: unknown) {
    return failure(error, "Scan");
  }
}
