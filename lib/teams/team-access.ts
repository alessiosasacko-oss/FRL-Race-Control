export type TeamAccessReason = "ADMIN" | "PRINCIPAL" | "DRIVER" | "DISCORD_ROLE";

export const teamAccessLabels: Record<TeamAccessReason, string> = {
  ADMIN: "Admin-Zugriff",
  PRINCIPAL: "Teamchef",
  DRIVER: "Teamfahrer",
  DISCORD_ROLE: "Discord-Rolle",
};

export type TeamMembership = {
  isAdmin: boolean;
  /** Teams the user drives for (any league, active season assignment or current team). */
  driverOrganizationIds: ReadonlySet<number>;
  /** Teams the user leads as team principal. */
  principalOrganizationIds: ReadonlySet<number>;
  /** Discord role IDs the user currently has on the league server. */
  discordRoleIds: ReadonlySet<string>;
};

/**
 * Who may open (and edit) a team's private area: app team members OR holders
 * of the team's Discord role. Admins always may. Returns null for no access.
 */
export function teamAccessReason(
  membership: TeamMembership,
  organization: { id: number; discordRoleId: string | null },
): TeamAccessReason | null {
  if (membership.principalOrganizationIds.has(organization.id)) return "PRINCIPAL";
  if (membership.driverOrganizationIds.has(organization.id)) return "DRIVER";
  if (
    organization.discordRoleId &&
    membership.discordRoleIds.has(organization.discordRoleId)
  ) {
    return "DISCORD_ROLE";
  }
  if (membership.isAdmin) return "ADMIN";
  return null;
}

export function isDiscordSnowflake(value: string): boolean {
  return /^\d{15,25}$/.test(value);
}
