"use server";

import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { lookupTwitchUser } from "./api";
import { normalizeTwitchLogin } from "./channel";

export type TwitchActionState = { status: "idle" | "success" | "error"; message: string; login?: string | null };

/** Own driver profile, or any driver for staff (master data). */
export async function saveDriverTwitchAction(driverId: number, _previous: TwitchActionState, formData: FormData): Promise<TwitchActionState> {
  const actor = await requireAuthenticatedUser();
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({ where: { id: driverId }, select: { id: true, userId: true, twitchLogin: true } });
  const admin = hasPermission(actor.roles, Permission.ManageMasterData);
  if (!driver || (driver.userId !== actor.id && !admin)) return { status: "error", message: "Keine Berechtigung für dieses Fahrerprofil." };

  const login = normalizeTwitchLogin(String(formData.get("twitch") ?? ""));
  if (login === "invalid") {
    return { status: "error", message: "Das ist kein gültiger Twitch-Name. Erlaubt: Buchstaben, Zahlen und _, z. B. twitch.tv/deinname." };
  }
  if (login) {
    const account = await lookupTwitchUser(login);
    if (account.status === "missing") {
      return { status: "error", message: `Einen Twitch-Account „${login}“ gibt es nicht. Vertippt? Schau in der Adresse deines Kanals nach (twitch.tv/…).` };
    }
    const taken = await prisma.driver.findFirst({ where: { twitchLogin: login, id: { not: driverId } }, select: { name: true } });
    if (taken) return { status: "error", message: `Der Kanal ${login} ist schon bei ${taken.name} eingetragen.` };
  }
  // A different channel typed in by hand is no longer the one proven by the Twitch sign-in.
  const changed = login !== driver.twitchLogin;
  await prisma.driver.update({ where: { id: driverId }, data: { twitchLogin: login, ...(changed ? { twitchVerifiedAt: null } : {}) } });
  revalidatePath("/live");
  revalidatePath("/profile");
  revalidatePath(`/admin/drivers/${driverId}`);
  return login
    ? { status: "success", message: `Gespeichert: twitch.tv/${login}. Sobald du live bist, erscheinst du auf der Live-Seite.`, login }
    : { status: "success", message: "Twitch-Kanal entfernt.", login: null };
}

export type TwitchCheckResult =
  | { state: "empty" | "invalid" | "missing" | "unavailable"; login?: string }
  | { state: "found"; login: string; displayName: string; imageUrl: string };

/** Live check while typing: does the account exist, and what does it look like? */
export async function checkTwitchChannelAction(input: string): Promise<TwitchCheckResult> {
  await requireAuthenticatedUser();
  const login = normalizeTwitchLogin(input.slice(0, 120));
  if (login === null) return { state: "empty" };
  if (login === "invalid") return { state: "invalid" };
  const account = await lookupTwitchUser(login);
  if (account.status === "found") return { state: "found", login: account.user.login, displayName: account.user.displayName, imageUrl: account.user.imageUrl };
  return { state: account.status, login };
}
