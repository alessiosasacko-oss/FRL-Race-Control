import { knownDriverNames } from "@/lib/archive/archive";
import { readResultImage, VisionError } from "@/lib/archive/vision";
import { VISION_MAX_BASE64_LENGTH, VISION_MEDIA_TYPES, type VisionMediaType } from "@/lib/archive/vision-format";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Reads one result screenshot for the archive import (same people who enter results). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageResults)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { image?: unknown; mediaType?: unknown; season?: unknown; league?: unknown; round?: unknown } | null;
  const image = typeof body?.image === "string" ? body.image.replace(/^data:[^,]+,/, "") : "";
  const mediaType = VISION_MEDIA_TYPES.find((type) => type === body?.mediaType) as VisionMediaType | undefined;
  if (!image || !mediaType) return Response.json({ message: "Bitte ein JPG-, PNG- oder WebP-Bild hochladen." }, { status: 400 });
  if (image.length > VISION_MAX_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(image)) return Response.json({ message: "Das Bild ist zu groß oder beschädigt." }, { status: 400 });

  const context = [body?.season, body?.league, body?.round ? `Runde ${body.round}` : null]
    .filter((part): part is string => typeof part === "string" && part.trim() !== "")
    .map((part) => part.slice(0, 60))
    .join(" · ") || "unbekannt";

  try {
    const reading = await readResultImage({ mediaType, base64: image, knownDrivers: await knownDriverNames(), context });
    return Response.json(reading);
  } catch (error: unknown) {
    if (error instanceof VisionError) {
      const status = error.code === "NOT_CONFIGURED" ? 503 : error.code === "BUSY" ? 503 : error.code === "UNREADABLE" ? 422 : 502;
      return Response.json({ message: error.message, code: error.code }, { status });
    }
    console.error("[archive-vision] Unexpected failure.", { actorId: user.id, error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ message: "Das Bild konnte nicht gelesen werden." }, { status: 500 });
  }
}
