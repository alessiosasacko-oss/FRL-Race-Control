import { Role } from "@/domain/enums";

/**
 * Discord → app sync, pure planning step (no I/O, fully testable).
 *
 * Rules:
 * - A league role (e.g. "F3") places the member in that league for the current season.
 * - A team role (e.g. "Ferrari") places the member in that team (within the league).
 * - Discord only decides for leagues/teams that HAVE a linked role: removing the
 *   role removes the placement. Teams without a Discord role are never touched.
 * - Several league or team roles at once are ambiguous: nothing changes, an issue is reported.
 * - Names follow the Discord server nickname (then global name, then username).
 * - Members with a league role but no driver profile get one created automatically.
 * - App roles follow linked Discord roles (Inhaber, Tabellen, Teamchef …). Roles
 *   without a linked Discord role are never touched; a league role adds "Fahrer".
 * - Teamchef / Co-Teamchef + team role make the member principal of that team.
 * - A new team member gets the next free cockpit (Fahrer 1 / Fahrer 2); if both are
 *   taken he becomes substitute. Leaving the team frees the cockpit for the substitute.
 */

export type DiscordMember = {
  discordId: string;
  roles: readonly string[];
  nickname: string | null;
  globalName: string | null;
  username: string;
  avatarUrl: string | null;
};

export type SyncUser = {
  userId: number;
  discordId: string;
  displayName: string;
  /** Current app roles (omit to leave roles alone). */
  roles?: readonly Role[];
  avatarUrl: string | null;
  driver: {
    id: number;
    name: string;
    number: number;
    assignment: { leagueId: number; organizationId: number | null; active: boolean } | null;
  } | null;
};

export type LineupChange =
  | { kind: "assign"; userId: number; driverId: number; leagueId: number; organizationId: number | null; reason: string }
  | { kind: "remove"; userId: number; driverId: number; reason: string }
  /** Logged in with Discord and has a league role, but no driver profile yet: create one. */
  | { kind: "create"; userId: number; name: string; leagueId: number; organizationId: number | null; reason: string };

export type NameChange = { userId: number; driverId: number | null; displayName: string; driverName: string | null; avatarUrl: string | null };

export type SyncIssue = { discordName: string; message: string };

export type RoleChange = { userId: number; from: Role[]; to: Role[] };

export type PrincipalSlot = { organizationId: number; principalUserId: number | null; coPrincipalUserId: number | null };
export type PrincipalChange = { organizationId: number; field: "principalUserId" | "coPrincipalUserId"; userId: number | null };

export type SyncPlan = { lineup: LineupChange[]; names: NameChange[]; issues: SyncIssue[]; roles: RoleChange[]; principals: PrincipalChange[] };

/** Free cockpit of a team (Fahrer 1 or Fahrer 2), or null when both are taken. */
export function freeCockpit(taken: ReadonlyArray<number | null>): 1 | 2 | null {
  if (!taken.includes(1)) return 1;
  if (!taken.includes(2)) return 2;
  return null;
}

const ROLE_ORDER = [Role.SuperAdmin, Role.Admin, Role.CoOwner, Role.TableEditor, Role.TeamPrincipal, Role.CoTeamPrincipal, Role.Driver, Role.FiaPresident, Role.Steward];

/**
 * App roles after the sync: roles linked to a Discord role follow Discord, all
 * other roles stay. A league role always adds "Fahrer". Never empty.
 */
export function desiredAppRoles(input: {
  current: readonly Role[];
  memberRoles: readonly string[] | null;
  appRoles: ReadonlyMap<string, Role>;
  hasLeagueRole: boolean;
}): Role[] {
  const managed = new Set(input.appRoles.values());
  const next = new Set(input.current.filter((role) => !managed.has(role)));
  for (const discordRole of input.memberRoles ?? []) {
    const role = input.appRoles.get(discordRole);
    if (role) next.add(role);
  }
  if (input.hasLeagueRole) next.add(Role.Driver);
  if (next.size === 0) next.add(Role.Driver);
  return ROLE_ORDER.filter((role) => next.has(role));
}

const sameRoles = (left: readonly Role[], right: readonly Role[]) =>
  left.length === right.length && left.every((role) => right.includes(role));

const SUPERSCRIPTS = /[²³¹⁰-₟]/gu;

/**
 * Discord names often carry decorations (emoji, superscript numbers, symbols).
 * Keeps letters, digits, spaces and . - ' ’ so names render in every graphic.
 */
export function cleanDiscordName(value: string | null | undefined): string {
  if (!value) return "";
  const cleaned = value
    .replace(SUPERSCRIPTS, "")
    .replace(/[\uFE00-\uFE0F\u200B-\u200D\u20E3]/gu, "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 60);
}

export function memberDisplayName(member: Pick<DiscordMember, "nickname" | "globalName" | "username">): string {
  return cleanDiscordName(member.nickname) || cleanDiscordName(member.globalName) || cleanDiscordName(member.username);
}

export function planMemberSync(input: {
  members: ReadonlyMap<string, DiscordMember>;
  users: readonly SyncUser[];
  leagueRoles: ReadonlyMap<string, number>;
  teamRoles: ReadonlyMap<string, number>;
  syncNames: boolean;
  /** Discord role id → app role (Inhaber, Tabellen, Teamchef …). */
  appRoles?: ReadonlyMap<string, Role>;
  /** Current team principals of the season (only needed with Teamchef roles linked). */
  principals?: readonly PrincipalSlot[];
}): SyncPlan {
  const { members, users, leagueRoles, teamRoles } = input;
  const appRoles = input.appRoles ?? new Map<string, Role>();
  const governedLeagues = new Set(leagueRoles.values());
  const governedTeams = new Set(teamRoles.values());
  const plan: SyncPlan = { lineup: [], names: [], issues: [], roles: [], principals: [] };
  const principalCandidates = new Map<string, Array<{ userId: number; name: string }>>();

  for (const user of users) {
    const member = members.get(user.discordId) ?? null;
    const label = member ? memberDisplayName(member) || user.displayName : user.displayName;
    const leagues = new Set(member ? member.roles.flatMap((role) => leagueRoles.has(role) ? [leagueRoles.get(role)!] : []) : []);
    const teams = new Set(member ? member.roles.flatMap((role) => teamRoles.has(role) ? [teamRoles.get(role)!] : []) : []);

    let roles = user.roles ? [...user.roles] : null;
    if (user.roles && (appRoles.size > 0 || leagues.size > 0)) {
      const next = desiredAppRoles({ current: user.roles, memberRoles: member?.roles ?? null, appRoles, hasLeagueRole: leagues.size > 0 });
      if (!sameRoles(next, user.roles)) plan.roles.push({ userId: user.userId, from: [...user.roles], to: next });
      roles = next;
    }
    // Teamchef / Co-Teamchef of exactly one team (by team role).
    if (roles && teams.size === 1) {
      const organizationId = [...teams][0];
      for (const [role, field] of [[Role.TeamPrincipal, "principalUserId"], [Role.CoTeamPrincipal, "coPrincipalUserId"]] as const) {
        if (!roles.includes(role)) continue;
        const key = `${organizationId}:${field}`;
        principalCandidates.set(key, [...(principalCandidates.get(key) ?? []), { userId: user.userId, name: label }]);
      }
    }
    const isPrincipal = Boolean(roles?.includes(Role.TeamPrincipal) || roles?.includes(Role.CoTeamPrincipal));

    if (member && input.syncNames) {
      const displayName = memberDisplayName(member);
      const driverName = user.driver && displayName ? displayName : null;
      if (displayName && (displayName !== user.displayName || (driverName !== null && driverName !== user.driver?.name) || member.avatarUrl !== user.avatarUrl)) {
        plan.names.push({ userId: user.userId, driverId: user.driver?.id ?? null, displayName, driverName, avatarUrl: member.avatarUrl });
      }
    }

    if (leagues.size > 1 || teams.size > 1) {
      plan.issues.push({ discordName: label, message: leagues.size > 1 ? "hat mehrere Liga-Rollen – bitte nur eine vergeben" : "hat mehrere Team-Rollen – bitte nur eine vergeben" });
      continue;
    }
    const league = leagues.size ? [...leagues][0] : null;
    const team = teams.size ? [...teams][0] : null;
    const current = user.driver?.assignment?.active ? user.driver.assignment : null;

    if (league === null) {
      // Lost the league role (or left the server): remove only Discord-governed placements.
      if (user.driver && current && governedLeagues.has(current.leagueId)) {
        plan.lineup.push({ kind: "remove", userId: user.userId, driverId: user.driver.id, reason: member ? "Liga-Rolle entfernt" : "nicht mehr auf dem Discord-Server" });
      } else if (team !== null && member && !isPrincipal) {
        plan.issues.push({ discordName: label, message: "hat eine Team-Rolle, aber keine Liga-Rolle" });
      }
      continue;
    }

    if (!user.driver) {
      const name = (member ? memberDisplayName(member) : "") || cleanDiscordName(user.displayName) || user.displayName;
      plan.lineup.push({ kind: "create", userId: user.userId, name, leagueId: league, organizationId: team, reason: "neues Fahrerprofil aus Discord-Rollen" });
      continue;
    }

    let organizationId: number | null;
    if (team !== null) organizationId = team;
    else if (current && current.organizationId !== null && governedTeams.has(current.organizationId)) organizationId = null;
    else organizationId = current && current.leagueId === league ? current.organizationId : null;

    if (current && current.leagueId === league && current.organizationId === organizationId) continue;
    plan.lineup.push({
      kind: "assign", userId: user.userId, driverId: user.driver.id, leagueId: league, organizationId,
      reason: team !== null ? "Liga- und Team-Rolle" : organizationId === null && current?.organizationId ? "Team-Rolle entfernt" : "Liga-Rolle",
    });
  }
  // Team principals: only when the Teamchef / Co-Teamchef roles are linked to Discord.
  const linked = new Set(appRoles.values());
  for (const [role, field] of [[Role.TeamPrincipal, "principalUserId"], [Role.CoTeamPrincipal, "coPrincipalUserId"]] as const) {
    if (!linked.has(role)) continue;
    for (const organizationId of governedTeams) {
      const candidates = (principalCandidates.get(`${organizationId}:${field}`) ?? []).sort((left, right) => left.userId - right.userId);
      const current = input.principals?.find((slot) => slot.organizationId === organizationId)?.[field] ?? null;
      const keep = candidates.find((candidate) => candidate.userId === current);
      const chosen = keep ?? candidates[0] ?? null;
      if (candidates.length > 1) {
        plan.issues.push({ discordName: candidates.map((candidate) => candidate.name).join(", "), message: `haben alle die ${role === Role.TeamPrincipal ? "Teamchef" : "Co-Teamchef"}-Rolle für dasselbe Team – eingetragen bleibt ${chosen?.name}` });
      }
      if ((chosen?.userId ?? null) !== current) plan.principals.push({ organizationId, field, userId: chosen?.userId ?? null });
    }
  }
  return plan;
}
