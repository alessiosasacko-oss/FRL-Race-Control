import "server-only";

import { DriverLineupStatus } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { ensureInternalTeamSlot } from "@/lib/master-data/internal-team-slots";
import { displayName, driverKey, teamKey } from "./rlt-reading";

/**
 * Season line-up from the standings graphics: who drove which car (team) and who was a
 * reserve driver (EF). Drivers are resolved among those with results in that season and league.
 */

export type LineupEntry = { league: string; driver: string; team: string | null; ef: boolean };

export type LineupReport = { assigned: number; primary: number; reserve: number; missing: string[]; unknownTeams: string[] };

export async function importSeasonLineup(seasonId: number, entries: LineupEntry[]): Promise<LineupReport> {
  const prisma = getPrismaClient();
  const season = await prisma.season.findUnique({ where: { id: seasonId }, select: { id: true, isCurrent: true } });
  if (!season) throw new Error("Saison nicht gefunden.");
  const [leagues, organizations] = await Promise.all([
    prisma.league.findMany({ select: { id: true, code: true } }),
    prisma.teamOrganization.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }),
  ]);
  const orgByKey = new Map<string, number>();
  for (const organization of organizations) {
    const key = teamKey(organization.name);
    if (key && !orgByKey.has(key)) orgByKey.set(key, organization.id);
  }

  const report: LineupReport = { assigned: 0, primary: 0, reserve: 0, missing: [], unknownTeams: [] };
  const driversByLeague = new Map<number, Map<string, number>>();
  const driversIn = async (leagueId: number) => {
    const cached = driversByLeague.get(leagueId);
    if (cached) return cached;
    const drivers = await prisma.driver.findMany({
      where: { raceResults: { some: { resultSession: { leagueId, race: { seasonId } } } } },
      select: { id: true, name: true, eaName: true, userId: true, user: { select: { discordUsername: true, discordGlobalName: true } } },
      orderBy: { id: "asc" },
    });
    const map = new Map<string, number>();
    for (const driver of [...drivers].sort((a, b) => Number(Boolean(b.userId)) - Number(Boolean(a.userId)))) {
      for (const name of [driver.name, driver.eaName, driver.user?.discordGlobalName, driver.user?.discordUsername]) {
        const key = name ? driverKey(name) : "";
        if (key && !map.has(key)) map.set(key, driver.id);
      }
    }
    driversByLeague.set(leagueId, map);
    return map;
  };

  for (const entry of entries) {
    const league = leagues.find((item) => item.code === entry.league);
    if (!league) {
      report.missing.push(`${entry.league}: ${entry.driver}`);
      continue;
    }
    const driverId = (await driversIn(league.id)).get(driverKey(displayName(entry.driver)));
    if (!driverId) {
      report.missing.push(`${entry.league}: ${entry.driver}`);
      continue;
    }
    const orgKey = !entry.ef && entry.team ? teamKey(entry.team) : null;
    const organizationId = orgKey ? orgByKey.get(orgKey) ?? null : null;
    if (!entry.ef && entry.team && !organizationId) report.unknownTeams.push(`${entry.league}: ${entry.team}`);
    const lineupStatus = entry.ef || !organizationId ? DriverLineupStatus.SUBSTITUTE : DriverLineupStatus.PRIMARY;
    await prisma.$transaction(async (transaction) => {
      const slot = organizationId ? await ensureInternalTeamSlot(transaction, { organizationId, seasonId, leagueId: league.id }) : null;
      await transaction.driverSeasonAssignment.upsert({
        where: { driverId_seasonId: { driverId, seasonId } },
        create: { driverId, seasonId, leagueId: league.id, organizationId, lineupStatus, active: true },
        update: { leagueId: league.id, organizationId, lineupStatus, active: true },
      });
      // The current season's line-up is also the driver's current team / league.
      if (season.isCurrent) {
        const driver = await transaction.driver.findUnique({ where: { id: driverId }, select: { number: true, leagueId: true } });
        // Keep the league when the driver's number is already taken there (numbers are unique per league).
        const numberTaken = driver && driver.leagueId !== league.id
          ? await transaction.driver.findFirst({ where: { leagueId: league.id, number: driver.number, id: { not: driverId } }, select: { id: true } })
          : null;
        await transaction.driver.update({ where: { id: driverId }, data: { teamId: slot?.id ?? null, ...(numberTaken ? {} : { leagueId: league.id }) } });
      }
    });
    report.assigned += 1;
    if (lineupStatus === DriverLineupStatus.PRIMARY) report.primary += 1;
    else report.reserve += 1;
  }
  return report;
}
