"use server";

import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { normalizeTwitchLogin } from "./channel";

export type TwitchActionState = { status: "idle" | "success" | "error"; message: string; login?: string | null };

/** Own driver profile, or any driver for staff (master data). */
export async function saveDriverTwitchAction(driverId: number, _previous: TwitchActionState, formData: FormData): Promise<TwitchActionState> {
  const actor = await requireAuthenticatedUser();
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { id: driverId }, select: { id: true, userId: true } });
  const admin = hasPermission(actor.roles, Permission.ManageMasterData);
  if (!driver || (driver.userId !== actor.id && !admin)) return { status: "error", message: "Keine Berechtigung für dieses Fahrerprofil." };

  const login = normalizeTwitchLogin(String(formData.get("twitch") ?? ""));
  if (login === "invalid") {
    return { status: "error", message: "Das ist kein gültiger Twitch-Name. Erlaubt: Buchstaben, Zahlen und _, z. B. twitch.tv/deinname." };
  }
  if (login) {
    const taken = await prisma.driver.findFirst({ where: { twitchLogin: login, id: { not: driverId } }, select: { name: true } });
    if (taken) return { status: "error", message: `Der Kanal ${login} ist schon bei ${taken.name} eingetragen.` };
  }
  await prisma.driver.update({ where: { id: driverId }, data: { twitchLogin: login } });
  revalidatePath("/live");
  revalidatePath("/profile");
  revalidatePath(`/admin/drivers/${driverId}`);
  return login
    ? { status: "success", message: `Gespeichert: twitch.tv/${login}. Sobald du live bist, erscheinst du auf der Live-Seite.`, login }
    : { status: "success", message: "Twitch-Kanal entfernt.", login: null };
}
