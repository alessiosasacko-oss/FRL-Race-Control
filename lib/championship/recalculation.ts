import "server-only";
import {
  ChampionshipAuditAction as PrismaAuditAction,
  PenaltyType as PrismaPenaltyType,
  type Prisma,
  type PrismaClient,
  ResultSession as PrismaResultSession,
} from "@/generated/prisma/client";
import {
  ChampionshipAdjustmentTarget,
  DiscordChannelPurpose,
  NotificationType,
  ResultSession,
  ResultStatus,
  WebhookEventType,
} from "@/domain";
import { enqueueDiscordDelivery } from "@/lib/discord/outbox";
import { recordWebhookEvent } from "@/lib/integrations/events";
import {
  calculateResultPoints,
  defaultPositionRows,
  scoringPositionKey,
} from "./scoring";
import {
  createNotifications,
  leagueUserIds,
} from "@/lib/notifications/service";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

type StandingAccumulator = {
  id: number;
  racePoints: number;
  sprintPoints: number;
  bonusPoints: number;
  adjustments: number;
  penaltyPoints: number;
  wins: number;
  podiums: number;
  polePositions: number;
  fastestLaps: number;
  starts: number;
  dnfs: number;
  dsqs: number;
  bestResult: number | null;
  substituteStarts: number;
  finishCounts: Map<number, number>;
  recentResults: number[];
};

function accumulator(id: number): StandingAccumulator {
  return {
    id,
    racePoints: 0,
    sprintPoints: 0,
    bonusPoints: 0,
    adjustments: 0,
    penaltyPoints: 0,
    wins: 0,
    podiums: 0,
    polePositions: 0,
    fastestLaps: 0,
    starts: 0,
    dnfs: 0,
    dsqs: 0,
    bestResult: null,
    substituteStarts: 0,
    finishCounts: new Map(),
    recentResults: [],
  };
}

function totalPoints(item: StandingAccumulator): number {
  return (
    item.racePoints +
    item.sprintPoints +
    item.bonusPoints +
    item.adjustments -
    item.penaltyPoints
  );
}

function compareStandings(
  left: StandingAccumulator,
  right: StandingAccumulator,
  maximumPosition: number,
): number {
  const byPoints = totalPoints(right) - totalPoints(left);
  if (byPoints !== 0) return byPoints;
  if (right.wins !== left.wins) return right.wins - left.wins;

  for (let position = 2; position <= maximumPosition; position += 1) {
    const difference =
      (right.finishCounts.get(position) ?? 0) -
      (left.finishCounts.get(position) ?? 0);
    if (difference !== 0) return difference;
  }

  const recentCount = Math.max(
    left.recentResults.length,
    right.recentResults.length,
  );
  for (let index = 1; index <= recentCount; index += 1) {
    const leftResult =
      left.recentResults.at(-index) ?? Number.MAX_SAFE_INTEGER;
    const rightResult =
      right.recentResults.at(-index) ?? Number.MAX_SAFE_INTEGER;
    if (leftResult !== rightResult) return leftResult - rightResult;
  }

  return left.id - right.id;
}

function resultStatus(value: string): ResultStatus {
  return value as ResultStatus;
}

function resultSession(value: string): ResultSession {
  return value as ResultSession;
}

type StoredResultPoints = {
  racePoints: number;
  bonusPoints: number;
  teamPoints: number;
  classifiedPercentage: number | null;
};

/** True when the stored points of a result row differ from the recalculated ones. */
export function resultPointsChanged(stored: StoredResultPoints, next: StoredResultPoints): boolean {
  const same = (a: number | null, b: number | null) =>
    a === null || b === null ? a === b : Math.abs(a - b) < 1e-9;
  return !(
    same(stored.racePoints, next.racePoints) &&
    same(stored.bonusPoints, next.bonusPoints) &&
    same(stored.teamPoints, next.teamPoints) &&
    same(stored.classifiedPercentage, next.classifiedPercentage)
  );
}

export async function ensureScoringConfiguration(
  database: DatabaseClient,
  leagueId: number,
  seasonId: number,
) {
  const existing = await database.scoringConfiguration.findUnique({
    where: { leagueId_seasonId: { leagueId, seasonId } },
    include: { positions: true },
  });

  if (existing) return existing;

  return database.scoringConfiguration.create({
    data: {
      leagueId,
      seasonId,
      fastestLapPoint: 0,
      fastestLapRequiresTopPosition: null,
      polePositionPoint: 0,
      dnfScoresPoints: false,
      retiredScoresPoints: false,
      minimumClassifiedPercentage: 90,
      teamPointsEnabled: true,
      substituteDriverPointsEnabled: true,
      deductPenaltyPoints: false,
      positions: {
        create: defaultPositionRows().map((position) => ({
          session: position.session as PrismaResultSession,
          position: position.position,
          points: position.points,
        })),
      },
    },
    include: { positions: true },
  });
}

export async function recalculateChampionship(
  database: DatabaseClient,
  leagueId: number,
  seasonId: number,
  actorId: number | null,
  options: { discordDelivery?: boolean } = {},
): Promise<void> {
  const scoring = await ensureScoringConfiguration(
    database,
    leagueId,
    seasonId,
  );
  const season = await database.season.findUnique({
    where: { id: seasonId },
    include: {
      championships: {
        where: { leagueId },
        take: 1,
        select: { id: true, updatedAt: true },
      },
      participatingLeagues: {
        where: { id: leagueId },
        include: {
          drivers: {
            where: {
              active: true,
              team: { seasonId },
            },
            select: { id: true },
          },
        },
      },
      teams: { where: { leagueId }, select: { id: true } },
      races: {
        orderBy: { round: "asc" },
        include: {
          resultSessions: {
            where: {
              leagueId,
              publicationStatus: "PUBLISHED",
            },
            include: {
              results: {
                orderBy: [{ position: "asc" }, { id: "asc" }],
              },
            },
          },
        },
      },
      championshipAdjustments: { where: { leagueId } },
      tickets: {
        where: {
          leagueId,
          decision: {
            is: {
              OR: [
                { penaltyType: PrismaPenaltyType.POINTS_DEDUCTION },
                {
                  penalties: {
                    some: {
                      penaltyType:
                        PrismaPenaltyType.POINTS_DEDUCTION,
                    },
                  },
                },
              ],
            },
          },
        },
        include: {
          decision: true,
          drivers: { select: { driverId: true } },
        },
      },
    },
  });

  if (!season || season.participatingLeagues.length === 0) {
    throw new Error("SEASON_NOT_FOUND");
  }
  const league = season.participatingLeagues[0];

  const championship =
    season.championships[0] ??
    (await database.championship.create({
      data: {
        leagueId,
        seasonId,
        name: `${season.name} Championship`,
      },
      select: { id: true, updatedAt: true },
    }));
  const positionPoints = new Map(
    scoring.positions.map((position) => [
      scoringPositionKey(
        resultSession(position.session),
        position.position,
      ),
      position.points,
    ]),
  );
  const drivers = new Map<number, StandingAccumulator>(
    league.drivers.map((driver) => [
      driver.id,
      accumulator(driver.id),
    ]),
  );
  const teams = new Map<number, StandingAccumulator>(
    season.teams.map((team) => [team.id, accumulator(team.id)]),
  );
  let maximumPosition = 1;

  for (const race of season.races) {
    for (const resultSessionRow of race.resultSessions) {
      const session = resultSession(resultSessionRow.session);
      if (session === ResultSession.Qualifying) continue;
      const teamRecentResults = new Map<number, number>();
      const sessionDistance = Math.max(
        0,
        ...resultSessionRow.results.map(
          (result) => result.lapsCompleted,
        ),
      );

      for (const result of resultSessionRow.results) {
        const resultPosition =
          result.finalPosition ?? result.position;
        const driver =
          drivers.get(result.driverId) ?? accumulator(result.driverId);
        const team =
          teams.get(result.representedTeamId) ??
          accumulator(result.representedTeamId);
        drivers.set(result.driverId, driver);
        teams.set(result.representedTeamId, team);

        const points = calculateResultPoints(
          {
            position: resultPosition,
            status: resultStatus(result.status),
            fastestLap: result.fastestLap,
            polePosition: result.polePosition,
            classifiedPercentage:
              sessionDistance > 0
                ? (result.lapsCompleted / sessionDistance) * 100
                : null,
            substitute: result.substitute,
          },
          session,
          scoring,
          positionPoints,
          race.doublePoints,
        );

        const nextPoints = {
          racePoints: points.driverBase,
          bonusPoints: points.driverBonus,
          teamPoints: points.teamBase + points.teamBonus,
          classifiedPercentage:
            sessionDistance > 0
              ? (result.lapsCompleted / sessionDistance) * 100
              : null,
        };
        // Only rows whose points changed are written – a full season would
        // otherwise mean hundreds of writes on every publication.
        if (resultPointsChanged(result, nextPoints)) {
          await database.raceResult.update({
            where: { id: result.id },
            data: nextPoints,
          });
        }

        if (session === ResultSession.Race) {
          driver.racePoints += points.driverBase;
          team.racePoints += points.teamBase;
        } else {
          driver.sprintPoints += points.driverBase;
          team.sprintPoints += points.teamBase;
        }
        driver.bonusPoints += points.driverBonus;
        team.bonusPoints += points.teamBonus;

        if (result.status !== ResultStatus.Dns) {
          driver.starts += 1;
        }
        if (
          result.status === ResultStatus.Dnf ||
          result.status === ResultStatus.Retired
        ) {
          driver.dnfs += 1;
        }
        if (result.status === ResultStatus.Dsq) driver.dsqs += 1;
        if (result.fastestLap) {
          driver.fastestLaps += 1;
          team.fastestLaps += 1;
        }
        if (result.polePosition) {
          driver.polePositions += 1;
          team.polePositions += 1;
        }
        if (result.substitute) driver.substituteStarts += 1;

        if (
          session === ResultSession.Race &&
          resultPosition !== null &&
          result.status !== ResultStatus.Dsq &&
          result.status !== ResultStatus.Dns
        ) {
          maximumPosition = Math.max(maximumPosition, resultPosition);
          driver.finishCounts.set(
            resultPosition,
            (driver.finishCounts.get(resultPosition) ?? 0) + 1,
          );
          team.finishCounts.set(
            resultPosition,
            (team.finishCounts.get(resultPosition) ?? 0) + 1,
          );
          driver.recentResults.push(resultPosition);
          teamRecentResults.set(
            team.id,
            Math.min(
              teamRecentResults.get(team.id) ??
                Number.MAX_SAFE_INTEGER,
              resultPosition,
            ),
          );
          driver.bestResult =
            driver.bestResult === null
              ? resultPosition
              : Math.min(driver.bestResult, resultPosition);
          if (resultPosition === 1) {
            driver.wins += 1;
            team.wins += 1;
          }
          if (resultPosition <= 3) {
            driver.podiums += 1;
            team.podiums += 1;
          }
        }
      }

      if (session === ResultSession.Race) {
        for (const [teamId, position] of teamRecentResults) {
          teams.get(teamId)?.recentResults.push(position);
        }
      }
    }
  }

  for (const adjustment of season.championshipAdjustments) {
    if (
      adjustment.target === ChampionshipAdjustmentTarget.Driver &&
      adjustment.driverId
    ) {
      const driver =
        drivers.get(adjustment.driverId) ??
        accumulator(adjustment.driverId);
      driver.adjustments += adjustment.points;
      drivers.set(adjustment.driverId, driver);
    }
    if (
      adjustment.target === ChampionshipAdjustmentTarget.Team &&
      adjustment.teamId
    ) {
      const team =
        teams.get(adjustment.teamId) ?? accumulator(adjustment.teamId);
      team.adjustments += adjustment.points;
      teams.set(adjustment.teamId, team);
    }
  }

  if (scoring.deductPenaltyPoints) {
    for (const ticket of season.tickets) {
      const deduction = Math.max(0, ticket.decision?.penaltyValue ?? 0);
      const affectedDriverId = ticket.decision?.affectedDriverId;
      const affectedDrivers = affectedDriverId
        ? ticket.drivers.filter(
            ({ driverId }) => driverId === affectedDriverId,
          )
        : ticket.drivers;
      for (const link of affectedDrivers) {
        const driver =
          drivers.get(link.driverId) ?? accumulator(link.driverId);
        driver.penaltyPoints += deduction;
        drivers.set(link.driverId, driver);
      }
    }
  }

  const driverRows = [...drivers.values()].sort((left, right) =>
    compareStandings(left, right, maximumPosition),
  );
  const teamRows = [...teams.values()].sort((left, right) =>
    compareStandings(left, right, maximumPosition),
  );

  await database.driverStanding.deleteMany({
    where: { championshipId: championship.id },
  });
  await database.teamStanding.deleteMany({
    where: { championshipId: championship.id },
  });

  if (driverRows.length > 0) {
    await database.driverStanding.createMany({
      data: driverRows.map((driver, index) => ({
        championshipId: championship.id,
        driverId: driver.id,
        position: index + 1,
        points: totalPoints(driver),
        racePoints: driver.racePoints,
        sprintPoints: driver.sprintPoints,
        bonusPoints: driver.bonusPoints,
        adjustments: driver.adjustments,
        wins: driver.wins,
        podiums: driver.podiums,
        polePositions: driver.polePositions,
        fastestLaps: driver.fastestLaps,
        starts: driver.starts,
        dnfs: driver.dnfs,
        dsqs: driver.dsqs,
        bestResult: driver.bestResult,
        substituteStarts: driver.substituteStarts,
        penaltyPoints: driver.penaltyPoints,
        tieBreak: {
          finishCounts: Object.fromEntries(driver.finishCounts),
          recentResults: driver.recentResults,
        },
      })),
    });
  }

  if (teamRows.length > 0) {
    await database.teamStanding.createMany({
      data: teamRows.map((team, index) => ({
        championshipId: championship.id,
        teamId: team.id,
        position: index + 1,
        points: totalPoints(team),
        racePoints: team.racePoints,
        sprintPoints: team.sprintPoints,
        bonusPoints: team.bonusPoints,
        adjustments: team.adjustments,
        wins: team.wins,
        podiums: team.podiums,
        polePositions: team.polePositions,
        fastestLaps: team.fastestLaps,
        tieBreak: {
          finishCounts: Object.fromEntries(team.finishCounts),
          recentResults: team.recentResults,
        },
      })),
    });
  }

  await database.championshipAudit.create({
    data: {
      leagueId,
      seasonId,
      actorId,
      action: PrismaAuditAction.CHAMPIONSHIP_RECALCULATED,
      entityType: "Championship",
      entityId: championship.id,
      newState: {
        driverCount: driverRows.length,
        teamCount: teamRows.length,
      },
    },
  });

  const recipients = await leagueUserIds(database, leagueId);
  await createNotifications(database, recipients, {
    type: NotificationType.ChampionshipUpdated,
    title: `${season.name}: Meisterschaft aktualisiert`,
    message:
      "Die Fahrer- und Teamwertung wurde anhand der aktuellen Ergebnisse neu berechnet.",
    href: `/championship?leagueId=${leagueId}&seasonId=${season.id}`,
    relatedEntity: { type: "Season", id: season.id },
    dedupeKey: `championship-updated:${leagueId}:${season.id}:${championship.updatedAt?.getTime?.() ?? Date.now()}`,
  }, { allowDiscord: options.discordDelivery !== false });

  const [driverTop, teamTop] = await Promise.all([
    database.driverStanding.findMany({
      where: { championshipId: championship.id },
      orderBy: { position: "asc" },
      take: 5,
      include: { driver: { select: { name: true } } },
    }),
    database.teamStanding.findMany({
      where: { championshipId: championship.id },
      orderBy: { position: "asc" },
      take: 5,
      include: {
        team: {
          select: {
            name: true,
            organization: { select: { name: true } },
          },
        },
      },
    }),
  ]);
  const href = `/championship?leagueId=${leagueId}&seasonId=${season.id}`;
  if (options.discordDelivery !== false) await enqueueDiscordDelivery(database, {
    purpose: DiscordChannelPurpose.DriverStandings,
    leagueId,
    payload: {
      title: `${season.name}: Fahrerwertung`,
      description: "Aktueller Stand nach der Neuberechnung.",
      href,
      league: league.name,
      season: season.name,
      fields: driverTop.map((standing) => ({
        name: `${standing.position}. ${standing.driver.name}`,
        value: `${standing.points} Punkte`,
        inline: false,
      })),
    },
    dedupeKey: `driver-standings:${leagueId}:${season.id}:${championship.updatedAt.getTime()}`,
  });
  if (options.discordDelivery !== false) await enqueueDiscordDelivery(database, {
    purpose: DiscordChannelPurpose.TeamStandings,
    leagueId,
    payload: {
      title: `${season.name}: TCWM / Team-WM`,
      description: "Aktueller Stand der TCWM nach der Neuberechnung.",
      href,
      league: league.name,
      season: season.name,
      fields: teamTop.map((standing) => ({
        name: `${standing.position}. ${standing.team.organization?.name ?? standing.team.name}`,
        value: `${standing.points} Punkte`,
        inline: false,
      })),
    },
    dedupeKey: `team-standings:${leagueId}:${season.id}:${championship.updatedAt.getTime()}`,
  });
  await recordWebhookEvent(database, {
    type: WebhookEventType.ChampionshipRecalculated,
    source: "championship-recalculation",
    dedupeKey: `championship-recalculated:${leagueId}:${season.id}:${championship.updatedAt.getTime()}`,
    payload: {
      championshipId: championship.id,
      seasonId: season.id,
      leagueId,
      driverCount: driverRows.length,
      teamCount: teamRows.length,
    },
  });
}
