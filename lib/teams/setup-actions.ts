"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";
import { parseTeamSetupForm } from "./setup-input";
import { hasTeamAccess } from "./setup-queries";
import { removeSetupImages } from "./setup-storage";
import { isDiscordSnowflake } from "./team-access";

export type TeamSetupActionState = {
  status: "idle" | "success" | "error";
  message: string;
  fieldErrors?: Record<string, string[]>;
};

function positiveId(value: FormDataEntryValue | null): number | null {
  const id = Number(typeof value === "string" ? value : "");
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function saveTeamSetupAction(
  _previous: TeamSetupActionState,
  formData: FormData,
): Promise<TeamSetupActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Bitte melde dich erneut an." };
  const organizationId = positiveId(formData.get("organizationId"));
  const setupId = positiveId(formData.get("setupId"));
  if (!organizationId || !(await hasTeamAccess(user, organizationId))) {
    return { status: "error", message: "Kein Zugriff auf diesen Team-Bereich." };
  }

  const parsed = parseTeamSetupForm(formData, organizationId);
  if (!parsed.ok) {
    return {
      status: "error",
      message: "Bitte prüfe die markierten Angaben.",
      fieldErrors: parsed.errors,
    };
  }

  const prisma = getPrismaClient();
  const track = await prisma.track.findUnique({
    where: { id: parsed.data.trackId },
    select: { id: true },
  });
  if (!track) {
    return { status: "error", message: "Die Strecke existiert nicht mehr.", fieldErrors: { trackId: ["Bitte eine Strecke wählen."] } };
  }

  const data = {
    trackId: parsed.data.trackId,
    title: parsed.data.title,
    sessionType: parsed.data.sessionType,
    conditions: parsed.data.conditions,
    values: parsed.data.values,
    notes: parsed.data.notes,
    imagePaths: parsed.data.imagePaths,
    videoLinks: parsed.data.videoLinks,
    updatedById: user.id,
  };

  let savedId: number;
  try {
    if (setupId) {
      const existing = await prisma.teamSetup.findFirst({
        where: { id: setupId, organizationId },
        select: { imagePaths: true },
      });
      if (!existing) return { status: "error", message: "Das Setup wurde nicht gefunden." };
      await prisma.teamSetup.update({ where: { id: setupId }, data });
      await removeSetupImages(
        existing.imagePaths.filter((path) => !parsed.data.imagePaths.includes(path)),
      );
      savedId = setupId;
    } else {
      const created = await prisma.teamSetup.create({
        data: { ...data, organizationId, createdById: user.id },
        select: { id: true },
      });
      savedId = created.id;
    }
  } catch (error: unknown) {
    logger.error("Team setup could not be saved", error, { organizationId, setupId });
    return { status: "error", message: "Das Setup konnte nicht gespeichert werden." };
  }

  revalidatePath(`/team/${organizationId}`);
  redirect(`/team/${organizationId}/setups/${savedId}`);
}

export async function deleteTeamSetupAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const organizationId = positiveId(formData.get("organizationId"));
  const setupId = positiveId(formData.get("setupId"));
  if (!organizationId || !setupId || !(await hasTeamAccess(user, organizationId))) {
    redirect("/team");
  }
  const prisma = getPrismaClient();
  const existing = await prisma.teamSetup.findFirst({
    where: { id: setupId, organizationId },
    select: { imagePaths: true },
  });
  if (existing) {
    await prisma.teamSetup.delete({ where: { id: setupId } });
    await removeSetupImages(existing.imagePaths);
  }
  revalidatePath(`/team/${organizationId}`);
  redirect(`/team/${organizationId}`);
}

/** Admins link a Discord role to a team: holders of that role may open the area. */
export async function saveTeamDiscordRoleAction(
  _previous: TeamSetupActionState,
  formData: FormData,
): Promise<TeamSetupActionState> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.roles, Permission.ManageAdministration)) {
    return { status: "error", message: "Nur Admins können die Discord-Rolle festlegen." };
  }
  const organizationId = positiveId(formData.get("organizationId"));
  const rawRoleId = String(formData.get("discordRoleId") ?? "").trim();
  if (!organizationId) return { status: "error", message: "Team nicht gefunden." };
  if (rawRoleId && !isDiscordSnowflake(rawRoleId)) {
    return { status: "error", message: "Bitte eine gültige Discord-Rollen-ID angeben." };
  }
  await getPrismaClient().teamOrganization.update({
    where: { id: organizationId },
    data: { discordRoleId: rawRoleId || null },
  });
  revalidatePath(`/team/${organizationId}`);
  revalidatePath("/team");
  return {
    status: "success",
    message: rawRoleId
      ? "Discord-Rolle gespeichert. Mitglieder mit dieser Rolle haben jetzt Zugriff."
      : "Discord-Rolle entfernt. Zugriff nur noch über die Team-Zuordnung in der App.",
  };
}
