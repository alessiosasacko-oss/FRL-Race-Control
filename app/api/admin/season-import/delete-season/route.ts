import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { deleteSeasonCompletely } from "@/lib/season-import/import";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Deletes a whole (non-current) season; the exact season name must be sent to confirm. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageMasterData)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { seasonId?: unknown; confirmName?: unknown } | null;
  const seasonId = Number(body?.seasonId);
  if (!Number.isInteger(seasonId) || typeof body?.confirmName !== "string") return Response.json({ message: "Ungültige Daten." }, { status: 400 });
  try {
    const deleted = await deleteSeasonCompletely(seasonId, body.confirmName);
    console.info("[season-import] Season deleted.", { actorId: user.id, seasonId, name: deleted.name });
    return Response.json({ ok: true, ...deleted });
  } catch (error: unknown) {
    console.error("[season-import] Delete failed.", { seasonId, error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: error instanceof Error ? error.message : "Löschen fehlgeschlagen." }, { status: 500 });
  }
}
