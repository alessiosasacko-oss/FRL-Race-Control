import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { importSeasonLineup, type LineupEntry } from "@/lib/season-import/lineup";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Season line-up (team or EF per driver) for an imported season – silently, no notifications. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageMasterData)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { seasonId?: unknown; entries?: unknown } | null;
  const seasonId = Number(body?.seasonId);
  const entries = Array.isArray(body?.entries) ? (body.entries as LineupEntry[]) : null;
  if (!Number.isInteger(seasonId) || !entries || entries.length > 600 || entries.some((entry) => typeof entry?.driver !== "string" || typeof entry?.league !== "string")) {
    return Response.json({ message: "Ungültige Daten." }, { status: 400 });
  }
  try {
    const report = await importSeasonLineup(seasonId, entries);
    console.info("[season-import] Line-up imported.", { actorId: user.id, seasonId, assigned: report.assigned });
    return Response.json(report);
  } catch (error: unknown) {
    console.error("[season-import] Line-up failed.", { seasonId, error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: error instanceof Error ? error.message : "Line-up fehlgeschlagen." }, { status: 500 });
  }
}
