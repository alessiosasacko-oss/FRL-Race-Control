import "server-only";

import { cache } from "react";
import { notFound } from "next/navigation";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getDiscordMemberRoleIds } from "./discord-roles";
import { storedSetupValues, storedVideoLinks } from "./setup-input";
import { signedSetupImageUrls } from "./setup-storage";
import {
  teamAccessReason,
  type TeamAccessReason,
  type TeamMembership,
} from "./team-access";

const organizationSelect = {
  id: true,
  name: true,
  shortName: true,
  color: true,
  logoUrl: true,
  discordRoleId: true,
} as const;

type MembershipBase = {
  isAdmin: boolean;
  discordId: string | null;
  driverOrganizationIds: Set<number>;
  principalOrganizationIds: Set<number>;
};

const loadMembershipBase = cache(async (userId: number, isAdmin: boolean): Promise<MembershipBase> => {
  const user = await getPrismaClient().user.findUnique({
    where: { id: userId },
    select: {
      discordId: true,
      driver: {
        select: {
          active: true,
          team: { select: { organizationId: true } },
          seasonAssignments: {
            where: { active: true, organizationId: { not: null } },
            select: { organizationId: true },
          },
        },
      },
      organizationSeasons: { select: { organizationId: true } },
      coPrincipalSeasons: { select: { organizationId: true } },
      principalTeams: { select: { organizationId: true } },
    },
  });
  const driverOrganizationIds = new Set<number>();
  if (user?.driver?.active) {
    if (user.driver.team?.organizationId) {
      driverOrganizationIds.add(user.driver.team.organizationId);
    }
    for (const assignment of user.driver.seasonAssignments) {
      if (assignment.organizationId) driverOrganizationIds.add(assignment.organizationId);
    }
  }
  const principalOrganizationIds = new Set<number>([
    ...(user?.organizationSeasons ?? []).map(({ organizationId }) => organizationId),
    ...(user?.coPrincipalSeasons ?? []).map(({ organizationId }) => organizationId),
    ...(user?.principalTeams ?? []).flatMap(({ organizationId }) =>
      organizationId ? [organizationId] : [],
    ),
  ]);
  return {
    isAdmin,
    discordId: user?.discordId ?? null,
    driverOrganizationIds,
    principalOrganizationIds,
  };
});

async function membershipFor(
  user: AuthenticatedUser,
  needsDiscordRoles: boolean,
): Promise<TeamMembership> {
  const base = await loadMembershipBase(
    user.id,
    hasPermission(user.roles, Permission.ManageAdministration),
  );
  return {
    ...base,
    discordRoleIds: needsDiscordRoles
      ? await getDiscordMemberRoleIds(base.discordId)
      : new Set<string>(),
  };
}

export type AccessibleTeam = {
  id: number;
  name: string;
  shortName: string;
  color: string;
  logoUrl: string | null;
  discordRoleId: string | null;
  reason: TeamAccessReason;
};

export type TeamChannel = { id: number; name: string; shortName: string; color: string };

/**
 * Team channels for the navigation – one per team. Team members only get their own team,
 * owners and admins get every team. Uses app data only (no Discord API) so navigation stays fast.
 */
export const getTeamChannels = cache(async (user: AuthenticatedUser): Promise<{ seeAll: boolean; channels: TeamChannel[] }> => {
  const seeAll = hasPermission(user.roles, Permission.ManageAdministration);
  const base = await loadMembershipBase(user.id, seeAll);
  const ownIds = [...new Set([...base.driverOrganizationIds, ...base.principalOrganizationIds])];
  if (!seeAll && ownIds.length === 0) return { seeAll, channels: [] };
  const channels = await getPrismaClient().teamOrganization.findMany({
    where: { active: true, archivedAt: null, ...(seeAll ? {} : { id: { in: ownIds } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, shortName: true, color: true },
  });
  return { seeAll, channels };
});

export async function getAccessibleTeams(user: AuthenticatedUser): Promise<AccessibleTeam[]> {
  const organizations = await getPrismaClient().teamOrganization.findMany({
    where: { active: true, archivedAt: null },
    orderBy: { name: "asc" },
    select: organizationSelect,
  });
  const membership = await membershipFor(
    user,
    organizations.some((organization) => organization.discordRoleId),
  );
  return organizations.flatMap((organization) => {
    const reason = teamAccessReason(membership, organization);
    return reason ? [{ ...organization, reason }] : [];
  });
}

/** Loads the team or answers 404 – outsiders never learn that the area exists. */
export async function requireTeamAccess(user: AuthenticatedUser, organizationId: number) {
  const organization = await getPrismaClient().teamOrganization.findFirst({
    where: { id: organizationId, active: true, archivedAt: null },
    select: organizationSelect,
  });
  if (!organization) notFound();
  const membership = await membershipFor(user, Boolean(organization.discordRoleId));
  const reason = teamAccessReason(membership, organization);
  if (!reason) notFound();
  return { organization, reason, isAdmin: membership.isAdmin };
}

/** Same check for API routes and server actions (no 404 rendering). */
export async function hasTeamAccess(user: AuthenticatedUser, organizationId: number): Promise<boolean> {
  const organization = await getPrismaClient().teamOrganization.findFirst({
    where: { id: organizationId, active: true, archivedAt: null },
    select: { id: true, discordRoleId: true },
  });
  if (!organization) return false;
  const membership = await membershipFor(user, Boolean(organization.discordRoleId));
  return teamAccessReason(membership, organization) !== null;
}

export async function getSetupTracks() {
  return getPrismaClient().track.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, countryCode: true },
  });
}

export async function getTeamSetupList(organizationId: number, trackId?: number) {
  const setups = await getPrismaClient().teamSetup.findMany({
    where: { organizationId, ...(trackId ? { trackId } : {}) },
    orderBy: [{ track: { name: "asc" } }, { updatedAt: "desc" }],
    select: {
      id: true,
      title: true,
      sessionType: true,
      conditions: true,
      values: true,
      notes: true,
      imagePaths: true,
      videoLinks: true,
      updatedAt: true,
      track: { select: { id: true, name: true, countryCode: true } },
      updatedBy: { select: { displayName: true } },
      createdBy: { select: { displayName: true } },
    },
  });
  return setups.map((setup) => ({
    ...setup,
    valueCount: Object.keys(storedSetupValues(setup.values)).length,
    videoCount: storedVideoLinks(setup.videoLinks).length,
    imageCount: setup.imagePaths.length,
    hasNotes: Boolean(setup.notes?.trim()),
    updatedAt: setup.updatedAt.toISOString(),
  }));
}

export async function getTeamSetup(organizationId: number, setupId: number) {
  const setup = await getPrismaClient().teamSetup.findFirst({
    where: { id: setupId, organizationId },
    select: {
      id: true,
      trackId: true,
      title: true,
      sessionType: true,
      conditions: true,
      values: true,
      notes: true,
      imagePaths: true,
      videoLinks: true,
      createdAt: true,
      updatedAt: true,
      track: { select: { id: true, name: true, countryCode: true } },
      updatedBy: { select: { displayName: true } },
      createdBy: { select: { displayName: true } },
    },
  });
  if (!setup) notFound();
  const imageUrls = await signedSetupImageUrls(setup.imagePaths);
  return {
    ...setup,
    values: storedSetupValues(setup.values),
    videoLinks: storedVideoLinks(setup.videoLinks),
    images: setup.imagePaths.map((path, index) => ({ path, url: imageUrls[index] ?? null })),
    createdAt: setup.createdAt.toISOString(),
    updatedAt: setup.updatedAt.toISOString(),
  };
}
