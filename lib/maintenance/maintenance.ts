import "server-only";

import { cache } from "react";
import { writeSystemAudit } from "@/lib/audit/system";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { Role } from "@/domain/enums";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";
import { MAINTENANCE_DEFAULTS, type MaintenanceSettings } from "./content";

/** Everything about the maintenance page. Fails open: if it cannot be read, the app stays reachable. */
export const getMaintenanceSettings = cache(async (): Promise<MaintenanceSettings> => {
  try {
    const row = await getPrismaClient().maintenanceMode.findUnique({
      where: { id: 1 },
      select: { enabled: true, title: true, message: true, backgroundUrl: true, startedAt: true },
    });
    return {
      enabled: Boolean(row?.enabled),
      title: row?.title || MAINTENANCE_DEFAULTS.title,
      message: row?.message || MAINTENANCE_DEFAULTS.message,
      backgroundUrl: row?.backgroundUrl || null,
      startedAt: row?.startedAt?.toISOString() ?? null,
      profilePreview: row ? await readProfilePreview() : false,
    };
  } catch (error: unknown) {
    logger.error("Maintenance state could not be read", error);
    return { enabled: false, ...MAINTENANCE_DEFAULTS, backgroundUrl: null, startedAt: null, profilePreview: false };
  }
});

/**
 * Read on its own: if the column is not in the database yet, maintenance itself keeps working
 * (only the preview stays off) instead of failing open for everyone.
 */
async function readProfilePreview(): Promise<boolean> {
  try {
    const row = await getPrismaClient().maintenanceMode.findUnique({ where: { id: 1 }, select: { profilePreview: true } });
    return Boolean(row?.profilePreview);
  } catch (error: unknown) {
    logger.error("Maintenance profile preview could not be read", error);
    return false;
  }
}

/** Everyone else may see their own profile and the settings during maintenance. */
export async function setProfilePreview(enabled: boolean, actorUserId: number): Promise<void> {
  const prisma = getPrismaClient();
  const data = { profilePreview: enabled, updatedByUserId: actorUserId };
  await prisma.maintenanceMode.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  await writeSystemAudit(prisma, { actorId: actorUserId, action: enabled ? "MAINTENANCE_PROFILE_PREVIEW_ENABLED" : "MAINTENANCE_PROFILE_PREVIEW_DISABLED", entityType: "MaintenanceMode", entityId: 1 });
}

/** Inhaber, Co-Inhaber and Race-Control Staff keep using the app during maintenance. */
export function bypassesMaintenance(roles: readonly Role[]): boolean {
  return hasPermission(roles, Permission.ManageAdministration);
}

export async function setMaintenanceEnabled(enabled: boolean, actorUserId: number): Promise<void> {
  const prisma = getPrismaClient();
  const data = { enabled, startedAt: enabled ? new Date() : null, updatedByUserId: actorUserId };
  await prisma.maintenanceMode.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  await writeSystemAudit(prisma, { actorId: actorUserId, action: enabled ? "MAINTENANCE_ENABLED" : "MAINTENANCE_DISABLED", entityType: "MaintenanceMode", entityId: 1 });
}

export async function saveMaintenanceContent(input: { title: string | null; message: string | null; backgroundUrl: string | null; actorUserId: number }): Promise<void> {
  const prisma = getPrismaClient();
  const data = { title: input.title, message: input.message, backgroundUrl: input.backgroundUrl, updatedByUserId: input.actorUserId };
  await prisma.maintenanceMode.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  await writeSystemAudit(prisma, { actorId: input.actorUserId, action: "MAINTENANCE_CONTENT_UPDATED", entityType: "MaintenanceMode", entityId: 1, metadata: { title: data.title, hasBackground: Boolean(data.backgroundUrl) } });
}
