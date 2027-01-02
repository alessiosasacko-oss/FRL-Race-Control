import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { importSeasonRounds, type ImportInput } from "@/lib/season-import/import";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Season import: writes one league's rounds (silently: no Discord, no notifications). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageMasterData)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as ImportInput | null;
  if (!body?.season?.name || !body.leagueCode || !Array.isArray(body.rounds) || body.rounds.length > 30) return Response.json({ message: "Ungültige Daten." }, { status: 400 });
  try {
    return Response.json(await importSeasonRounds(body, user.id));
  } catch (error: unknown) {
    console.error("[season-import] Commit failed.", { error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: error instanceof Error ? error.message : "Import fehlgeschlagen." }, { status: 500 });
  }
}
