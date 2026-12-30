import { getCurrentUser } from "@/lib/auth/session";
import { hasTeamAccess } from "@/lib/teams/setup-queries";
import {
  SETUP_IMAGE_MAX_BYTES,
  TeamSetupStorageError,
  uploadTeamSetupImage,
} from "@/lib/teams/setup-storage";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";

const safeMessages: Record<string, string> = {
  SETUP_STORAGE_NOT_CONFIGURED: "Der Bildspeicher ist noch nicht konfiguriert.",
  SETUP_BUCKET_UNAVAILABLE: "Der Bildspeicher ist gerade nicht erreichbar.",
  INVALID_SETUP_IMAGE_SIZE: "Das Bild muss kleiner als 4 MB sein.",
  INVALID_SETUP_IMAGE: "Erlaubt sind PNG, JPG und WebP.",
  SETUP_IMAGE_PROCESSING_FAILED: "Das Bild konnte nicht verarbeitet werden.",
  SETUP_IMAGE_UPLOAD_FAILED: "Das Bild konnte nicht gespeichert werden.",
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestOrigin = request.headers.get("origin");
  if (requestOrigin && requestOrigin !== selfOrigin(request)) {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ message: "Anmeldung erforderlich." }, { status: 401 });
  }
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0 || !(await hasTeamAccess(user, organizationId))) {
    return Response.json({ message: "Kein Zugriff." }, { status: 404 });
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > SETUP_IMAGE_MAX_BYTES + 64 * 1024) {
    return Response.json({ message: safeMessages.INVALID_SETUP_IMAGE_SIZE }, { status: 413 });
  }

  const formData = await request.formData();
  const image = formData.get("image");
  if (!(image instanceof File)) {
    return Response.json({ message: "Kein Bild ausgewählt." }, { status: 400 });
  }
  try {
    return Response.json(await uploadTeamSetupImage(organizationId, image));
  } catch (error: unknown) {
    const code = error instanceof TeamSetupStorageError ? error.code : "UNKNOWN";
    console.error("[team-setups] Screenshot upload failed.", { code, organizationId, actorId: user.id });
    return Response.json(
      { message: safeMessages[code] ?? "Das Bild konnte nicht hochgeladen werden." },
      { status: code === "UNKNOWN" ? 500 : 400 },
    );
  }
}
