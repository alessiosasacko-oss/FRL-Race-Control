import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { writeSystemAudit } from "@/lib/audit/system";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { uploadSourceId } from "@/lib/discord/car-images-parse";
import { TeamLogoImageError } from "@/lib/storage/team-logo-image";
import { ownedTeamLogoPaths, removeTeamLogoFiles, TeamLogoStorageError, uploadTeamCarImage } from "@/lib/storage/team-logo-storage";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";

/** Car pictures are bigger than logos: up to 10 MB, PNG with transparency recommended. */
const TEAM_CAR_MAX_BYTES = 10 * 1024 * 1024;
const TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);

const safeMessages: Record<string, string> = {
  TEAM_LOGO_STORAGE_NOT_CONFIGURED: "Der Bildspeicher ist noch nicht konfiguriert.",
  INVALID_TEAM_CAR_DIMENSIONS: "Die Bildabmessungen sind ungültig.",
  TEAM_CAR_PROCESSING_FAILED: "Die Bilddatei konnte nicht gelesen werden.",
  TEAM_CAR_UPLOAD_FAILED: "Das Autobild konnte nicht gespeichert werden.",
};

type RouteParams = { params: Promise<{ id: string }> };

async function guard(request: Request, context: RouteParams) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return { response: Response.json({ message: "Ungültige Anfrage." }, { status: 403 }) } as const;
  const user = await getCurrentUser();
  if (!user) return { response: Response.json({ message: "Anmeldung erforderlich." }, { status: 401 }) } as const;
  if (!hasPermission(user.roles, Permission.ManageMasterData)) return { response: Response.json({ message: "Du hast keine Berechtigung, Teams zu ändern." }, { status: 403 }) } as const;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return { response: Response.json({ message: "Ungültiges Team." }, { status: 400 }) } as const;
  const organization = await getPrismaClient().teamOrganization.findUnique({ where: { id }, select: { id: true, name: true, carImageUrl: true, archivedAt: true } });
  if (!organization) return { response: Response.json({ message: "Team wurde nicht gefunden." }, { status: 404 }) } as const;
  if (organization.archivedAt) return { response: Response.json({ message: "Archivierte Teams können nicht verändert werden." }, { status: 409 }) } as const;
  return { user, organization } as const;
}

async function refresh() {
  for (const path of ["/admin/teams", "/teams", "/championship", "/dashboard"]) revalidatePath(path);
  revalidatePath("/teams/[id]", "page");
  await touchAppDataRevisionSafely(getPrismaClient(), ["teams", "championship"]);
}

export async function POST(request: Request, context: RouteParams) {
  const auth = await guard(request, context);
  if ("response" in auth) return auth.response;
  const { user, organization } = auth;
  const file = (await request.formData()).get("car");
  if (!(file instanceof File)) return Response.json({ message: "Keine Bilddatei ausgewählt." }, { status: 400 });
  if (!TYPES.has(file.type.toLowerCase())) return Response.json({ message: "Nur PNG, WebP und JPEG sind erlaubt." }, { status: 400 });
  if (file.size <= 0 || file.size > TEAM_CAR_MAX_BYTES) return Response.json({ message: "Diese Datei ist zu groß. Maximal 10 MB." }, { status: 400 });

  const prisma = getPrismaClient();
  let carImageUrl: string;
  try {
    carImageUrl = await uploadTeamCarImage(new Uint8Array(await file.arrayBuffer()), organization.id);
    await prisma.teamOrganization.update({ where: { id: organization.id }, data: { carImageUrl, carImageSourceId: uploadSourceId(new Date()) } });
    await writeSystemAudit(prisma, { actorId: user.id, action: organization.carImageUrl ? "TEAM_CAR_REPLACED" : "TEAM_CAR_UPLOADED", entityType: "TeamOrganization", entityId: organization.id, metadata: { organizationName: organization.name } });
  } catch (error: unknown) {
    const code = error instanceof TeamLogoImageError || error instanceof TeamLogoStorageError ? error.code : "UNKNOWN";
    console.error("[team-car] Upload failed.", { actorId: user.id, organizationId: organization.id, code });
    return Response.json({ message: safeMessages[code] ?? "Das Autobild konnte nicht gespeichert werden." }, { status: code === "UNKNOWN" ? 500 : 400 });
  }
  try { await removeTeamLogoFiles(ownedTeamLogoPaths(organization.carImageUrl, organization.id)); } catch { /* old file stays; harmless */ }
  await refresh();
  return Response.json({ message: "Autobild wurde gespeichert.", carImageUrl }, { status: 201 });
}

export async function DELETE(request: Request, context: RouteParams) {
  const auth = await guard(request, context);
  if ("response" in auth) return auth.response;
  const { user, organization } = auth;
  const prisma = getPrismaClient();
  // Keep "upload:<now>" so older Discord posts do not bring the picture straight back.
  await prisma.teamOrganization.update({ where: { id: organization.id }, data: { carImageUrl: null, carImageSourceId: uploadSourceId(new Date()) } });
  await writeSystemAudit(prisma, { actorId: user.id, action: "TEAM_CAR_REMOVED", entityType: "TeamOrganization", entityId: organization.id, metadata: { organizationName: organization.name } });
  try { await removeTeamLogoFiles(ownedTeamLogoPaths(organization.carImageUrl, organization.id)); } catch { /* ignore */ }
  await refresh();
  return Response.json({ message: "Autobild wurde entfernt.", carImageUrl: null });
}
