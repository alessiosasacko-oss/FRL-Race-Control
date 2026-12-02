import { Role } from "@/domain";

export enum Permission {
  ViewRaceControl = "VIEW_RACE_CONTROL",
  ManageTeam = "MANAGE_TEAM",
  ManageUsers = "MANAGE_USERS",
  ManageAdministration = "MANAGE_ADMINISTRATION",
  ViewMasterData = "VIEW_MASTER_DATA",
  ManageMasterData = "MANAGE_MASTER_DATA",
  ViewChampionship = "VIEW_CHAMPIONSHIP",
  ManageResults = "MANAGE_RESULTS",
  ManageScoring = "MANAGE_SCORING",
  ManageChampionshipAdjustments = "MANAGE_CHAMPIONSHIP_ADJUSTMENTS",
  ManageAutomation = "MANAGE_AUTOMATION",
  ManageBranding = "MANAGE_BRANDING",
  ViewFinance = "VIEW_FINANCE",
  ManageFinance = "MANAGE_FINANCE",
  /** Sponsoren anlegen, bearbeiten, entfernen: nur Inhaber, Co-Inhaber (und Race-Control Staff). */
  ManageSponsors = "MANAGE_SPONSORS",
  /** Wartungsmodus ein-/ausschalten und gestalten: Inhaber, Co-Inhaber und Race-Control Staff. */
  ManageMaintenance = "MANAGE_MAINTENANCE",
}

const allPermissions = Object.values(Permission);

const ownerPermissions: readonly Permission[] = [
  Permission.ViewRaceControl,
  Permission.ManageUsers,
  Permission.ManageAdministration,
  Permission.ViewMasterData,
  Permission.ManageMasterData,
  Permission.ViewChampionship,
  Permission.ManageResults,
  Permission.ManageScoring,
  Permission.ManageChampionshipAdjustments,
  Permission.ManageAutomation,
  Permission.ManageBranding,
  Permission.ViewFinance,
  Permission.ManageFinance,
  Permission.ManageSponsors,
  Permission.ManageMaintenance,
];

const teamPrincipalPermissions: readonly Permission[] = [
  Permission.ViewRaceControl,
  Permission.ManageTeam,
  Permission.ViewMasterData,
  Permission.ViewChampionship,
  Permission.ViewFinance,
];

export const rolePermissions: Record<Role, readonly Permission[]> = {
  /** "Race-Control Staff": everything, like the former super administrator. */
  [Role.SuperAdmin]: allPermissions,
  /** "Inhaber" and "Co-Inhaber" have exactly the same rights. */
  [Role.Admin]: ownerPermissions,
  [Role.CoOwner]: ownerPermissions,
  /** "Tabellen": enter and publish results, set penalties, render and post graphics. */
  [Role.TableEditor]: [
    Permission.ViewRaceControl,
    Permission.ViewMasterData,
    Permission.ViewChampionship,
    Permission.ManageResults,
  ],
  [Role.FiaPresident]: [
    Permission.ViewRaceControl,
    Permission.ViewMasterData,
    Permission.ViewChampionship,
  ],
  [Role.Steward]: [
    Permission.ViewRaceControl,
    Permission.ViewMasterData,
    Permission.ViewChampionship,
  ],
  [Role.TeamPrincipal]: teamPrincipalPermissions,
  /** "Co-Teamchef": same rights as the team principal. */
  [Role.CoTeamPrincipal]: teamPrincipalPermissions,
  [Role.Driver]: [
    Permission.ViewRaceControl,
    Permission.ViewMasterData,
    Permission.ViewChampionship,
  ],
};

export function hasRole(
  roles: readonly Role[],
  requiredRole: Role,
): boolean {
  return roles.includes(requiredRole);
}

export function hasAnyRole(
  roles: readonly Role[],
  requiredRoles: readonly Role[],
): boolean {
  return requiredRoles.some((role) => hasRole(roles, role));
}

export function hasPermission(
  roles: readonly Role[],
  permission: Permission,
): boolean {
  return roles.some((role) => rolePermissions[role].includes(permission));
}
