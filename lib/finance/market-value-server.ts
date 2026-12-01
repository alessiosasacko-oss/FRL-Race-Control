import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";

export async function getMarketValueData() {
  const prisma = getPrismaClient();
  const [leagues, drivers] = await Promise.all([
    prisma.league.findMany({
      where: { active: true },
      orderBy: [{ displayOrder: "asc" }, { code: "asc" }],
      select: { id: true, code: true, name: true, color: true, marketValueMinEuro: true, marketValueMaxEuro: true },
    }),
    prisma.driver.findMany({
      where: { active: true, leagueId: { not: null } },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, number: true, leagueId: true, marketValueEuro: true, team: { select: { name: true, organization: { select: { name: true } } } } },
    }),
  ]);
  return leagues.map((league) => ({
    id: league.id,
    code: league.code,
    name: league.name,
    color: league.color,
    minEuro: league.marketValueMinEuro?.toString() ?? null,
    maxEuro: league.marketValueMaxEuro?.toString() ?? null,
    drivers: drivers
      .filter((driver) => driver.leagueId === league.id)
      .map((driver) => ({
        id: driver.id,
        name: driver.name,
        number: driver.number,
        teamName: driver.team?.organization?.name ?? driver.team?.name ?? null,
        valueEuro: driver.marketValueEuro?.toString() ?? null,
      }))
      .sort((left, right) => (left.teamName ?? "~").localeCompare(right.teamName ?? "~", "de") || left.name.localeCompare(right.name, "de")),
  }));
}

/** Saves the range of one league and the market values of its drivers. Only drivers of this league are touched. */
export async function saveLeagueMarketValues(input: {
  leagueId: number;
  minEuro: bigint | null;
  maxEuro: bigint | null;
  values: Array<{ driverId: number; valueEuro: bigint | null }>;
  actorUserId: number;
}) {
  const prisma = getPrismaClient();
  return prisma.$transaction(async (transaction) => {
    const league = await transaction.league.findUnique({ where: { id: input.leagueId }, select: { id: true, code: true } });
    if (!league) throw new Error("LEAGUE_NOT_FOUND");
    const drivers = await transaction.driver.findMany({
      where: { leagueId: input.leagueId, id: { in: input.values.map((value) => value.driverId) } },
      select: { id: true, marketValueEuro: true },
    });
    const current = new Map(drivers.map((driver) => [driver.id, driver.marketValueEuro]));
    await transaction.league.update({ where: { id: league.id }, data: { marketValueMinEuro: input.minEuro, marketValueMaxEuro: input.maxEuro } });
    let changed = 0;
    for (const value of input.values) {
      if (!current.has(value.driverId)) continue;
      if ((current.get(value.driverId) ?? null) === value.valueEuro) continue;
      await transaction.driver.update({ where: { id: value.driverId }, data: { marketValueEuro: value.valueEuro } });
      changed += 1;
    }
    await transaction.systemAuditLog.create({
      data: {
        actorId: input.actorUserId,
        action: "DRIVER_MARKET_VALUES_UPDATED",
        entityType: "League",
        entityId: league.id,
        metadata: { minEuro: input.minEuro?.toString() ?? null, maxEuro: input.maxEuro?.toString() ?? null, changedDrivers: changed },
      },
    });
    return { leagueCode: league.code, changed };
  });
}
