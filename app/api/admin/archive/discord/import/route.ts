import { revalidatePath } from "next/cache";
import { DiscordArchiveError, importArchivePost } from "@/lib/archive/discord-archive";
import { archiveRouteGuard } from "@/lib/archive/discord-archive-route";
import { VisionError } from "@/lib/archive/vision";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Reads one Discord result post with the image AI and saves the race in the archive. */
export async function POST(request: Request) {
  const denied = await archiveRouteGuard(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { channelId?: unknown; messageId?: unknown } | null;
  const id = (value: unknown) => (typeof value === "string" && /^\d{5,25}$/.test(value) ? value : null);
  const channelId = id(body?.channelId);
  const messageId = id(body?.messageId);
  if (!channelId || !messageId) return Response.json({ message: "Ungültiger Post." }, { status: 400 });
  try {
    const outcome = await importArchivePost(channelId, messageId);
    for (const path of ["/admin/archiv", "/statistiken"]) revalidatePath(path);
    revalidatePath("/drivers", "layout");
    return Response.json(outcome);
  } catch (error: unknown) {
    if (error instanceof VisionError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.code === "BUSY" ? 503 : error.code === "NOT_CONFIGURED" ? 503 : 502 });
    }
    if (error instanceof DiscordArchiveError) return Response.json({ message: error.message }, { status: 422 });
    console.error("[archive-discord] Import failed.", { error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: "Das Rennen konnte nicht gespeichert werden." }, { status: 500 });
  }
}
