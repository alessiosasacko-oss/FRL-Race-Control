import "server-only";

import { claimArchiveResults } from "@/lib/archive/archive";
import { reconcileDriverCareerStatsMany } from "@/lib/drivers/career-stats";
import { revalidatePath } from "next/cache";
import { DriverLineupStatus, Role } from "@/domain/enums";
import { Prisma } from "@/generated/prisma/client";
import { writeSystemAudit } from "@/lib/audit/system";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { ensureInternalTeamSlot } from "@/lib/master-data/internal-team-slots";
import { logger } from "@/lib/observability/logger";
import { applyDriverRoster } from "./driver-roster";
import { syncTeamCarImages } from "./car-images";
import { nextDriverImage } from "./driver-avatar";
import { freeCockpit, planMemberSync, type DiscordMember, type LineupChange, type SyncIssue, type SyncUser } from "./member-sync-plan";

/** Automatic runs happen at most this often (page visits and the daily cron trigger them). */
export const MEMBER_SYNC_INTERVAL_MS = 10 * 60 * 1000;

export type MemberSyncSummary = {
  at: string;
  trigger: "auto" | "manual" | "cron" | "login";
  members: number;
  linkedUsers: number;
  assigned: number;
  removed: number;
  renamed: number;
  /** New driver profiles created from Discord roles. */
  created?: number;
  /** Users whose app roles changed. */
  rolesChanged?: number;
  /** App accounts created for Discord members who never logged in. */
  accountsCreated?: number;
  /** Team principal / co-principal seats set from Discord. */
  principalsChanged?: number;
  /** Team drivers put into a free cockpit (Fahrer 1 / 2) that had none. */
  cockpitsFilled?: number;
  /** Driver profiles updated from the #fX-fahrernummer lists (number, nation, EA name). */
  rosterChanged?: number;
  roster?: SyncIssue[];
  /** What was read from the lists: channel names and number of entries. */
  rosterRead?: { channels: string[]; entries: number };
  /** Drivers without an own picture that now show their Discord profile picture. */
  avatarsUpdated?: number;
  /** Team car pictures taken over from the Discord car-image channel. */
  carsUpdated?: string[];
  /** Channel the car pictures were read from. */
  carChannel?: string | null;
  issues: SyncIssue[];
  error?: string;
};

type RawMember = {
  user?: { id?: string; username?: string; global_name?: string | null; avatar?: string | null; bot?: boolean };
  nick?: string | null;
  avatar?: string | null;
  roles?: unknown;
};

export async function configuredGuildId(): Promise<string | null> {
  const fromEnvironment = process.env.DISCORD_GUILD_ID?.trim();
  if (fromEnvironment) return fromEnvironment;
  const settings = await getPrismaClient().discordGuildSettings.findFirst({
    where: { enabled: true }, orderBy: { id: "asc" }, select: { guildId: true },
  });
  return settings?.guildId ?? null;
}

function avatarUrl(guildId: string, raw: RawMember): string | null {
  const id = raw.user?.id;
  if (!id) return null;
  if (raw.avatar) return `https://cdn.discordapp.com/guilds/${guildId}/users/${id}/avatars/${raw.avatar}.png?size=256`;
  if (raw.user?.avatar) return `https://cdn.discordapp.com/avatars/${id}/${raw.user.avatar}.png?size=256`;
  return null;
}

/**
 * Every member of the server via REST (1000 per page). Needs the bot's
 * "Server Members Intent" in the Discord developer portal.
 */
export async function fetchGuildMembers(): Promise<Map<string, DiscordMember>> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const guildId = await configuredGuildId();
  if (!token || !guildId) throw new Error("DISCORD_NOT_CONFIGURED");
  const members = new Map<string, DiscordMember>();
  let after = "0";
  for (let page = 0; page < 50; page++) {
    const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members?limit=1000&after=${after}`, {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 403) throw new Error("DISCORD_MEMBERS_INTENT_MISSING");
    if (response.status === 429) {
      const retry = Number((await response.json().catch(() => null) as { retry_after?: number } | null)?.retry_after ?? 1);
      await new Promise((resolve) => setTimeout(resolve, Math.min(5, retry) * 1000));
      page--;
      continue;
    }
    if (!response.ok) throw new Error(`DISCORD_HTTP_${response.status}`);
    const batch = await response.json() as RawMember[];
    for (const raw of batch) {
      const id = raw.user?.id;
      if (!id || raw.user?.bot) continue;
      members.set(id, {
        discordId: id,
        roles: Array.isArray(raw.roles) ? raw.roles.filter((role): role is string => typeof role === "string") : [],
        nickname: raw.nick ?? null,
        globalName: raw.user?.global_name ?? null,
        username: raw.user?.username ?? "",
        avatarUrl: avatarUrl(guildId, raw),
      });
    }
    if (batch.length < 1000) return members;
    after = batch[batch.length - 1].user?.id ?? after;
  }
  return members;
}

/** One member (login sync). null = not on the server. */
async function fetchGuildMember(discordId: string): Promise<DiscordMember | null> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const guildId = await configuredGuildId();
  if (!token || !guildId) throw new Error("DISCORD_NOT_CONFIGURED");
  const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`, {
    headers: { Authorization: `Bot ${token}` }, cache: "no-store", signal: AbortSignal.timeout(8_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`DISCORD_HTTP_${response.status}`);
  const raw = await response.json() as RawMember;
  return {
    discordId,
    roles: Array.isArray(raw.roles) ? raw.roles.filter((role): role is string => typeof role === "string") : [],
    nickname: raw.nick ?? null, globalName: raw.user?.global_name ?? null, username: raw.user?.username ?? "",
    avatarUrl: avatarUrl(guildId, raw),
  };
}

/**
 * Gives every driver without an own picture his Discord profile picture: app users
 * via their account, everyone else via the @ in his #fX-fahrernummer line.
 */
async function applyDriverAvatars(
  prisma: ReturnType<typeof getPrismaClient>,
  members: ReadonlyMap<string, DiscordMember>,
  users: ReadonlyArray<{ userId: number; discordId: string }>,
  rosterDiscordIds: ReadonlyMap<number, string>,
): Promise<number> {
  const byUser = new Map(users.map((user) => [user.userId, user.discordId]));
  const drivers = await prisma.driver.findMany({
    where: { OR: [{ userId: { in: [...byUser.keys()] } }, { id: { in: [...rosterDiscordIds.keys()] } }] },
    select: { id: true, userId: true, imageUrl: true },
  });
  let updated = 0;
  for (const driver of drivers) {
    const discordId = (driver.userId ? byUser.get(driver.userId) : undefined) ?? rosterDiscordIds.get(driver.id);
    const member = discordId ? members.get(discordId) : undefined;
    const next = nextDriverImage(driver.imageUrl, member ? member.avatarUrl : undefined);
    if (next === undefined) continue;
    // Only if nobody uploaded a picture in the meantime.
    const changed = await prisma.driver.updateMany({ where: { id: driver.id, imageUrl: driver.imageUrl }, data: { imageUrl: next } });
    updated += changed.count;
  }
  return updated;
}

/** Lowest free car number of a league (2–99, then above), so new drivers never collide. */
async function freeNumber(leagueId: number): Promise<number> {
  const taken = new Set((await getPrismaClient().driver.findMany({ where: { leagueId }, select: { number: true } })).map((driver) => driver.number));
  for (let number = 2; number < 1000; number++) if (!taken.has(number)) return number;
  return 1000 + Math.floor(Math.random() * 8000);
}

async function createDriver(change: Extract<LineupChange, { kind: "create" }>): Promise<number> {
  const prisma = getPrismaClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const driver = await prisma.driver.create({
        data: { userId: change.userId, name: change.name.slice(0, 160), number: await freeNumber(change.leagueId), countryCode: "DE", flag: "DE", leagueId: change.leagueId, active: true },
        select: { id: true },
      });
      await writeSystemAudit(prisma, { action: "DISCORD_SYNC_DRIVER_CREATED", entityType: "Driver", entityId: driver.id, metadata: { userId: change.userId, leagueId: change.leagueId } });
      return driver.id;
    } catch (error: unknown) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      if (code !== "P2002") throw error;
      // Number taken in the meantime, or the user got a driver profile concurrently.
      const existing = await prisma.driver.findUnique({ where: { userId: change.userId }, select: { id: true } });
      if (existing) return existing.id;
    }
  }
  throw new Error("DRIVER_CREATE_FAILED");
}

async function currentSeason() {
  return getPrismaClient().season.findFirst({
    where: { active: true, archivedAt: null },
    orderBy: [{ isCurrent: "desc" }, { startsOn: "desc" }],
    select: { id: true },
  });
}

type SeatClient = Pick<Prisma.TransactionClient, "driverSeasonAssignment">;

/**
 * Puts the driver into the next free cockpit (Fahrer 1 / 2) of his team.
 * Done as its own update because the database guard clears the cockpit whenever team/league change in the same write.
 */
async function claimCockpit(transaction: SeatClient, input: { driverId: number; seasonId: number; leagueId: number; organizationId: number }): Promise<boolean> {
  const where = { driverId_seasonId: { driverId: input.driverId, seasonId: input.seasonId } };
  const seat = await transaction.driverSeasonAssignment.findUnique({ where, select: { graphicSlot: true, lineupStatus: true, active: true } });
  if (!seat || !seat.active || seat.lineupStatus !== DriverLineupStatus.Primary || seat.graphicSlot !== null) return false;
  const taken = await transaction.driverSeasonAssignment.findMany({
    where: { seasonId: input.seasonId, leagueId: input.leagueId, organizationId: input.organizationId, active: true, lineupStatus: DriverLineupStatus.Primary, graphicSlot: { not: null }, driverId: { not: input.driverId } },
    select: { graphicSlot: true },
  });
  const cockpit = freeCockpit(taken.map((row) => row.graphicSlot));
  if (cockpit === null) return false;
  await transaction.driverSeasonAssignment.update({ where, data: { graphicSlot: cockpit } });
  return true;
}

/** A primary driver left the team: the longest-serving substitute moves up into the free cockpit. */
async function promoteSubstitute(transaction: SeatClient, input: { seasonId: number; leagueId: number; organizationId: number }): Promise<number | null> {
  const primaries = await transaction.driverSeasonAssignment.count({
    where: { seasonId: input.seasonId, leagueId: input.leagueId, organizationId: input.organizationId, active: true, lineupStatus: DriverLineupStatus.Primary },
  });
  if (primaries >= 2) return null;
  const substitute = await transaction.driverSeasonAssignment.findFirst({
    where: { seasonId: input.seasonId, leagueId: input.leagueId, organizationId: input.organizationId, active: true, lineupStatus: DriverLineupStatus.Substitute },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { driverId: true },
  });
  if (!substitute) return null;
  await transaction.driverSeasonAssignment.update({
    where: { driverId_seasonId: { driverId: substitute.driverId, seasonId: input.seasonId } },
    data: { lineupStatus: DriverLineupStatus.Primary },
  });
  await claimCockpit(transaction, { ...input, driverId: substitute.driverId });
  return substitute.driverId;
}

/** Gives every team driver of the season without a cockpit the next free one (e.g. drivers placed before cockpits were automatic). */
async function fillFreeCockpits(seasonId: number): Promise<number> {
  const prisma = getPrismaClient();
  const open = await prisma.driverSeasonAssignment.findMany({
    where: { seasonId, active: true, lineupStatus: DriverLineupStatus.Primary, organizationId: { not: null }, graphicSlot: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { driverId: true, leagueId: true, organizationId: true },
  });
  let filled = 0;
  for (const row of open) {
    if (row.organizationId === null) continue;
    try {
      const organizationId = row.organizationId;
      if (await prisma.$transaction((transaction) => claimCockpit(transaction, { driverId: row.driverId, seasonId, leagueId: row.leagueId, organizationId }))) filled += 1;
    } catch (error: unknown) {
      logger.error("Discord sync could not fill cockpit", error, { driverId: row.driverId, seasonId });
    }
  }
  return filled;
}

async function applyLineup(change: Exclude<LineupChange, { kind: "create" }>, seasonId: number): Promise<string | null> {
  const prisma = getPrismaClient();
  try {
    await prisma.$transaction(async (transaction) => {
      const existing = await transaction.driverSeasonAssignment.findUnique({
        where: { driverId_seasonId: { driverId: change.driverId, seasonId } },
        select: { leagueId: true, organizationId: true, lineupStatus: true, active: true, graphicSlot: true },
      });
      if (change.kind === "remove") {
        if (existing) {
          await transaction.driverSeasonAssignment.update({
            where: { driverId_seasonId: { driverId: change.driverId, seasonId } },
            data: { active: false, organizationId: null, graphicSlot: null },
          });
          // Free cockpit → the substitute of that team moves up.
          if (existing.active && existing.organizationId !== null && existing.lineupStatus === DriverLineupStatus.Primary) {
            await promoteSubstitute(transaction, { seasonId, leagueId: existing.leagueId, organizationId: existing.organizationId });
          }
        }
        await transaction.driver.update({ where: { id: change.driverId }, data: { teamId: null } });
      } else {
        const sameSeat = existing?.active && existing.leagueId === change.leagueId && existing.organizationId === change.organizationId;
        let lineupStatus = existing?.lineupStatus ?? DriverLineupStatus.Primary;
        if (!sameSeat && change.organizationId !== null) {
          const primaries = await transaction.driverSeasonAssignment.count({
            where: { seasonId, leagueId: change.leagueId, organizationId: change.organizationId, lineupStatus: DriverLineupStatus.Primary, active: true, driverId: { not: change.driverId } },
          });
          lineupStatus = primaries < 2 ? DriverLineupStatus.Primary : DriverLineupStatus.Substitute;
        }
        const slot = change.organizationId !== null
          ? await ensureInternalTeamSlot(transaction, { organizationId: change.organizationId, seasonId, leagueId: change.leagueId })
          : null;
        await transaction.driver.update({ where: { id: change.driverId }, data: { leagueId: change.leagueId, teamId: slot?.id ?? null } });
        const keepSlot = existing?.organizationId === change.organizationId && existing?.leagueId === change.leagueId;
        await transaction.driverSeasonAssignment.upsert({
          where: { driverId_seasonId: { driverId: change.driverId, seasonId } },
          create: { driverId: change.driverId, seasonId, leagueId: change.leagueId, organizationId: change.organizationId, lineupStatus, active: true },
          update: { leagueId: change.leagueId, organizationId: change.organizationId, lineupStatus, active: true, ...(keepSlot ? {} : { graphicSlot: null }) },
        });
        // Left the old team: its substitute may move up.
        if (existing?.active && existing.organizationId !== null && existing.lineupStatus === DriverLineupStatus.Primary && !sameSeat) {
          await promoteSubstitute(transaction, { seasonId, leagueId: existing.leagueId, organizationId: existing.organizationId });
        }
        // New team: straight into the next free cockpit (Fahrer 1 / Fahrer 2).
        if (change.organizationId !== null) {
          await claimCockpit(transaction, { driverId: change.driverId, seasonId, leagueId: change.leagueId, organizationId: change.organizationId });
        }
      }
      await writeSystemAudit(transaction, {
        action: change.kind === "remove" ? "DISCORD_SYNC_LINEUP_REMOVED" : "DISCORD_SYNC_LINEUP_ASSIGNED",
        entityType: "Driver", entityId: change.driverId,
        metadata: { seasonId, reason: change.reason, ...(change.kind === "assign" ? { leagueId: change.leagueId, organizationId: change.organizationId } : {}) },
      });
    });
    return null;
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && String(error.code) === "P2002") {
      return "Startnummer ist in der neuen Liga schon vergeben – bitte in der Benutzerverwaltung ändern";
    }
    logger.error("Discord lineup sync failed", error, { driverId: change.driverId });
    return "Zuordnung konnte nicht gespeichert werden";
  }
}

/** Full Discord → app sync: leagues, teams, names and avatars. */
export async function runMemberSync(trigger: MemberSyncSummary["trigger"] | "login", onlyUserId?: number): Promise<MemberSyncSummary> {
  const prisma = getPrismaClient();
  const summary: MemberSyncSummary = { at: new Date().toISOString(), trigger, members: 0, linkedUsers: 0, assigned: 0, removed: 0, renamed: 0, issues: [] };
  try {
    const [season, leagues, organizations, users, allMembers, roleMappings] = await Promise.all([
      currentSeason(),
      prisma.league.findMany({ where: { discordRoleId: { not: null } }, select: { id: true, discordRoleId: true } }),
      prisma.teamOrganization.findMany({ where: { discordRoleId: { not: null }, active: true, archivedAt: null }, select: { id: true, discordRoleId: true } }),
      prisma.user.findMany({
        where: { active: true, discordId: { not: null }, ...(onlyUserId ? { id: onlyUserId } : {}) },
        select: {
          id: true, discordId: true, displayName: true, discordAvatarUrl: true, avatarUrl: true, roles: true,
          driver: { select: { id: true, name: true, number: true, seasonAssignments: { select: { seasonId: true, leagueId: true, organizationId: true, active: true } } } },
        },
      }),
      onlyUserId ? Promise.resolve(null) : fetchGuildMembers(),
      prisma.discordRoleMapping.findMany({ where: { enabled: true, guildSettings: { enabled: true } }, select: { role: true, discordRoleId: true } }),
    ]);
    const principals = season
      ? await prisma.teamOrganizationSeason.findMany({ where: { seasonId: season.id }, select: { organizationId: true, principalUserId: true, coPrincipalUserId: true } })
      : [];
    let members = allMembers;
    if (onlyUserId) {
      const discordId = users[0]?.discordId;
      const member = discordId ? await fetchGuildMember(discordId) : null;
      members = new Map(member ? [[member.discordId, member]] : []);
    }
    if (!members) throw new Error("DISCORD_NO_MEMBERS");
    summary.members = members.size;
    if (members.size === 0 && !onlyUserId) throw new Error("DISCORD_NO_MEMBERS");

    // Only members who registered themselves (logged in with Discord) get a driver
    // profile – nobody is created from the member list alone.

    const linked: SyncUser[] = users.map((user) => ({
      userId: user.id, discordId: user.discordId!, displayName: user.displayName, avatarUrl: user.discordAvatarUrl,
      roles: user.roles as Role[],
      driver: user.driver ? {
        id: user.driver.id, name: user.driver.name, number: user.driver.number,
        assignment: season ? user.driver.seasonAssignments.find((assignment) => assignment.seasonId === season.id) ?? null : null,
      } : null,
    }));
    summary.linkedUsers = linked.filter((user) => members.has(user.discordId)).length;
    // Safety net: if most linked users are missing, the member list is incomplete – never remove then.
    const trustworthy = linked.length < 5 || summary.linkedUsers >= linked.length * 0.5;
    const plan = planMemberSync({
      members,
      users: linked,
      leagueRoles: new Map(leagues.map((league) => [league.discordRoleId!, league.id])),
      teamRoles: new Map(organizations.map((organization) => [organization.discordRoleId!, organization.id])),
      syncNames: true,
      appRoles: new Map(roleMappings.map((mapping) => [mapping.discordRoleId, mapping.role as Role])),
      // Single-user (login) runs only decide their own principal seat, never others'.
      principals: onlyUserId ? undefined : principals,
    });
    summary.issues.push(...plan.issues);

    for (const change of plan.names) {
      const user = users.find((candidate) => candidate.id === change.userId);
      const member = members.get(user?.discordId ?? "");
      if (!user || !member) continue;
      const followsDiscordAvatar = !user.avatarUrl || user.avatarUrl.startsWith("https://cdn.discordapp.com/");
      await prisma.$transaction([
        prisma.user.update({
          where: { id: change.userId },
          data: {
            displayName: change.displayName,
            discordUsername: member.username.slice(0, 64),
            discordGlobalName: member.globalName?.slice(0, 160) ?? null,
            discordGuildNickname: member.nickname?.slice(0, 160) ?? null,
            discordAvatarUrl: change.avatarUrl,
            ...(followsDiscordAvatar ? { avatarUrl: change.avatarUrl } : {}),
            discordSyncedAt: new Date(),
          },
        }),
        ...(change.driverId && change.driverName ? [prisma.driver.update({ where: { id: change.driverId }, data: { name: change.driverName } })] : []),
      ]);
      summary.renamed += 1;
    }

    // App roles from Discord. Safety: the last active Race-Control Staff is never removed.
    for (const change of plan.roles) {
      if (!trustworthy && change.to.length < change.from.length) continue;
      let next = change.to;
      if (change.from.includes(Role.SuperAdmin) && !next.includes(Role.SuperAdmin)) {
        const others = await prisma.user.count({ where: { active: true, roles: { has: Role.SuperAdmin }, id: { not: change.userId } } });
        if (others === 0) {
          next = [Role.SuperAdmin, ...next];
          summary.issues.push({ discordName: users.find((user) => user.id === change.userId)?.displayName ?? `#${change.userId}`, message: "behält Head of FRL Race Control (letzter mit dieser Rolle)" });
          if (next.length === change.from.length && next.every((role) => change.from.includes(role))) continue;
        }
      }
      await prisma.user.update({ where: { id: change.userId }, data: { roles: next } });
      await writeSystemAudit(prisma, { action: "DISCORD_SYNC_ROLES", entityType: "User", entityId: change.userId, metadata: { from: change.from, to: next } });
      summary.rolesChanged = (summary.rolesChanged ?? 0) + 1;
    }
    if (season) {
      for (const change of plan.principals) {
        if (onlyUserId && change.userId !== onlyUserId) continue;
        await prisma.teamOrganizationSeason.upsert({
          where: { organizationId_seasonId: { organizationId: change.organizationId, seasonId: season.id } },
          create: { organizationId: change.organizationId, seasonId: season.id, [change.field]: change.userId },
          update: { [change.field]: change.userId },
        });
        await writeSystemAudit(prisma, { action: "DISCORD_SYNC_TEAM_PRINCIPAL", entityType: "TeamOrganization", entityId: change.organizationId, metadata: { seasonId: season.id, field: change.field, userId: change.userId } });
        summary.principalsChanged = (summary.principalsChanged ?? 0) + 1;
      }
    }

    if (season) {
      for (const change of plan.lineup) {
        if (change.kind === "remove" && !trustworthy) continue;
        let target: Exclude<LineupChange, { kind: "create" }>;
        if (change.kind === "create") {
          try {
            const driverId = await createDriver(change);
            summary.created = (summary.created ?? 0) + 1;
            target = { kind: "assign", userId: change.userId, driverId, leagueId: change.leagueId, organizationId: change.organizationId, reason: change.reason };
          } catch (error: unknown) {
            logger.error("Discord driver creation failed", error, { userId: change.userId });
            summary.issues.push({ discordName: change.name, message: "Fahrerprofil konnte nicht angelegt werden" });
            continue;
          }
        } else target = change;
        const problem = await applyLineup(target, season.id);
        const user = users.find((candidate) => candidate.id === change.userId);
        if (problem) summary.issues.push({ discordName: user?.displayName ?? `#${change.userId}`, message: problem });
        else if (change.kind === "remove") summary.removed += 1;
        else summary.assigned += 1;
      }
    } else if (plan.lineup.length) {
      summary.issues.push({ discordName: "Saison", message: "Keine aktive Saison – Team-Zuordnungen wurden nicht geändert" });
    }
    // Full sync: team drivers still without a cockpit get the next free one.
    if (season && !onlyUserId) {
      const filled = await fillFreeCockpits(season.id);
      if (filled) summary.cockpitsFilled = filled;
    }
    if (!trustworthy) summary.issues.push({ discordName: "Discord", message: "Mitgliederliste unvollständig – Entfernen wurde zur Sicherheit übersprungen" });

    // Number, nationality and EA name from the #fX-fahrernummer lists – Discord wins.
    let rosterDiscordIds = new Map<number, string>();
    try {
      const guildId = await configuredGuildId();
      if (guildId) {
        const rosterUsers = linked
          .filter((user) => members.has(user.discordId))
          .map((user) => ({ userId: user.userId, discordId: user.discordId, displayName: user.displayName }));
        // Full runs also match drivers without an app account (or written without @) by name.
        const roster = await applyDriverRoster(prisma, guildId, rosterUsers, { members, includeUnlinked: !onlyUserId, fresh: trigger === "manual" });
        summary.rosterRead = roster.read;
        rosterDiscordIds = roster.discordIds;
        if (roster.changes.length) {
          summary.rosterChanged = roster.changes.length;
          summary.roster = roster.changes.slice(0, 40);
          await writeSystemAudit(prisma, { action: "DISCORD_SYNC_DRIVER_ROSTER", entityType: "Driver", metadata: { changes: roster.changes.slice(0, 40) } });
        }
        summary.issues.push(...roster.issues);
      }
    } catch (error: unknown) {
      summary.issues.push({ discordName: "Fahrernummern", message: `Liste konnte nicht gelesen werden (${error instanceof Error ? error.message : "unbekannt"})` });
    }

    // Standard picture: drivers without an own upload show their Discord profile picture.
    try {
      const avatars = await applyDriverAvatars(prisma, members, linked, rosterDiscordIds);
      if (avatars) summary.avatarsUpdated = avatars;
    } catch (error: unknown) {
      summary.issues.push({ discordName: "Profilbilder", message: `konnten nicht übernommen werden (${error instanceof Error ? error.message : "unbekannt"})` });
    }

    // Car pictures of the teams from the Discord car-image channel.
    if (!onlyUserId) {
      try {
        const guildId = await configuredGuildId();
        if (guildId) {
          const cars = await syncTeamCarImages(guildId, trigger === "manual");
          summary.carChannel = cars.channel;
          if (cars.updated.length) summary.carsUpdated = cars.updated;
          summary.issues.push(...cars.issues);
        }
      } catch (error: unknown) {
        summary.issues.push({ discordName: "Autobilder", message: `konnten nicht gelesen werden (${error instanceof Error ? error.message : "unbekannt"})` });
      }
    }

    // Old seasons: results stored under a name are linked once that person has a driver profile.
    try {
      const claimed = await claimArchiveResults();
      if (claimed.driverIds.length) {
        await reconcileDriverCareerStatsMany(claimed.driverIds);
        revalidatePath("/statistiken");
        revalidatePath("/drivers", "layout");
      }
    } catch (error: unknown) {
      summary.issues.push({ discordName: "Archiv", message: `alte Ergebnisse konnten nicht zugeordnet werden (${error instanceof Error ? error.message : "unbekannt"})` });
    }

    if (summary.assigned || summary.removed || summary.renamed || summary.created || summary.rolesChanged || summary.principalsChanged || summary.accountsCreated || summary.cockpitsFilled || summary.rosterChanged || summary.avatarsUpdated || summary.carsUpdated?.length) {
      for (const path of ["/admin/teams", "/admin/users", "/teams", "/drivers", "/championship"]) revalidatePath(path);
      await touchAppDataRevisionSafely(prisma, ["teams", "drivers", "users"]);
    }
  } catch (error: unknown) {
    summary.error = error instanceof Error ? error.message : "UNKNOWN";
    logger.warn("Discord member sync failed", { reason: summary.error });
  }
  summary.issues = summary.issues.slice(0, 40);
  if (onlyUserId) return summary;
  await prisma.discordMemberSync.upsert({
    where: { id: 1 },
    create: { id: 1, startedAt: new Date(summary.at), finishedAt: new Date(), summary: summary as unknown as Prisma.InputJsonValue },
    update: { finishedAt: new Date(), summary: summary as unknown as Prisma.InputJsonValue },
  });
  return summary;
}

/**
 * Runs the sync when the last run is older than the interval. Safe to call on
 * every page view: an atomic claim makes sure only one request syncs at a time.
 */
export async function maybeRunMemberSync(): Promise<void> {
  if (!process.env.DISCORD_BOT_TOKEN?.trim()) return;
  const prisma = getPrismaClient();
  try {
    const now = new Date();
    const claimed = await prisma.discordMemberSync.updateMany({
      where: { id: 1, OR: [{ startedAt: null }, { startedAt: { lt: new Date(now.getTime() - MEMBER_SYNC_INTERVAL_MS) } }] },
      data: { startedAt: now },
    });
    if (claimed.count === 0) {
      const exists = await prisma.discordMemberSync.findUnique({ where: { id: 1 }, select: { id: true } });
      if (exists) return;
      await prisma.discordMemberSync.create({ data: { id: 1, startedAt: now } });
    }
    await runMemberSync("auto");
  } catch (error: unknown) {
    // A concurrent first run may win the create: that is fine.
    logger.warn("Automatic Discord member sync skipped", { reason: error instanceof Error ? error.message : "unknown" });
  }
}

export async function getMemberSyncState() {
  const state = await getPrismaClient().discordMemberSync.findUnique({ where: { id: 1 }, select: { finishedAt: true, summary: true } });
  return state ? { finishedAt: state.finishedAt?.toISOString() ?? null, summary: (state.summary ?? null) as MemberSyncSummary | null } : null;
}

/** Right after a Discord login: create/place this user's driver profile from their roles. */
export async function syncMemberOnLogin(userId: number): Promise<void> {
  if (!process.env.DISCORD_BOT_TOKEN?.trim()) return;
  try {
    await runMemberSync("login", userId);
  } catch (error: unknown) {
    logger.warn("Login Discord sync failed", { userId, reason: error instanceof Error ? error.message : "unknown" });
  }
}
