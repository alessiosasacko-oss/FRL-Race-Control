import { getCurrentUser } from "@/lib/auth/session";
import { getLiveSummary } from "@/lib/twitch/live-queries";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return Response.json(await getLiveSummary(), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ liveCount: 0, leagues: [], names: [] }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
