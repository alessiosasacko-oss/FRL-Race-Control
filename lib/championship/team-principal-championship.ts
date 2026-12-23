import "server-only";

import {
  ChampionshipAuditAction,
  GlobalWeekendStatus,
  type Prisma,
  type PrismaClient,
  RaceSession,
  ResultPublicationStatus,
  ResultSession,
} from "@/generated/prisma/client";
import {
  NotificationPriority,
  NotificationType,
  ResultSession as DomainResultSession,
} from "@/domain";
import { getPrismaClient } from "@/lib/db/prisma";
import { createNotifications } from "@/lib/notifications/service";
import {
  aggregateGlobalContributions,
  applyGlobalJokers,
  countedLeagueCount,
  globalWeekendBlockReason,
  isGlobalWeekendComplete,
  rankGlobalStandings,
  type GlobalWeekendBlockReason,
} from "./team-principal-policy";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

const blockReasonLabels: Record<GlobalWeekendBlockReason, string> = {
  NO_ACTIVE_LEAGUES: "Keine aktiven Liga-Zeitpläne vorhanden.",
  RESULTS_INCOMPLETE: "Noch kein Rennergebnis veröffentlicht.",
  TEAM_ORGANIZATION_MISSING:
    "Mindestens ein Ergebnis-Team besitzt keine globale Organisation.",
};

function requiredResultSessions(
  sessions: readonly RaceSession[],
): ResultSession[] {
  const required = sessions.flatMap((session) => {
    if (session === RaceSession.QUALIFYING) {
      return [ResultSession.QUALIFYING];
    }
    if (session === RaceSession.SPRINT) return [ResultSession.SPRINT];
    if (session === RaceSession.RACE) return [ResultSession.RACE];
    return [];
  });
  return required.length > 0
    ? [...new Set(required)]
    : [ResultSession.RACE];
}

function normalizedContributionKey(input: {
  organizationId: number;
  leagueId: number;
  racePoints: number;
  sprintPoints: number;
  points: number;
}): string {
  return [
    input.organizationId,
    input.leagueId,
    input.racePoints,
    input.sprintPoints,
    input.points,
  ].join(":");
}

export async function rebuildGlobalTeamPrincipalStandings(
  database: DatabaseClient,
  seasonId: number,
  actorId?: number,
): Promise<void> {
  const [jokers, adjustments] = await Promise.all([
    database.globalTeamJoker.findMany({
      where: { race: { seasonId } },
      select: { raceId: true, organizationId: true },
    }),
    database.globalTeamAdjustment.findMany({
      where: { seasonId },
      select: { organizationId: true, points: true, organization: { select: { name: true } } },
    }),
  ]);
  const counted = await database.globalTeamContribution.findMany({
    where: {
      race: {
        seasonId,
        globalWeekend: { is: { status: GlobalWeekendStatus.FINALIZED } },
      },
    },
    select: {
      raceId: true,
      leagueId: true,
      organizationId: true,
      racePoints: true,
      sprintPoints: true,
      points: true,
      organization: { select: { name: true } },
    },
  });
  const contributions = applyGlobalJokers(counted, jokers);
  const byOrganization = new Map<
    number,
    {
      organizationId: number;
      organizationName: string;
      racePoints: number;
      sprintPoints: number;
      points: number;
      leagueIds: Set<number>;
      raceIds: Set<number>;
    }
  >();
  for (const contribution of contributions) {
    const standing = byOrganization.get(contribution.organizationId) ?? {
      organizationId: contribution.organizationId,
      organizationName: contribution.organization.name,
      racePoints: 0,
      sprintPoints: 0,
      points: 0,
      leagueIds: new Set<number>(),
      raceIds: new Set<number>(),
    };
    standing.racePoints += contribution.racePoints;
    standing.sprintPoints += contribution.sprintPoints;
    standing.points += contribution.points;
    standing.leagueIds.add(contribution.leagueId);
    standing.raceIds.add(contribution.raceId);
    byOrganization.set(contribution.organizationId, standing);
  }
  // Punktabzüge / Korrekturen: only change the total, not race/sprint points.
  for (const adjustment of adjustments) {
    const standing = byOrganization.get(adjustment.organizationId) ?? {
      organizationId: adjustment.organizationId,
      organizationName: adjustment.organization.name,
      racePoints: 0,
      sprintPoints: 0,
      points: 0,
      leagueIds: new Set<number>(),
      raceIds: new Set<number>(),
    };
    standing.points += adjustment.points;
    byOrganization.set(adjustment.organizationId, standing);
  }
  const ranked = rankGlobalStandings([...byOrganization.values()]);

  await database.globalTeamStanding.deleteMany({ where: { seasonId } });
  if (ranked.length > 0) {
    await database.globalTeamStanding.createMany({
      data: ranked.map((standing) => ({
        seasonId,
        organizationId: standing.organizationId,
        position: standing.position,
        points: standing.points,
        racePoints: standing.racePoints,
        sprintPoints: standing.sprintPoints,
        leagueCount: standing.leagueIds.size,
        finalizedWeekendCount: standing.raceIds.size,
      })),
    });
  }
  await database.championshipAudit.create({
    data: {
      seasonId,
      actorId,
      action: ChampionshipAuditAction.GLOBAL_STANDINGS_REBUILT,
      entityType: "GlobalTeamStanding",
      entityId: seasonId,
      newState: {
        organizationCount: ranked.length,
        contributionCount: contributions.length,
      },
    },
  });
}

export async function synchronizeGlobalTeamPrincipalChampionship(
  database: DatabaseClient,
  raceId: number,
  actorId?: number,
  options: { notify?: boolean } = {},
): Promise<GlobalWeekendStatus> {
  const race = await database.race.findUnique({
    where: { id: raceId },
    select: {
      id: true,
      seasonId: true,
      sessions: true,
      leagueSchedules: {
        where: { league: { active: true } },
        select: { leagueId: true },
      },
      resultSessions: {
        select: {
          leagueId: true,
          session: true,
          publicationStatus: true,
          results: {
            select: {
              driverId: true,
              teamPoints: true,
              representedTeamId: true,
              representedTeam: { select: { organizationId: true } },
            },
          },
        },
      },
      globalWeekend: {
        select: {
          id: true,
          status: true,
          reason: true,
          version: true,
        },
      },
      globalTeamContributions: {
        select: {
          organizationId: true,
          leagueId: true,
          racePoints: true,
          sprintPoints: true,
          points: true,
        },
      },
    },
  });
  if (!race) throw new Error("RACE_NOT_FOUND");

  const activeLeagueIds = [
    ...new Set(race.leagueSchedules.map(({ leagueId }) => leagueId)),
  ];
  const requiredSessions = requiredResultSessions(race.sessions);
  const publishedSessionKeys = new Set(
    race.resultSessions
      .filter(
        ({ publicationStatus }) =>
          publicationStatus === ResultPublicationStatus.PUBLISHED,
      )
      .map(({ leagueId, session }) => `${leagueId}:${session}`),
  );
  const publishedPointSessions = race.resultSessions.filter(
    (session) =>
      session.publicationStatus === ResultPublicationStatus.PUBLISHED &&
      (session.session === ResultSession.RACE ||
        session.session === ResultSession.SPRINT),
  );
  const unmappedTeamIds = [
    ...new Set(
      publishedPointSessions.flatMap((session) =>
        session.results.flatMap((result) =>
          result.representedTeam.organizationId === null
            ? [result.representedTeamId]
            : [],
        ),
      ),
    ),
  ];
  const blockReason = globalWeekendBlockReason({
    activeLeagueIds,
    requiredSessions: requiredSessions as DomainResultSession[],
    publishedSessionKeys,
    unmappedTeamIds,
  });

  if (blockReason) {
    const nextStatus =
      race.globalWeekend?.status === GlobalWeekendStatus.FINALIZED
        ? GlobalWeekendStatus.INVALIDATED
        : race.globalWeekend?.status === GlobalWeekendStatus.INVALIDATED
          ? GlobalWeekendStatus.INVALIDATED
          : GlobalWeekendStatus.PENDING;
    const reason = blockReasonLabels[blockReason];
    if (
      race.globalWeekend?.status === nextStatus &&
      race.globalWeekend.reason === reason &&
      race.globalTeamContributions.length === 0
    ) {
      return nextStatus;
    }
    const weekend = await database.globalRaceWeekend.upsert({
      where: { raceId: race.id },
      update: {
        status: nextStatus,
        reason,
        invalidatedAt:
          nextStatus === GlobalWeekendStatus.INVALIDATED
            ? new Date()
            : null,
        finalizedAt: null,
        version: { increment: 1 },
      },
      create: {
        raceId: race.id,
        status: nextStatus,
        reason,
        invalidatedAt:
          nextStatus === GlobalWeekendStatus.INVALIDATED
            ? new Date()
            : null,
      },
      select: { id: true },
    });
    if (race.globalTeamContributions.length > 0) {
      await database.globalTeamContribution.deleteMany({
        where: { raceId: race.id },
      });
      await rebuildGlobalTeamPrincipalStandings(
        database,
        race.seasonId,
        actorId,
      );
    }
    if (
      race.globalWeekend?.status !== nextStatus ||
      race.globalWeekend?.reason !== reason
    ) {
      await database.championshipAudit.create({
        data: {
          seasonId: race.seasonId,
          raceId: race.id,
          actorId,
          action: ChampionshipAuditAction.GLOBAL_WEEKEND_INVALIDATED,
          entityType: "GlobalRaceWeekend",
          entityId: weekend.id,
          previousState: race.globalWeekend ?? undefined,
          newState: { status: nextStatus, reason },
        },
      });
    }
    return nextStatus;
  }

  const contributions = aggregateGlobalContributions(
    publishedPointSessions.flatMap((session) =>
      session.results.flatMap((result) =>
        result.representedTeam.organizationId === null
          ? []
          : [
              {
                organizationId: result.representedTeam.organizationId,
                leagueId: session.leagueId,
                session: session.session as DomainResultSession,
                points: result.teamPoints,
              },
            ],
      ),
    ),
  );
  const currentKeys = race.globalTeamContributions
    .map(normalizedContributionKey)
    .sort();
  const nextKeys = contributions.map(normalizedContributionKey).sort();
  const unchanged =
    race.globalWeekend?.status === GlobalWeekendStatus.FINALIZED &&
    JSON.stringify(currentKeys) === JSON.stringify(nextKeys);
  if (unchanged) return GlobalWeekendStatus.FINALIZED;

  const now = new Date();
  const weekend = await database.globalRaceWeekend.upsert({
    where: { raceId: race.id },
    update: {
      status: GlobalWeekendStatus.FINALIZED,
      reason: null,
      finalizedAt: now,
      invalidatedAt: null,
      version: { increment: 1 },
    },
    create: {
      raceId: race.id,
      status: GlobalWeekendStatus.FINALIZED,
      finalizedAt: now,
    },
    select: { id: true },
  });
  await database.globalTeamContribution.deleteMany({
    where: { raceId: race.id },
  });
  if (contributions.length > 0) {
    await database.globalTeamContribution.createMany({
      data: contributions.map((contribution) => ({
        raceId: race.id,
        ...contribution,
      })),
    });
  }
  await rebuildGlobalTeamPrincipalStandings(
    database,
    race.seasonId,
    actorId,
  );
  await database.championshipAudit.create({
    data: {
      seasonId: race.seasonId,
      raceId: race.id,
      actorId,
      action: ChampionshipAuditAction.GLOBAL_WEEKEND_FINALIZED,
      entityType: "GlobalRaceWeekend",
      entityId: weekend.id,
      previousState: race.globalWeekend ?? undefined,
      newState: {
        status: GlobalWeekendStatus.FINALIZED,
        contributionCount: contributions.length,
      },
    },
  });
  const weekendComplete = isGlobalWeekendComplete({
    activeLeagueIds,
    requiredSessions: requiredSessions as DomainResultSession[],
    publishedSessionKeys,
  });
  if (!weekendComplete || options.notify === false) return GlobalWeekendStatus.FINALIZED;
  const principalAssignments =
    await database.teamOrganizationSeason.findMany({
      where: {
        seasonId: race.seasonId,
        organizationId: {
          in: [
            ...new Set(
              contributions.map(
                ({ organizationId }) => organizationId,
              ),
            ),
          ],
        },
        OR: [{ principalUserId: { not: null } }, { coPrincipalUserId: { not: null } }],
      },
      select: { principalUserId: true, coPrincipalUserId: true },
    });
  await createNotifications(
    database,
    [...new Set(principalAssignments.flatMap(({ principalUserId, coPrincipalUserId }) =>
      [principalUserId, coPrincipalUserId].filter((id): id is number => id !== null),
    ))],
    {
      type: NotificationType.ChampionshipUpdated,
      priority: NotificationPriority.Normal,
      title: `Gesamt-Team-WM: Rennwochenende komplett`,
      message:
        "Alle Liga-Ergebnisse des Rennwochenendes sind in der Gesamt-Team-WM.",
      href: `/championship/team-principals?seasonId=${race.seasonId}`,
      relatedEntity: { type: "Race", id: race.id },
      dedupeKey: `team-principal-weekend:${race.id}:${
        (race.globalWeekend?.version ?? 0) + 1
      }`,
    },
    { allowDiscord: false },
  );
  return GlobalWeekendStatus.FINALIZED;
}

/**
 * Recounts the cross-league team championship for every race of a season
 * (e.g. after a season import), without notifying the team principals.
 */
export async function resyncSeasonTeamPrincipalChampionship(
  seasonId: number,
  actorId?: number,
): Promise<{ races: number; finalized: number }> {
  const database = getPrismaClient();
  const races = await database.race.findMany({
    where: { seasonId },
    orderBy: [{ round: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  let finalized = 0;
  for (const race of races) {
    const status = await database.$transaction(
      (transaction) => synchronizeGlobalTeamPrincipalChampionship(transaction, race.id, actorId, { notify: false }),
      { timeout: 60_000 },
    );
    if (status === GlobalWeekendStatus.FINALIZED) finalized += 1;
  }
  return { races: races.length, finalized };
}

export async function getTeamPrincipalChampionshipData(
  seasonId?: number,
) {
  const database = getPrismaClient();
  const [seasons, leagues] = await Promise.all([
    database.season.findMany({
      orderBy: [{ active: "desc" }, { startsOn: "desc" }],
      select: {
        id: true,
        name: true,
        active: true,
        archivedAt: true,
      },
    }),
    database.league.findMany({
      where: { active: true },
      orderBy: [{ displayOrder: "asc" }, { code: "asc" }],
      select: { id: true, code: true, name: true, color: true },
    }),
  ]);
  const selectedSeason =
    seasons.find((season) => season.id === seasonId) ??
    seasons.find((season) => season.active && !season.archivedAt) ??
    seasons[0] ??
    null;
  if (!selectedSeason) {
    return {
      seasons,
      leagues,
      selectedSeason: null,
      standings: [],
      weekends: [],
      jokers: [],
      adjustments: [],
      organizations: [],
      updatedAt: null,
    };
  }
  const [standings, weekends, jokers, organizations, adjustments] = await Promise.all([
    database.globalTeamStanding.findMany({
      where: { seasonId: selectedSeason.id },
      orderBy: { position: "asc" },
      include: {
        organization: {
          include: {
            seasons: {
              where: { seasonId: selectedSeason.id },
              select: {
                principal: {
                  select: {
                    id: true,
                    displayName: true,
                    avatarUrl: true,
                  },
                },
                coPrincipal: {
                  select: {
                    id: true,
                    displayName: true,
                    avatarUrl: true,
                  },
                },
              },
            },
            teams: {
              where: { seasonId: selectedSeason.id },
              orderBy: { league: { displayOrder: "asc" } },
              select: {
                id: true,
                name: true,
                league: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
      },
    }),
    database.race.findMany({
      where: { seasonId: selectedSeason.id },
      orderBy: { round: "asc" },
      select: {
        id: true,
        name: true,
        round: true,
        globalWeekend: {
          select: {
            status: true,
            reason: true,
            version: true,
            finalizedAt: true,
            updatedAt: true,
          },
        },
        sessions: true,
        leagueSchedules: {
          where: { league: { active: true } },
          select: { leagueId: true },
        },
        resultSessions: {
          where: { publicationStatus: ResultPublicationStatus.PUBLISHED },
          select: { leagueId: true, session: true },
        },
      },
    }),
    database.globalTeamJoker.findMany({
      where: { race: { seasonId: selectedSeason.id } },
      orderBy: [{ race: { round: "asc" } }, { organization: { name: "asc" } }],
      select: {
        id: true,
        raceId: true,
        organizationId: true,
        race: { select: { round: true, name: true } },
        organization: { select: { name: true, color: true } },
      },
    }),
    database.teamOrganization.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    database.globalTeamAdjustment.findMany({
      where: { seasonId: selectedSeason.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, organizationId: true, points: true, reason: true, organization: { select: { name: true, color: true } } },
    }),
  ]);
  const adjustmentViews = adjustments.map((adjustment) => ({
    id: adjustment.id,
    organizationId: adjustment.organizationId,
    organizationName: adjustment.organization.name,
    color: adjustment.organization.color,
    points: adjustment.points,
    reason: adjustment.reason,
  }));
  const jokerViews = jokers.map((joker) => ({
    id: joker.id,
    raceId: joker.raceId,
    round: joker.race.round,
    raceName: joker.race.name,
    organizationId: joker.organizationId,
    organizationName: joker.organization.name,
    color: joker.organization.color,
  }));
  return {
    seasons,
    leagues,
    selectedSeason,
    jokers: jokerViews,
    adjustments: adjustmentViews,
    organizations,
    standings: standings.map((standing) => ({
      jokerRounds: jokerViews.filter((joker) => joker.organizationId === standing.organizationId).map((joker) => joker.round),
      adjustmentPoints: adjustmentViews.filter((adjustment) => adjustment.organizationId === standing.organizationId).reduce((sum, adjustment) => sum + adjustment.points, 0),
      position: standing.position,
      points: standing.points,
      racePoints: standing.racePoints,
      sprintPoints: standing.sprintPoints,
      leagueCount: standing.leagueCount,
      finalizedWeekendCount: standing.finalizedWeekendCount,
      organization: {
        id: standing.organization.id,
        name: standing.organization.name,
        shortName: standing.organization.shortName,
        color: standing.organization.color,
        logoUrl: standing.organization.logoUrl,
        principal:
          standing.organization.seasons[0]?.principal ?? null,
        coPrincipal:
          standing.organization.seasons[0]?.coPrincipal ?? null,
        teams: standing.organization.teams,
      },
    })),
    weekends: weekends.map((race) => {
      const activeLeagueIds = [
        ...new Set(race.leagueSchedules.map(({ leagueId }) => leagueId)),
      ];
      const publishedSessionKeys = new Set(
        race.resultSessions.map(
          ({ leagueId, session }) => `${leagueId}:${session}`,
        ),
      );
      return {
      id: race.id,
      name: race.name,
      round: race.round,
      jokers: jokerViews.filter((joker) => joker.raceId === race.id),
      activeLeagueCount: activeLeagueIds.length,
      countedLeagueCount: countedLeagueCount({
        activeLeagueIds,
        publishedSessionKeys,
      }),
      complete: isGlobalWeekendComplete({
        activeLeagueIds,
        requiredSessions: requiredResultSessions(
          race.sessions,
        ) as DomainResultSession[],
        publishedSessionKeys,
      }),
      status:
        race.globalWeekend?.status ?? GlobalWeekendStatus.PENDING,
      reason:
        race.globalWeekend?.reason ??
        blockReasonLabels.RESULTS_INCOMPLETE,
      version: race.globalWeekend?.version ?? 0,
      finalizedAt:
        race.globalWeekend?.finalizedAt?.toISOString() ?? null,
      };
    }),
    updatedAt:
      standings.reduce<Date | null>(
        (latest, standing) =>
          !latest || standing.updatedAt > latest
            ? standing.updatedAt
            : latest,
        null,
      )?.toISOString() ?? null,
  };
}
