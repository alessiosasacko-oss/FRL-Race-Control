"use server";

import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { isDiscordSnowflake } from "@/lib/teams/team-access";
import { runMemberSync } from "./member-sync";

export type DiscordSyncActionState = { status: "idle" | "success" | "error"; message: string };

const errorMessages: Record<string, string> = {
  DISCORD_NOT_CONFIGURED: "Discord-Bot ist nicht eingerichtet (Bot-Token oder Server-ID fehlt).",
  DISCORD_MEMBERS_INTENT_MISSING: "Discord verweigert die Mitgliederliste. Im Discord Developer Portal beim Bot „Server Members Intent“ aktivieren.",
  DISCORD_NO_MEMBERS: "Discord hat keine Mitglieder geliefert.",
};

async function requireAdmin() {
  const user = await getCurrentUser();
  return user && hasPermission(user.roles, Permission.ManageAdministration) ? user : null;
}

/** Saves the Discord role of every league and team in one go. */
export async function saveDiscordRoleLinksAction(
  _previous: DiscordSyncActionState,
  formData: FormData,
): Promise<DiscordSyncActionState> {
  if (!(await requireAdmin())) return { status: "error", message: "Nur Admins können Discord-Rollen verknüpfen." };
  const leagueRoles: Array<[number, string | null]> = [];
  const teamRoles: Array<[number, string | null]> = [];
  for (const [key, raw] of formData.entries()) {
    const match = /^(league|team)-(\d+)$/.exec(key);
    if (!match) continue;
    const value = String(raw).trim();
    if (value && !isDiscordSnowflake(value)) return { status: "error", message: "Ungültige Discord-Rollen-ID." };
    (match[1] === "league" ? leagueRoles : teamRoles).push([Number(match[2]), value || null]);
  }
  const used = [...leagueRoles, ...teamRoles].flatMap(([, role]) => role ? [role] : []);
  if (new Set(used).size !== used.length) {
    return { status: "error", message: "Eine Discord-Rolle kann nur einer Liga oder einem Team gehören." };
  }
  const prisma = getPrismaClient();
  await prisma.$transaction([
    ...leagueRoles.map(([id, discordRoleId]) => prisma.league.update({ where: { id }, data: { discordRoleId } })),
    ...teamRoles.map(([id, discordRoleId]) => prisma.teamOrganization.update({ where: { id }, data: { discordRoleId } })),
  ]);
  revalidatePath("/admin/teams");
  revalidatePath("/team");
  return { status: "success", message: "Rollen gespeichert. Der nächste Abgleich übernimmt sie automatisch – oder jetzt „Jetzt abgleichen“ klicken." };
}

export async function runDiscordSyncAction(
  _previous: DiscordSyncActionState,
  _formData: FormData,
): Promise<DiscordSyncActionState> {
  if (!(await requireAdmin())) return { status: "error", message: "Nur Admins können den Abgleich starten." };
  const summary = await runMemberSync("manual");
  revalidatePath("/admin/teams");
  if (summary.error) return { status: "error", message: errorMessages[summary.error] ?? "Abgleich fehlgeschlagen. Bitte später erneut versuchen." };
  return {
    status: "success",
    message: `Abgleich fertig: ${summary.created ? `${summary.created} neue Fahrer, ` : ""}${summary.assigned} zugeordnet, ${summary.removed} entfernt, ${summary.renamed} Namen aktualisiert${summary.issues.length ? `, ${summary.issues.length} Hinweise` : ""}.`,
  };
}
