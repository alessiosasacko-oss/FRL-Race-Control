import type { Role } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";

/** Who may preview and publish FRL Wrapped: Tabellen, Inhaber, Co-Inhaber and Race-Control Staff. */
export const WRAPPED_MANAGE_PERMISSION = Permission.ManageResults;

export function canManageWrapped(roles: readonly Role[]): boolean {
  return hasPermission(roles, WRAPPED_MANAGE_PERMISSION);
}
