import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { writeSystemAudit } from "@/lib/audit/system";
import { recalculateChampionship } from "@/lib/championship/recalculation";
import { getPrismaClient } from "@/lib/db/prisma";
import { reconcileDriverCareerStats } from "@/lib/drivers/career-stats";
import { logger } from "@/lib/observability/logger";

export class DriverMergeError extends Error {}

export type DriverMergeSummary = {
  movedResults: number;
  movedStandings: number;
  movedAssignments: number;
  movedArchiveResults: number;
  championships: number;
};

type Tx = Prisma.TransactionClient;

/** Ids of rows the source owns whose key already exists for the target (these would clash). */
async function clashing<T extends Record<string, unknown>>(
  sourceRows: T[],
  targetRows: T[],
  key: keyof T,
): Promise<{ clash: T[]; move: T[] }> {
  const taken = new Set(targetRows.map((row) => row[key]));
  return { clash: sourceRows.filter((row) => taken.has(row[key])), move: sourceRows.filter((row) => !taken.has(row[key])) };
}

/**
 * Merges a duplicate driver (`sourceId`) into the real one (`targetId`): every
 * result, standing, season assignment, attendance, penalty, finance and archive
 * entry moves over, the duplicate is deleted and the affected championships are
 * recalculated (without Discord posts). Where both drivers have an entry for the
 * same thing (same season, same championship …) the target's entry is kept.
 * Two results in the same session cannot both be kept: then nothing happens.
 */
export async function mergeDrivers(input: { sourceId: number; targetId: number; actorId: number }): Promise<DriverMergeSummary> {
  const { sourceId, targetId, actorId } = input;
  if (sourceId === targetId) throw new DriverMergeError("Ein Fahrer kann nicht mit sich selbst zusammengeführt werden.");
  const prisma = getPrismaClient();

  const result = await prisma.$transaction(async (tx: Tx) => {
    const [source, target] = await Promise.all([
      tx.driver.findUnique({ where: { id: sourceId } }),
      tx.driver.findUnique({ where: { id: targetId } }),
    ]);
    if (!source || !target) throw new DriverMergeError("Einer der beiden Fahrer wurde nicht gefunden.");

    // Results: both in one session would need a human decision.
    const [sourceResults, targetResults] = await Promise.all([
      tx.raceResult.findMany({ where: { driverId: sourceId }, select: { id: true, resultSessionId: true } }),
      tx.raceResult.findMany({ where: { driverId: targetId }, select: { id: true, resultSessionId: true } }),
    ]);
    const resultClash = await clashing(sourceResults, targetResults, "resultSessionId");
    if (resultClash.clash.length) {
      throw new DriverMergeError(`Beide Fahrer stehen in ${resultClash.clash.length} Ergebnis${resultClash.clash.length === 1 ? "" : "sen"} derselben Sitzung. Bitte zuerst eines der Ergebnisse korrigieren.`);
    }

    // Leagues/seasons whose championship must be recalculated afterwards.
    const sessions = await tx.raceResultSession.findMany({
      where: { results: { some: { driverId: { in: [sourceId, targetId] } } } },
      select: { leagueId: true, race: { select: { seasonId: true } } },
    });
    const standingsBefore = await tx.driverStanding.findMany({
      where: { driverId: sourceId },
      select: { championship: { select: { leagueId: true, seasonId: true } } },
    });
    const championships = new Map<string, { leagueId: number; seasonId: number }>();
    for (const session of sessions) championships.set(`${session.leagueId}:${session.race.seasonId}`, { leagueId: session.leagueId, seasonId: session.race.seasonId });
    for (const standing of standingsBefore) championships.set(`${standing.championship.leagueId}:${standing.championship.seasonId}`, standing.championship);

    const moveResults = await tx.raceResult.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    await tx.raceResult.updateMany({ where: { expectedDriverId: sourceId }, data: { expectedDriverId: targetId } });

    // Season assignments: keep the target's where both have one for the same season.
    const assignments = await clashing(
      await tx.driverSeasonAssignment.findMany({ where: { driverId: sourceId }, select: { id: true, seasonId: true } }),
      await tx.driverSeasonAssignment.findMany({ where: { driverId: targetId }, select: { id: true, seasonId: true } }),
      "seasonId",
    );
    if (assignments.clash.length) await tx.driverSeasonAssignment.deleteMany({ where: { id: { in: assignments.clash.map((row) => row.id) } } });
    const moveAssignments = await tx.driverSeasonAssignment.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });

    // Standings are recalculated below; clashing rows of the duplicate just go.
    const standings = await clashing(
      await tx.driverStanding.findMany({ where: { driverId: sourceId }, select: { id: true, championshipId: true } }),
      await tx.driverStanding.findMany({ where: { driverId: targetId }, select: { id: true, championshipId: true } }),
      "championshipId",
    );
    if (standings.clash.length) await tx.driverStanding.deleteMany({ where: { id: { in: standings.clash.map((row) => row.id) } } });
    const moveStandings = await tx.driverStanding.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });

    // Attendance (sign-ups) per race.
    const attendance = await clashing(
      await tx.raceAttendance.findMany({ where: { driverId: sourceId }, select: { id: true, raceId: true } }),
      await tx.raceAttendance.findMany({ where: { driverId: targetId }, select: { id: true, raceId: true } }),
      "raceId",
    );
    if (attendance.clash.length) await tx.raceAttendance.deleteMany({ where: { id: { in: attendance.clash.map((row) => row.id) } } });
    await tx.raceAttendance.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    const substitute = await clashing(
      await tx.raceAttendance.findMany({ where: { substituteDriverId: sourceId }, select: { id: true, raceId: true } }),
      await tx.raceAttendance.findMany({ where: { substituteDriverId: targetId }, select: { id: true, raceId: true } }),
      "raceId",
    );
    if (substitute.clash.length) await tx.raceAttendance.updateMany({ where: { id: { in: substitute.clash.map((row) => row.id) } }, data: { substituteDriverId: null } });
    await tx.raceAttendance.updateMany({ where: { substituteDriverId: sourceId }, data: { substituteDriverId: targetId } });

    // FIA tickets and Wrapped releases have one row per driver and ticket/season.
    const tickets = await clashing(
      await tx.fiaTicketDriver.findMany({ where: { driverId: sourceId }, select: { id: true, ticketId: true } }),
      await tx.fiaTicketDriver.findMany({ where: { driverId: targetId }, select: { id: true, ticketId: true } }),
      "ticketId",
    );
    if (tickets.clash.length) await tx.fiaTicketDriver.deleteMany({ where: { id: { in: tickets.clash.map((row) => row.id) } } });
    await tx.fiaTicketDriver.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    const wrapped = await clashing(
      await tx.wrappedRelease.findMany({ where: { driverId: sourceId }, select: { id: true, seasonKey: true } }),
      await tx.wrappedRelease.findMany({ where: { driverId: targetId }, select: { id: true, seasonKey: true } }),
      "seasonKey",
    );
    if (wrapped.clash.length) await tx.wrappedRelease.deleteMany({ where: { id: { in: wrapped.clash.map((row) => row.id) } } });
    await tx.wrappedRelease.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });

    // Everything else simply changes owner.
    await tx.attendanceAudit.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    await tx.championshipAdjustment.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    await tx.penaltyProposal.updateMany({ where: { affectedDriverId: sourceId }, data: { affectedDriverId: targetId } });
    await tx.decision.updateMany({ where: { affectedDriverId: sourceId }, data: { affectedDriverId: targetId } });
    await tx.teamFinanceTransaction.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    const moveArchive = await tx.archiveResult.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });
    await tx.driverCareerStatsAudit.updateMany({ where: { driverId: sourceId }, data: { driverId: targetId } });

    // Career stats: manual corrections of the duplicate are added to the target's.
    const [sourceCareer, targetCareer] = await Promise.all([
      tx.driverCareerStats.findUnique({ where: { driverId: sourceId } }),
      tx.driverCareerStats.findUnique({ where: { driverId: targetId } }),
    ]);
    if (sourceCareer && targetCareer) {
      await tx.driverCareerStats.update({
        where: { driverId: targetId },
        data: {
          manualRaceStartsAdjustment: { increment: sourceCareer.manualRaceStartsAdjustment },
          manualWinsAdjustment: { increment: sourceCareer.manualWinsAdjustment },
          manualPodiumsAdjustment: { increment: sourceCareer.manualPodiumsAdjustment },
          manualPolesAdjustment: { increment: sourceCareer.manualPolesAdjustment },
          manualFastestLapsAdjustment: { increment: sourceCareer.manualFastestLapsAdjustment },
          manualPointsAdjustment: { increment: sourceCareer.manualPointsAdjustment },
          manualFirstGrandPrix: targetCareer.manualFirstGrandPrix ?? sourceCareer.manualFirstGrandPrix,
        },
      });
      await tx.driverCareerStats.delete({ where: { driverId: sourceId } });
    } else if (sourceCareer) {
      await tx.driverCareerStats.update({ where: { driverId: sourceId }, data: { driverId: targetId } });
    }

    // Profile: the target keeps its own values, gaps are filled from the duplicate.
    if (source.userId) await tx.driver.update({ where: { id: sourceId }, data: { userId: null } });
    await tx.driver.update({
      where: { id: targetId },
      data: {
        userId: target.userId ?? source.userId,
        imageUrl: target.imageUrl ?? source.imageUrl,
        resultGraphicImageUrl: target.resultGraphicImageUrl ?? source.resultGraphicImageUrl,
        eaName: target.eaName ?? source.eaName,
        twitchLogin: target.twitchLogin ?? source.twitchLogin,
        twitchVerifiedAt: target.twitchLogin ? target.twitchVerifiedAt : source.twitchVerifiedAt,
        marketValueEuro: target.marketValueEuro ?? source.marketValueEuro,
      },
    });
    await tx.driver.delete({ where: { id: sourceId } });

    await writeSystemAudit(tx, {
      actorId,
      action: "DRIVER_MERGED",
      entityType: "Driver",
      entityId: targetId,
      metadata: {
        mergedDriverId: sourceId,
        mergedDriverName: source.name,
        mergedDriverNumber: source.number,
        movedResults: moveResults.count,
        movedStandings: moveStandings.count,
        movedAssignments: moveAssignments.count,
        movedArchiveResults: moveArchive.count,
      },
    });

    return {
      championships: [...championships.values()],
      summary: {
        movedResults: moveResults.count,
        movedStandings: moveStandings.count,
        movedAssignments: moveAssignments.count,
        movedArchiveResults: moveArchive.count,
        championships: championships.size,
      },
    };
  }, { timeout: 60_000, maxWait: 10_000 });

  // Points tables are rebuilt from the (now merged) results – no Discord posts.
  for (const { leagueId, seasonId } of result.championships) {
    try {
      await prisma.$transaction((tx) => recalculateChampionship(tx, leagueId, seasonId, actorId, { discordDelivery: false }), { timeout: 60_000 });
    } catch (error: unknown) {
      logger.error("Championship recalculation after driver merge failed", error, { leagueId, seasonId, targetId });
    }
  }
  try {
    await reconcileDriverCareerStats(targetId);
  } catch (error: unknown) {
    logger.error("Career stat reconciliation after driver merge failed", error, { targetId });
  }
  return result.summary;
}
