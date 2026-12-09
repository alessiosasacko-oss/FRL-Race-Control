"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser, requireAuthenticatedUser } from "@/lib/auth/session";
import { writeSystemAudit } from "@/lib/audit/system";
import { getPrismaClient } from "@/lib/db/prisma";
import { APP_DESIGN_COOKIE, COLOR_MODE_COOKIE, parseAppDesign, parseColorMode } from "./app-design";
import { appSpecialInfo, berlinLocalToDate, parseAppSpecial } from "./app-look";
import { forgetAppLook, getAppLook } from "./app-look-server";

/** Switches the look for this browser. Nothing else changes; switching back restores the old design. */
export async function setAppDesignAction(formData: FormData): Promise<void> {
  await requireAuthenticatedUser();
  const back = String(formData.get("back") ?? "/settings");
  const target = back.startsWith("/") && !back.startsWith("//") ? back : "/settings";
  // Fixed by the league for everyone: nothing to switch.
  if ((await getAppLook()).lockDesign) redirect(target);
  const design = parseAppDesign(String(formData.get("design") ?? ""));
  (await cookies()).set(APP_DESIGN_COOKIE, design, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, httpOnly: false });
  revalidatePath("/", "layout");
  redirect(target);
}

/** Remake brightness for this device: Hell, Dunkel or wie das Gerät. */
export async function setColorModeAction(formData: FormData): Promise<void> {
  await requireAuthenticatedUser();
  const mode = parseColorMode(String(formData.get("mode") ?? ""));
  (await cookies()).set(COLOR_MODE_COOKIE, mode, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, httpOnly: false });
  revalidatePath("/", "layout");
  const back = String(formData.get("back") ?? "/settings");
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/settings");
}

export type PublishLookState = { status: "idle" | "success" | "error"; message: string };

/** Admin → Design: publishes the standard design, the lock and a special design for everyone. */
export async function publishAppLookAction(_previous: PublishLookState, formData: FormData): Promise<PublishLookState> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.roles, Permission.ManageBranding)) return { status: "error", message: "Keine Berechtigung für das App-Design." };
  const defaultDesign = parseAppDesign(String(formData.get("defaultDesign") ?? ""));
  const lockDesign = formData.get("lockDesign") === "on";
  const special = parseAppSpecial(String(formData.get("special") ?? "NONE"));
  const specialFrom = special === "NONE" ? null : berlinLocalToDate(String(formData.get("specialFrom") ?? ""));
  const specialUntil = special === "NONE" ? null : berlinLocalToDate(String(formData.get("specialUntil") ?? ""));
  if (specialFrom && specialUntil && specialUntil <= specialFrom) return { status: "error", message: "„Bis“ muss nach „Ab“ liegen." };

  const prisma = getPrismaClient();
  try {
    const data = { defaultDesign, lockDesign, special, specialFrom, specialUntil, updatedByUserId: user.id };
    await prisma.appLook.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await writeSystemAudit(prisma, { actorId: user.id, action: "APP_LOOK_PUBLISHED", entityType: "AppLook", entityId: 1, metadata: { defaultDesign, lockDesign, special, specialFrom: specialFrom?.toISOString() ?? null, specialUntil: specialUntil?.toISOString() ?? null } });
  } catch {
    return { status: "error", message: "Speichern fehlgeschlagen. Wurde das SQL für „App-Design für alle“ schon in Supabase ausgeführt?" };
  }
  forgetAppLook();
  revalidatePath("/", "layout");
  const designText = defaultDesign === "remake" ? "Remake" : "Klassisch";
  const specialText = special === "NONE" ? "" : ` · Spezial: ${appSpecialInfo[special].label}`;
  return { status: "success", message: `Veröffentlicht: ${designText}${lockDesign ? " für alle festgelegt" : " als Standard"}${specialText}.` };
}
