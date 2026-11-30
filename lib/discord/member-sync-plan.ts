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

export type SyncPlan = { lineup: LineupChange[]; names: NameChange[]; issues: SyncIssue[] };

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
}): SyncPlan {
  const { members, users, leagueRoles, teamRoles } = input;
  const governedLeagues = new Set(leagueRoles.values());
  const governedTeams = new Set(teamRoles.values());
  const plan: SyncPlan = { lineup: [], names: [], issues: [] };

  for (const user of users) {
    const member = members.get(user.discordId) ?? null;
    const label = member ? memberDisplayName(member) || user.displayName : user.displayName;
    const leagues = new Set(member ? member.roles.flatMap((role) => leagueRoles.has(role) ? [leagueRoles.get(role)!] : []) : []);
    const teams = new Set(member ? member.roles.flatMap((role) => teamRoles.has(role) ? [teamRoles.get(role)!] : []) : []);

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
      } else if (team !== null && member) {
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
  return plan;
}
