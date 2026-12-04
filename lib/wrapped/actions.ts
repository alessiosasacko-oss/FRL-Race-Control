"use server";

import { revalidatePath } from "next/cache";
import { NotificationPriority, NotificationType } from "@/domain";
import { writeSystemAudit } from "@/lib/audit/system";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { createNotifications } from "@/lib/notifications/service";
import { WRAPPED_MANAGE_PERMISSION } from "./access";
import { getWrappedSeason, listSeasonWrappedDrivers } from "./queries";

export type WrappedActionState = { status: "idle" | "success" | "error"; message: string };

function seasonIdFrom(formData: FormData): number | null {
  const value = Number(formData.get("seasonId"));
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** Makes the season's Wrapped visible to every driver and notifies them. */
export async function publishWrappedAction(_previous: WrappedActionState, formData: FormData): Promise<WrappedActionState> {
  const actor = await requirePermission(WRAPPED_MANAGE_PERMISSION);
  const seasonId = seasonIdFrom(formData);
  if (!seasonId) return { status: "error", message: "Saison nicht gefunden." };
  if (formData.get("confirm") !== "on") {
    return { status: "error", message: "Bitte bestätige, dass die Saison abgeschlossen ist." };
  }

  const season = await getWrappedSeason(seasonId);
  if (!season) return { status: "error", message: "Für diese Saison gibt es noch keine veröffentlichten Rennen." };
  if (season.publishedAt) return { status: "success", message: "FRL Wrapped ist für diese Saison schon veröffentlicht." };

  try {
    const drivers = await listSeasonWrappedDrivers(seasonId);
    const prisma = getPrismaClient();
    await prisma.season.update({ where: { id: seasonId }, data: { wrappedPublishedAt: new Date() } });
    await writeSystemAudit(prisma, {
      actorId: actor.id,
      action: "WRAPPED_PUBLISHED",
      entityType: "Season",
      entityId: seasonId,
      metadata: { drivers: drivers.length },
    });
    const recipients = drivers.map((driver) => driver.userId).filter((id): id is number => id !== null);
    await createNotifications(prisma, recipients, {
      type: NotificationType.System,
      priority: NotificationPriority.High,
      title: `Dein FRL Wrapped ${season.name} ist da`,
      message: "Deine Saison in Zahlen: bestes Rennen, Teamduell, Rivale und dein Fahrertyp.",
      href: `/wrapped/${seasonId}`,
      relatedEntity: { type: "Season", id: seasonId },
      dedupeKey: `wrapped:${seasonId}`,
    });
    revalidatePath("/", "layout");
    return {
      status: "success",
      message: `Veröffentlicht – ${recipients.length} ${recipients.length === 1 ? "Fahrer wurde" : "Fahrer wurden"} benachrichtigt.`,
    };
  } catch {
    return { status: "error", message: "FRL Wrapped konnte nicht veröffentlicht werden." };
  }
}

/** Hides the season's Wrapped again (e.g. after a correction). */
export async function unpublishWrappedAction(_previous: WrappedActionState, formData: FormData): Promise<WrappedActionState> {
  const actor = await requirePermission(WRAPPED_MANAGE_PERMISSION);
  const seasonId = seasonIdFrom(formData);
  if (!seasonId) return { status: "error", message: "Saison nicht gefunden." };
  try {
    const prisma = getPrismaClient();
    await prisma.season.update({ where: { id: seasonId }, data: { wrappedPublishedAt: null } });
    await writeSystemAudit(prisma, { actorId: actor.id, action: "WRAPPED_UNPUBLISHED", entityType: "Season", entityId: seasonId });
    revalidatePath("/", "layout");
    return { status: "success", message: "FRL Wrapped ist wieder nur für das Team sichtbar." };
  } catch {
    return { status: "error", message: "Konnte nicht zurückgezogen werden." };
  }
}
