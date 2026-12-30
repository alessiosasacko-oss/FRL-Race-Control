import { requestVisionJson, VisionError } from "@/lib/archive/vision";
import { VISION_MAX_BASE64_LENGTH, VISION_MEDIA_TYPES, type VisionMediaType } from "@/lib/archive/vision-format";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { getResultAdminData } from "@/lib/championship/queries";
import { parseScreenshotReading, screenshotGeminiSchema, screenshotPrompt, screenshotToolSchema } from "@/lib/championship/screenshot-format";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Ergebnis-Center: reads one game result screenshot of a league (nothing is saved here). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { image?: unknown; mediaType?: unknown; raceId?: unknown; leagueId?: unknown } | null;
  const image = typeof body?.image === "string" ? body.image.replace(/^data:[^,]+,/, "") : "";
  const mediaType = VISION_MEDIA_TYPES.find((type) => type === body?.mediaType) as VisionMediaType | undefined;
  const raceId = Number(body?.raceId);
  const leagueId = Number(body?.leagueId);
  if (!image || !mediaType) return Response.json({ message: "Bitte ein JPG-, PNG- oder WebP-Bild hochladen." }, { status: 400 });
  if (image.length > VISION_MAX_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(image)) return Response.json({ message: "Das Bild ist zu groß oder beschädigt." }, { status: 400 });
  if (!Number.isInteger(raceId) || !Number.isInteger(leagueId)) return Response.json({ message: "Rennen oder Liga fehlt." }, { status: 400 });

  const data = await getResultAdminData(raceId, leagueId);
  const selected = data.selected;
  if (!selected || selected.race.id !== raceId) return Response.json({ message: "Rennwochenende nicht gefunden." }, { status: 404 });

  try {
    const answer = await requestVisionJson({
      mediaType,
      base64: image,
      prompt: screenshotPrompt({
        league: leagueShortLabel(selected.race.season.league.code),
        race: selected.race.name,
        // EA names first: that is exactly what the game shows on the screenshot.
        knownDrivers: data.drivers
          .flatMap((driver) => [driver.eaName ?? "", driver.name, ...(driver.discordName && driver.discordName !== driver.name ? [driver.discordName] : [])])
          .filter(Boolean)
          .slice(0, 200),
      }),
      toolSchema: screenshotToolSchema,
      geminiSchema: screenshotGeminiSchema,
    });
    const reading = parseScreenshotReading(answer);
    if (!reading) return Response.json({ message: "Auf dem Bild wurden keine Ergebnisse erkannt." }, { status: 422 });
    return Response.json(reading);
  } catch (error: unknown) {
    if (error instanceof VisionError) {
      const status = error.code === "NOT_CONFIGURED" || error.code === "BUSY" ? 503 : error.code === "UNREADABLE" ? 422 : 502;
      return Response.json({ message: error.message, code: error.code }, { status });
    }
    console.error("[result-screenshot] Unexpected failure.", { actorId: user.id, error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: "Das Bild konnte nicht gelesen werden." }, { status: 500 });
  }
}
