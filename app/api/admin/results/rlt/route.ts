import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { latestSeasonWithResults, renderFrlDemoClassification, renderFrlQualifying, renderFrlRaceClassification, renderFrlStandings } from "@/lib/rlt/frl/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const MESSAGES: Record<string, string> = {
  RLT_RACE_NOT_FOUND: "Rennen nicht gefunden.",
  RLT_SESSION_NOT_PUBLISHED: "Für dieses Rennen ist noch kein veröffentlichtes Ergebnis vorhanden.",
  RLT_NO_RESULTS: "Die Session enthält noch keine Ergebnisse.",
  RLT_NO_SEASON: "Für diese Liga ist keine aktuelle Saison eingestellt.",
  RLT_NO_DRIVERS: "In dieser Liga sind noch keine Fahrer mit Team eingetragen.",
  RLT_NO_STANDINGS: "Für diese Liga gibt es noch keine Wertung.",
  RLT_LAYOUT_MISSING: "Das aktive Theme hat für diese Grafik kein Layout.",
};
const TYPES = ["race", "qualifying", "pole", "frontrow", "top3", "drivers", "teams"] as const;

/**
 * Test view of the RLT-theme graphics: /api/admin/results/rlt?raceId=56&league=F2
 * (optionally &sprint=1), &type=qualifying|pole|frontrow|top3 for qualifying graphics,
 * ?type=drivers|teams&league=F2 for the championship, or an invented race with the league's drivers:
 * /api/admin/results/rlt?demo=1&league=F2 (with &type=qualifying|pole|frontrow|top3 for qualifying tests). Returns the PNG inline; nothing is stored or posted.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const url = new URL(request.url);
  const demo = url.searchParams.get("demo") === "1";
  const typeParam = url.searchParams.get("type") ?? "race";
  const type = (TYPES as readonly string[]).includes(typeParam) ? typeParam as (typeof TYPES)[number] : "race";
  const standings = type === "drivers" || type === "teams";
  const raceId = demo || standings ? 0 : Number(url.searchParams.get("raceId"));
  let leagueId = Number(url.searchParams.get("leagueId"));
  const code = url.searchParams.get("league")?.trim();
  if (!demo && !standings && (!Number.isSafeInteger(raceId) || raceId <= 0)) return Response.json({ message: "Ungültiges Rennen." }, { status: 400 });
  if ((!Number.isSafeInteger(leagueId) || leagueId <= 0) && code) {
    const league = await getPrismaClient().league.findFirst({ where: { code: { equals: code, mode: "insensitive" } }, select: { id: true } });
    leagueId = league?.id ?? 0;
  }
  if (!Number.isSafeInteger(leagueId) || leagueId <= 0) return Response.json({ message: "Ungültige Liga." }, { status: 400 });
  try {
    const graphic = demo
      ? standings
        ? await renderFrlStandings({ leagueId, kind: type, seasonId: await latestSeasonWithResults(leagueId) })
        : await renderFrlDemoClassification({ leagueId, kind: type })
      : type === "drivers" || type === "teams"
        ? await renderFrlStandings({ leagueId, kind: type })
        : type === "race"
          ? await renderFrlRaceClassification({ raceId, leagueId, sprint: url.searchParams.get("sprint") === "1" })
          : await renderFrlQualifying({ raceId, leagueId, kind: type });
    return new Response(new Uint8Array(graphic.png), { status: 200, headers: {
      "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff",
      "x-graphic-width": String(graphic.width), "x-graphic-height": String(graphic.height),
      "content-disposition": `inline; filename="frl-rlt-${demo ? "test" : type}-${raceId || "season"}-${leagueId}.png"`,
    } });
  } catch (error: unknown) {
    const code = error instanceof Error ? error.message : "UnknownError";
    console.error("[rlt-graphics] Render failed.", { raceId, leagueId, code });
    return Response.json({ message: MESSAGES[code] ?? "Die Grafik konnte nicht erzeugt werden." }, { status: 422 });
  }
}
