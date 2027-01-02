import sharp from "sharp";
import { requestVisionJson, VisionError } from "@/lib/archive/vision";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { parseRltReading, rltGeminiSchema, rltPrompt, rltToolSchema } from "@/lib/season-import/rlt-reading";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";
export const maxDuration = 120;

const ALLOWED_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/** Season import: reads one RLT result graphic from Discord (nothing is saved here). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  if (!hasPermission(user.roles, Permission.ManageMasterData)) return Response.json({ message: "Keine Berechtigung." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { url?: unknown; kind?: unknown; leagueCode?: unknown } | null;
  const kind = body?.kind === "qualifying" ? "qualifying" : "race";
  let url: URL;
  try {
    url = new URL(typeof body?.url === "string" ? body.url : "");
  } catch {
    return Response.json({ message: "Bild-Adresse fehlt." }, { status: 400 });
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) return Response.json({ message: "Nur Discord-Bilder." }, { status: 400 });

  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!response?.ok) return Response.json({ message: `Bild nicht abrufbar (${response?.status ?? "Netz"}).` }, { status: 502 });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > 25_000_000) return Response.json({ message: "Bild zu groß." }, { status: 413 });
  const image = await sharp(bytes).resize({ width: 2400, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();

  const leagueCode = typeof body?.leagueCode === "string" ? body.leagueCode.slice(0, 4) : "";
  const drivers = leagueCode
    ? await getPrismaClient().driver.findMany({ where: { league: { code: leagueCode } }, select: { name: true }, take: 200 })
    : [];
  try {
    const answer = await requestVisionJson({
      mediaType: "image/jpeg",
      base64: image.toString("base64"),
      prompt: rltPrompt(kind, drivers.map((driver) => driver.name.replace(/\s+(F[1-9])(\s+\w+)?$/i, ""))),
      toolSchema: rltToolSchema,
      geminiSchema: rltGeminiSchema,
    });
    const reading = parseRltReading(answer, kind);
    if (!reading) return Response.json({ message: "Keine Tabelle erkannt." }, { status: 422 });
    return Response.json(reading);
  } catch (error: unknown) {
    if (error instanceof VisionError) {
      const status = error.code === "BUSY" ? 503 : error.code === "UNREADABLE" ? 422 : 502;
      return Response.json({ message: error.message, code: error.code }, { status });
    }
    return Response.json({ message: "Das Bild konnte nicht gelesen werden." }, { status: 500 });
  }
}
