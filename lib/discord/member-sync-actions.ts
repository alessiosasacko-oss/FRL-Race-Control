"use server";

import { revalidatePath } from "next/cache";
import { Role } from "@/domain/enums";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { isDiscordSnowflake } from "@/lib/teams/team-access";
import { getDiscordGuildRoles } from "@/lib/teams/discord-roles";
import { writeSystemAudit } from "@/lib/audit/system";
import { runMemberSync } from "./member-sync";
import { DEFAULT_FRL_TEAMS, matchTeamRole } from "./role-matching";

export type DiscordSyncActionState = { status: "idle" | "success" | "error"; message: string };

const errorMessages: Record<string, string> = {
  DISCORD_NOT_CONFIGURED: "Discord-Bot ist nicht eingerichtet (Bot-Token oder Server-ID fehlt).",
  DISCORD_MEMBERS_INTENT_MISSING: "Discord verweigert die Mitgliederliste. Im Discord Developer Portal beim Bot „Server Members Intent“ aktivieren.",
  DISCORD_NO_MEMBERS: "Discord hat keine Mitglieder geliefert.",
};

/** App roles that can follow a Discord role (Race-Control Staff included). */
const linkableAppRoles = [Role.SuperAdmin, Role.Admin, Role.CoOwner, Role.TableEditor, Role.TeamPrincipal, Role.CoTeamPrincipal, Role.Driver] as const;

async function discordGuildSettings() {
  const prisma = getPrismaClient();
  const existing = await prisma.discordGuildSettings.findFirst({ where: { enabled: true }, orderBy: { id: "asc" }, select: { id: true } });
  if (existing) return existing;
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!guildId) return null;
  return prisma.discordGuildSettings.upsert({ where: { guildId }, create: { guildId, guildName: "FRL Discord" }, update: { enabled: true }, select: { id: true } });
}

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
  const numberChannels: Array<[number, string | null]> = [];
  const teamRoles: Array<[number, string | null]> = [];
  const appRoles: Array<[Role, string | null]> = [];
  const linkableRoles = new Set<string>(linkableAppRoles);
  let carChannel: string | null | undefined;
  for (const [key, raw] of formData.entries()) {
    const value = String(raw).trim();
    if (value && !isDiscordSnowflake(value)) return { status: "error", message: "Ungültige Discord-Rollen-ID." };
    const app = /^app-([A-Z_]+)$/.exec(key);
    if (app && linkableRoles.has(app[1])) { appRoles.push([app[1] as Role, value || null]); continue; }
    if (key === "cars-channel") { carChannel = value || null; continue; }
    const channel = /^numbers-(\d+)$/.exec(key);
    if (channel) { numberChannels.push([Number(channel[1]), value || null]); continue; }
    const match = /^(league|team)-(\d+)$/.exec(key);
    if (!match) continue;
    (match[1] === "league" ? leagueRoles : teamRoles).push([Number(match[2]), value || null]);
  }
  const used = [...leagueRoles, ...teamRoles].flatMap(([, role]) => role ? [role] : []);
  if (new Set(used).size !== used.length) {
    return { status: "error", message: "Eine Discord-Rolle kann nur einer Liga oder einem Team gehören." };
  }
  const channelsUsed = numberChannels.flatMap(([, channel]) => channel ? [channel] : []);
  if (new Set(channelsUsed).size !== channelsUsed.length) {
    return { status: "error", message: "Jede Liga braucht ihren eigenen Fahrernummer-Kanal." };
  }
  const appUsed = appRoles.flatMap(([, role]) => role ? [role] : []);
  if (new Set(appUsed).size !== appUsed.length) {
    return { status: "error", message: "Jede App-Rolle braucht ihre eigene Discord-Rolle." };
  }
  const prisma = getPrismaClient();
  const guild = appRoles.length || carChannel !== undefined ? await discordGuildSettings() : null;
  if ((appRoles.some(([, role]) => role) || carChannel) && !guild) {
    return { status: "error", message: "Kein Discord-Server eingerichtet (Admin → Automatisierung → Discord)." };
  }
  await prisma.$transaction([
    ...leagueRoles.map(([id, discordRoleId]) => prisma.league.update({ where: { id }, data: { discordRoleId } })),
    ...numberChannels.map(([id, discordNumberChannelId]) => prisma.league.update({ where: { id }, data: { discordNumberChannelId } })),
    ...teamRoles.map(([id, discordRoleId]) => prisma.teamOrganization.update({ where: { id }, data: { discordRoleId } })),
    ...(guild ? appRoles.map(([role, discordRoleId]) => discordRoleId
      ? prisma.discordRoleMapping.upsert({
          where: { guildSettingsId_role: { guildSettingsId: guild.id, role } },
          create: { guildSettingsId: guild.id, role, discordRoleId, enabled: true },
          update: { discordRoleId, enabled: true },
        })
      : prisma.discordRoleMapping.deleteMany({ where: { guildSettingsId: guild.id, role } })) : []),
    ...(guild && carChannel !== undefined ? [prisma.discordGuildSettings.update({ where: { id: guild.id }, data: { carImageChannelId: carChannel } })] : []),
  ]);
  revalidatePath("/admin/users");
  revalidatePath("/admin/teams");
  revalidatePath("/team");
  return { status: "success", message: "Rollen und Kanäle gespeichert. Der nächste Abgleich übernimmt sie automatisch – oder jetzt „Jetzt abgleichen“ klicken." };
}

export async function runDiscordSyncAction(
  _previous: DiscordSyncActionState,
  _formData: FormData,
): Promise<DiscordSyncActionState> {
  if (!(await requireAdmin())) return { status: "error", message: "Nur Admins können den Abgleich starten." };
  const summary = await runMemberSync("manual");
  revalidatePath("/", "layout");
  if (summary.error) return { status: "error", message: errorMessages[summary.error] ?? "Abgleich fehlgeschlagen. Bitte später erneut versuchen." };
  return {
    status: "success",
    message: `Abgleich fertig: ${summary.created ? `${summary.created} neue Fahrer, ` : ""}${summary.rolesChanged ? `${summary.rolesChanged} Rollen geändert, ` : ""}${summary.principalsChanged ? `${summary.principalsChanged} Teamchefs eingetragen, ` : ""}${summary.cockpitsFilled ? `${summary.cockpitsFilled} Cockpits besetzt, ` : ""}${summary.rosterChanged ? `${summary.rosterChanged} aus Fahrernummer-Listen übernommen, ` : ""}${summary.avatarsUpdated ? `${summary.avatarsUpdated} Discord-Profilbilder übernommen, ` : ""}${summary.carsUpdated?.length ? `${summary.carsUpdated.length} Autobilder übernommen, ` : ""}${summary.assigned} zugeordnet, ${summary.removed} entfernt, ${summary.renamed} Namen aktualisiert${summary.issues.length ? `, ${summary.issues.length} Hinweise` : ""}.`,
  };
}

/** Creates the F1 teams that do not exist yet, each with its matching Discord role. */
export async function createDefaultTeamsAction(
  _previous: DiscordSyncActionState,
  _formData: FormData,
): Promise<DiscordSyncActionState> {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.roles, Permission.ManageMasterData)) {
    return { status: "error", message: "Keine Berechtigung, Teams anzulegen." };
  }
  const prisma = getPrismaClient();
  const [existing, roles] = await Promise.all([
    prisma.teamOrganization.findMany({ where: { archivedAt: null }, select: { name: true, shortName: true, discordRoleId: true } }),
    getDiscordGuildRoles(),
  ]);
  const normalize = (value: string) => value.trim().toLowerCase();
  const takenNames = new Set(existing.flatMap((team) => [normalize(team.name), normalize(team.shortName)]));
  const takenRoles = new Set([
    ...existing.flatMap((team) => team.discordRoleId ? [team.discordRoleId] : []),
    ...(await prisma.league.findMany({ where: { discordRoleId: { not: null } }, select: { discordRoleId: true } })).map((league) => league.discordRoleId!),
  ]);
  let created = 0;
  let linked = 0;
  for (const team of DEFAULT_FRL_TEAMS) {
    if (takenNames.has(normalize(team.name)) || takenNames.has(normalize(team.shortName))) continue;
    const match = roles ? matchTeamRole(team, roles) : null;
    const discordRoleId = match && !takenRoles.has(match) ? match : null;
    if (discordRoleId) { takenRoles.add(discordRoleId); linked += 1; }
    const organization = await prisma.teamOrganization.create({
      data: { name: team.name, shortName: team.shortName, color: team.color, contrastColor: "#FFFFFF", discordRoleId, active: true },
      select: { id: true },
    });
    await writeSystemAudit(prisma, { actorId: user.id, action: "TEAM_CREATED", entityType: "TeamOrganization", entityId: organization.id, metadata: { name: team.name, shortName: team.shortName, source: "default-teams" } });
    created += 1;
  }
  revalidatePath("/admin/users");
  revalidatePath("/admin/teams");
  revalidatePath("/teams");
  if (!created) return { status: "success", message: "Alle F1-Teams sind schon angelegt." };
  return { status: "success", message: `${created} Teams angelegt${linked ? `, ${linked} davon direkt mit ihrer Discord-Rolle verknüpft` : ""}. Fehlende Rollen kannst du oben zuordnen.` };
}
