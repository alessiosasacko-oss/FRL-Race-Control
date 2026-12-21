import { Prisma } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { recorderCaller } from "@/lib/recorder/keys";
import { buildRecordedSession, RecorderSessionError, type RecorderBundle } from "@/lib/recorder/session";

export const runtime = "nodejs";

const MAX_BYTES = 1_500_000;
const MAX_UPLOADS_PER_HOUR = 60;

const MESSAGES: Record<string, string> = {
  NO_PARTICIPANTS: "Keine Teilnehmerliste empfangen – war die Session schon zu Ende, als der Recorder gestartet wurde?",
  NO_RESULT: "Kein Ergebnis empfangen.",
  FORMAT_UNSUPPORTED: "Dieses UDP-Format wird nicht unterstützt. Im Spiel unter Telemetrie „UDP-Format 2026“ (oder 2025) einstellen.",
  PACKET_SIZE: "Die Daten passen nicht zum UDP-Format. Bitte Spiel und Recorder aktualisieren.",
  PACKET_TOO_SHORT: "Unvollständige Daten empfangen.",
  PACKET_ID: "Unerwartete Daten empfangen.",
  INVALID: "Die Aufnahme konnte nicht gelesen werden.",
};

function isBundle(value: unknown): value is RecorderBundle {
  if (typeof value !== "object" || value === null) return false;
  const bundle = value as Record<string, unknown>;
  if (typeof bundle.packets !== "object" || bundle.packets === null) return false;
  const packets = bundle.packets as Record<string, unknown>;
  const optionalText = (key: string) => packets[key] === undefined || (typeof packets[key] === "string" && (packets[key] as string).length < 8_000);
  return ["session", "participants", "lapData", "finalClassification"].every(optionalText)
    && (packets.history === undefined || (Array.isArray(packets.history) && packets.history.length <= 30 && packets.history.every((item) => typeof item === "string" && item.length < 4_000)));
}

/**
 * The FRL Recorder sends one finished game session (the raw packets). It is read here and
 * kept; the Ergebnis-Center offers it for the matching race weekend.
 */
export async function POST(request: Request) {
  const caller = await recorderCaller(request);
  if (!caller) return Response.json({ message: "Schlüssel ungültig oder gesperrt." }, { status: 401 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return Response.json({ message: "Die Aufnahme ist zu groß." }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return Response.json({ message: "Die Aufnahme ist zu groß." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ message: "Ungültige Daten." }, { status: 400 });
  }
  if (!isBundle(body)) return Response.json({ message: "Ungültige Daten." }, { status: 400 });

  const prisma = getPrismaClient();
  const recent = await prisma.recorderUpload.count({ where: { keyId: caller.keyId, updatedAt: { gte: new Date(Date.now() - 3_600_000) } } });
  if (recent >= MAX_UPLOADS_PER_HOUR) return Response.json({ message: "Zu viele Aufnahmen in kurzer Zeit. Bitte später erneut senden." }, { status: 429 });

  let session;
  try {
    session = buildRecordedSession(body);
  } catch (error: unknown) {
    const code = error instanceof RecorderSessionError ? error.message : "INVALID";
    return Response.json({ message: MESSAGES[code] ?? MESSAGES.INVALID, code }, { status: 422 });
  }
  if (session.group === "practice" || session.group === "other") {
    return Response.json({ ok: true, stored: false, message: `${session.sessionLabel} wird nicht gespeichert – nur Qualifying und Rennen.` });
  }

  const recorderVersion = typeof body.recorder === "string" ? body.recorder.slice(0, 40) : "unbekannt";
  const bundle = { recorder: recorderVersion, capturedAt: typeof body.capturedAt === "string" ? body.capturedAt.slice(0, 40) : null, packets: body.packets } as unknown as Prisma.InputJsonValue;
  const data = {
    userId: caller.userId,
    trackId: session.trackId,
    packetFormat: session.packetFormat,
    carCount: session.cars.length,
    source: session.source,
    summary: session as unknown as Prisma.InputJsonValue,
    bundle,
    recorderVersion,
  };
  const stored = await prisma.recorderUpload.upsert({
    where: { keyId_sessionUid_sessionType: { keyId: caller.keyId, sessionUid: session.sessionUid, sessionType: session.sessionType } },
    update: data,
    create: { ...data, keyId: caller.keyId, sessionUid: session.sessionUid, sessionType: session.sessionType },
    select: { id: true },
  });
  return Response.json({
    ok: true,
    stored: true,
    id: stored.id,
    message: `${session.sessionLabel} ${session.trackName} gespeichert (${session.cars.length} Fahrer).`,
    warning: session.hiddenNames >= 2 ? "Mehrere Namen sind versteckt (z. B. „Player“). Im Spiel unter Einstellungen → Telemetrie „Online-Namen anzeigen“ einschalten." : null,
  });
}
