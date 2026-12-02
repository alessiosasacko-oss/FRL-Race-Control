"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cleanMaintenanceText, MAINTENANCE_LIMITS, safeBackgroundUrl } from "./content";
import { saveMaintenanceContent, setMaintenanceEnabled } from "./maintenance";

export type MaintenanceActionState = { status: "idle" | "success" | "error"; message: string };

/** Inhaber, Co-Inhaber and Race-Control Staff: switch the maintenance page on or off for everyone else. */
export async function toggleMaintenanceAction(_previous: MaintenanceActionState, formData: FormData): Promise<MaintenanceActionState> {
  const actor = await requirePermission(Permission.ManageMaintenance);
  const enabled = formData.get("enabled") === "true";
  try {
    await setMaintenanceEnabled(enabled, actor.id);
    revalidatePath("/", "layout");
    return { status: "success", message: enabled ? "Wartungsmodus ist an – alle anderen sehen jetzt die Update-Seite." : "Wartungsmodus ist aus – alle sehen die App wieder." };
  } catch {
    return { status: "error", message: "Wartungsmodus konnte nicht geändert werden." };
  }
}

/** Inhaber, Co-Inhaber and Race-Control Staff: title, text and background of the update page. */
export async function saveMaintenanceContentAction(_previous: MaintenanceActionState, formData: FormData): Promise<MaintenanceActionState> {
  const actor = await requirePermission(Permission.ManageMaintenance);
  const rawBackground = formData.get("backgroundUrl");
  const backgroundUrl = safeBackgroundUrl(rawBackground);
  if (typeof rawBackground === "string" && rawBackground.trim() !== "" && !backgroundUrl) {
    return { status: "error", message: "Das Hintergrundbild braucht eine https-Adresse – oder lade ein Bild hoch." };
  }
  try {
    await saveMaintenanceContent({
      title: cleanMaintenanceText(formData.get("title"), MAINTENANCE_LIMITS.title),
      message: cleanMaintenanceText(formData.get("message"), MAINTENANCE_LIMITS.message),
      backgroundUrl,
      actorUserId: actor.id,
    });
    revalidatePath("/", "layout");
    return { status: "success", message: "Update-Seite gespeichert." };
  } catch {
    return { status: "error", message: "Die Update-Seite konnte nicht gespeichert werden." };
  }
}
