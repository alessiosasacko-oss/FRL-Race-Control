import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getGlobalTeamGraphicData } from "@/lib/graphics/global-team-graphic";
import { renderResultGraphicPng, resultGraphicDimensions } from "@/lib/graphics/result-graphic-renderer";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Preview / download of the Gesamt-TCWM. Marked "ENTWURF" until every league is done. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const body = await request.json().catch(() => null) as { raceId?: unknown } | null;
  const raceId = Number(body?.raceId);
  if (!Number.isSafeInteger(raceId) || raceId <= 0) return Response.json({ message: "Ungültiges Rennen." }, { status: 400 });
  try {
    const { data, state } = await getGlobalTeamGraphicData(raceId);
    const png = await renderResultGraphicPng(data);
    const dimensions = resultGraphicDimensions(data);
    return new Response(new Uint8Array(png), { status: 200, headers: {
      "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff",
      "x-graphic-width": String(dimensions.width), "x-graphic-height": String(dimensions.height),
      "x-weekend-complete": state.complete ? "1" : "0",
    } });
  } catch (error: unknown) {
    console.error("[result-graphics] Global preview failed.", { raceId, errorName: error instanceof Error ? error.message : "UnknownError" });
    const message = error instanceof Error && error.message === "RESULT_GRAPHIC_NO_RESULTS"
      ? "Die Gesamt-TCWM hat noch keine Punkte."
      : "Die Gesamt-TCWM konnte nicht erzeugt werden.";
    return Response.json({ message }, { status: 422 });
  }
}
