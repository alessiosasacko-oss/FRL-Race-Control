import { Role } from "@/domain";

// Protected sessions require at least one canonical system role. Missing sports
// context is allowed, but an active roleless account is intentionally not.
export const activeUserRoleRequirementMessage =
  "Ein aktives Benutzerkonto benötigt mindestens eine Systemrolle.";

export function validateRoleChange(input: {
  actorRoles: readonly Role[];
  actorId: number;
  targetId: number;
  currentRoles: readonly Role[];
  nextRoles: readonly Role[];
  activeSuperAdminCount: number;
}): string | null {
  const retiredRoles = [Role.FiaPresident, Role.Steward] as const;
  const newlyAddedRetiredRole = retiredRoles.find(
    (role) =>
      input.nextRoles.includes(role) && !input.currentRoles.includes(role),
  );
  if (newlyAddedRetiredRole) {
    return "Stillgelegte historische Rollen können nicht neu vergeben werden.";
  }

  const actorIsSuperAdmin = input.actorRoles.includes(Role.SuperAdmin);
  const currentIsSuperAdmin = input.currentRoles.includes(Role.SuperAdmin);
  const nextIsSuperAdmin = input.nextRoles.includes(Role.SuperAdmin);

  if (!actorIsSuperAdmin && (currentIsSuperAdmin || nextIsSuperAdmin)) {
    return "Nur Head of FRL Race Control darf Konten mit der Rolle Head of FRL Race Control bearbeiten.";
  }
  if (
    currentIsSuperAdmin &&
    !nextIsSuperAdmin &&
    input.activeSuperAdminCount <= 1
  ) {
    return "Der letzte aktive Head of FRL Race Control kann nicht entfernt werden.";
  }
  if (
    input.actorId === input.targetId &&
    currentIsSuperAdmin &&
    !nextIsSuperAdmin &&
    input.activeSuperAdminCount <= 1
  ) {
    return "Du kannst dir nicht selbst den letzten Zugang als Head of FRL Race Control entziehen.";
  }
  return null;
}

export function primarySlotAvailable(existingOtherPrimaryDrivers: number): boolean {
  return existingOtherPrimaryDrivers < 2;
}

export function updateAssignmentDimensions(
  current: { leagueId: number; organizationId: number | null },
  update: Partial<{ leagueId: number; organizationId: number | null }>,
) {
  return {
    leagueId: update.leagueId ?? current.leagueId,
    organizationId:
      update.organizationId === undefined
        ? current.organizationId
        : update.organizationId,
  };
}
