import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { renderFrlRaceClassification } from "@/lib/rlt/frl/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const MESSAGES: Record<string, string> = {
  RLT_RACE_NOT_FOUND: "Rennen nicht gefunden.",
  RLT_SESSION_NOT_PUBLISHED: "Für dieses Rennen ist noch kein veröffentlichtes Ergebnis vorhanden.",
  RLT_NO_RESULTS: "Die Session enthält noch keine Ergebnisse.",
};

/**
 * Test view of the RLT-theme graphics: /api/admin/results/rlt?raceId=56&league=F2
 * (optionally &sprint=1). Returns the PNG inline; nothing is stored or posted.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const url = new URL(request.url);
  const raceId = Number(url.searchParams.get("raceId"));
  let leagueId = Number(url.searchParams.get("leagueId"));
  const code = url.searchParams.get("league")?.trim();
  if (!Number.isSafeInteger(raceId) || raceId <= 0) return Response.json({ message: "Ungültiges Rennen." }, { status: 400 });
  if ((!Number.isSafeInteger(leagueId) || leagueId <= 0) && code) {
    const league = await getPrismaClient().league.findFirst({ where: { code: { equals: code, mode: "insensitive" } }, select: { id: true } });
    leagueId = league?.id ?? 0;
  }
  if (!Number.isSafeInteger(leagueId) || leagueId <= 0) return Response.json({ message: "Ungültige Liga." }, { status: 400 });
  try {
    const graphic = await renderFrlRaceClassification({ raceId, leagueId, sprint: url.searchParams.get("sprint") === "1" });
    return new Response(new Uint8Array(graphic.png), { status: 200, headers: {
      "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff",
      "x-graphic-width": String(graphic.width), "x-graphic-height": String(graphic.height),
      "content-disposition": `inline; filename="frl-rlt-${raceId}-${leagueId}.png"`,
    } });
  } catch (error: unknown) {
    const code = error instanceof Error ? error.message : "UnknownError";
    console.error("[rlt-graphics] Render failed.", { raceId, leagueId, code });
    return Response.json({ message: MESSAGES[code] ?? "Die Grafik konnte nicht erzeugt werden." }, { status: 422 });
  }
}
