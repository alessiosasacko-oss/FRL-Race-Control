"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cleanMaintenanceText, MAINTENANCE_LIMITS, PREVIEW_TEST_COOKIE, safeBackgroundUrl } from "./content";
import { saveMaintenanceContent, setMaintenanceEnabled, setProfilePreview } from "./maintenance";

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

/** Inhaber, Co-Inhaber and Race-Control Staff: let everyone else check their own profile during maintenance. */
export async function toggleProfilePreviewAction(_previous: MaintenanceActionState, formData: FormData): Promise<MaintenanceActionState> {
  const actor = await requirePermission(Permission.ManageMaintenance);
  const enabled = formData.get("profilePreview") === "true";
  try {
    await setProfilePreview(enabled, actor.id);
    revalidatePath("/", "layout");
    return { status: "success", message: enabled ? "Profil-Vorschau ist an – alle anderen sehen nur noch ihr eigenes Profil und die Einstellungen." : "Profil-Vorschau ist aus – es gilt wieder der Wartungsmodus (an: Update-Seite, aus: ganze App)." };
  } catch {
    return { status: "error", message: "Profil-Vorschau konnte nicht geändert werden. Ist das Datenbank-Update (Spalte profilePreview) schon eingespielt?" };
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

/** Staff: see the profile preview exactly as a driver sees it (only for this browser, until ended). */
export async function startPreviewTestAction(): Promise<void> {
  await requirePermission(Permission.ManageMaintenance);
  (await cookies()).set(PREVIEW_TEST_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 });
  redirect("/profile");
}

export async function endPreviewTestAction(): Promise<void> {
  (await cookies()).delete(PREVIEW_TEST_COOKIE);
  redirect("/admin/wartung");
}
