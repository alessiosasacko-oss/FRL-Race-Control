import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { setSponsorLogo } from "@/lib/finance/sponsor-server";
import { hasSponsorLogo, removeSponsorLogo, SponsorLogoError, uploadSponsorLogo } from "@/lib/storage/sponsor-logo-storage";
import { selfOrigin } from "@/lib/http/self-origin";

export const runtime = "nodejs";

const messages: Record<SponsorLogoError["code"], string> = {
  SPONSOR_LOGO_INVALID: "Das Bild konnte nicht gelesen werden. Erlaubt sind PNG, JPEG, WebP, GIF und AVIF.",
  SPONSOR_LOGO_TOO_LARGE: "Das Bild ist zu groß (maximal 8 MB).",
  SPONSOR_LOGO_STORAGE: "Der Bildspeicher ist nicht eingerichtet.",
  SPONSOR_LOGO_UPLOAD_FAILED: "Das Bild konnte nicht gespeichert werden.",
};

type RouteParams = { params: Promise<{ id: string }> };

async function context(request: Request, params: RouteParams) {
  const origin = request.headers.get("origin");
  if (origin && origin !== selfOrigin(request)) return { response: Response.json({ message: "Ungültige Anfrage." }, { status: 403 }) } as const;
  const user = await getCurrentUser();
  if (!user) return { response: Response.json({ message: "Anmeldung erforderlich." }, { status: 401 }) } as const;
  if (!hasPermission(user.roles, Permission.ManageSponsors)) return { response: Response.json({ message: "Du darfst Sponsoren nicht ändern." }, { status: 403 }) } as const;
  const id = Number((await params.params).id);
  if (!Number.isInteger(id) || id <= 0) return { response: Response.json({ message: "Sponsor nicht gefunden." }, { status: 404 }) } as const;
  const sponsor = await getPrismaClient().sponsor.findUnique({ where: { id }, select: { id: true } });
  if (!sponsor) return { response: Response.json({ message: "Sponsor nicht gefunden." }, { status: 404 }) } as const;
  return { user, sponsorId: id } as const;
}

function refresh(): void {
  for (const path of ["/admin/sponsoren", "/admin/finance", "/finance", "/dashboard"]) revalidatePath(path);
  revalidatePath("/finance/[organizationId]", "page");
  revalidatePath("/teams/[id]", "page");
  revalidatePath("/teamchef/[id]", "page");
}

/** Upload or replace a sponsor picture (multipart field "logo"). */
export async function POST(request: Request, params: RouteParams) {
  const auth = await context(request, params);
  if ("response" in auth) return auth.response;
  const form = await request.formData().catch(() => null);
  const file = form?.get("logo") ?? null;
  if (!hasSponsorLogo(file)) return Response.json({ message: "Bitte ein Bild wählen." }, { status: 400 });
  try {
    const logoUrl = await uploadSponsorLogo(file, auth.sponsorId);
    const previous = await setSponsorLogo(auth.sponsorId, logoUrl, auth.user.id);
    if (previous && previous !== logoUrl) await removeSponsorLogo(previous, auth.sponsorId);
    refresh();
    return Response.json({ logoUrl });
  } catch (error: unknown) {
    if (error instanceof SponsorLogoError) return Response.json({ message: messages[error.code] }, { status: error.code === "SPONSOR_LOGO_STORAGE" || error.code === "SPONSOR_LOGO_UPLOAD_FAILED" ? 500 : 400 });
    return Response.json({ message: "Das Bild konnte nicht gespeichert werden." }, { status: 500 });
  }
}

/** Remove the sponsor picture. */
export async function DELETE(request: Request, params: RouteParams) {
  const auth = await context(request, params);
  if ("response" in auth) return auth.response;
  const previous = await setSponsorLogo(auth.sponsorId, null, auth.user.id);
  await removeSponsorLogo(previous, auth.sponsorId);
  refresh();
  return Response.json({ logoUrl: null });
}
