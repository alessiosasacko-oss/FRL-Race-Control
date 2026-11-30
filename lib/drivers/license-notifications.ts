import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { NotificationPriority, NotificationType } from "@/domain";
import { createNotifications } from "@/lib/notifications/service";
import {
  crossedLicenseThreshold,
  licenseNotificationText,
  QUALIFYING_BAN_POINTS,
  RACE_BAN_POINTS,
} from "./license-points";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

/**
 * Informs the driver and the team principal once a penalty point limit is
 * reached (warning at 4 and 8, qualifying ban at 6, race ban at 10).
 * Each limit is announced only once per driver and season.
 */
export async function notifyLicenseThresholds(
  database: DatabaseClient,
  input: {
    seasonId: number;
    before: ReadonlyMap<number, number>;
    after: ReadonlyMap<number, number>;
  },
): Promise<void> {
  const crossings = [...input.after.entries()].flatMap(([driverId, points]) => {
    const threshold = crossedLicenseThreshold(input.before.get(driverId) ?? 0, points);
    return threshold ? [{ driverId, points, threshold }] : [];
  });
  if (crossings.length === 0) return;

  const drivers = await database.driver.findMany({
    where: { id: { in: crossings.map(({ driverId }) => driverId) } },
    select: {
      id: true,
      name: true,
      userId: true,
      team: { select: { principalUserId: true, organizationId: true } },
      seasonAssignments: {
        where: { seasonId: input.seasonId, active: true },
        select: { organizationId: true },
      },
    },
  });
  const organizationIds = [
    ...new Set(
      drivers.flatMap((driver) => [
        ...driver.seasonAssignments.flatMap(({ organizationId }) => (organizationId ? [organizationId] : [])),
        ...(driver.team?.organizationId ? [driver.team.organizationId] : []),
      ]),
    ),
  ];
  const principals = organizationIds.length
    ? await database.teamOrganizationSeason.findMany({
        where: { seasonId: input.seasonId, organizationId: { in: organizationIds }, OR: [{ principalUserId: { not: null } }, { coPrincipalUserId: { not: null } }] },
        select: { organizationId: true, principalUserId: true, coPrincipalUserId: true },
      })
    : [];

  for (const crossing of crossings) {
    const driver = drivers.find((candidate) => candidate.id === crossing.driverId);
    if (!driver) continue;
    const driverOrganizations = new Set([
      ...driver.seasonAssignments.flatMap(({ organizationId }) => (organizationId ? [organizationId] : [])),
      ...(driver.team?.organizationId ? [driver.team.organizationId] : []),
    ]);
    const principalIds = [
      ...new Set([
        ...principals
          .filter(({ organizationId }) => driverOrganizations.has(organizationId))
          .flatMap(({ principalUserId, coPrincipalUserId }) => [principalUserId, coPrincipalUserId].filter((id): id is number => id !== null)),
        ...(driver.team?.principalUserId ? [driver.team.principalUserId] : []),
      ]),
    ].filter((userId) => userId !== driver.userId);

    const type =
      crossing.threshold === RACE_BAN_POINTS
        ? NotificationType.RaceBan
        : crossing.threshold === QUALIFYING_BAN_POINTS
          ? NotificationType.QualifyingBan
          : NotificationType.Penalty;
    const priority =
      crossing.threshold === RACE_BAN_POINTS
        ? NotificationPriority.Urgent
        : NotificationPriority.High;

    for (const audience of ["DRIVER", "PRINCIPAL"] as const) {
      const recipients = audience === "DRIVER" ? (driver.userId ? [driver.userId] : []) : principalIds;
      if (recipients.length === 0) continue;
      const text = licenseNotificationText({
        threshold: crossing.threshold,
        points: crossing.points,
        driverName: driver.name,
        audience,
      });
      await createNotifications(database, recipients, {
        type,
        priority,
        title: text.title,
        message: text.message,
        href: `/drivers/${driver.id}`,
        relatedEntity: { type: "Driver", id: driver.id },
        dedupeKey: `license-points:${input.seasonId}:${driver.id}:${crossing.threshold}:${audience}`,
      });
    }
  }
}
