import "server-only";
import {
  PenaltyType,
  ResultGapMode,
  ResultPenaltySource,
  ResultPublicationStatus,
  ResultSession,
  ResultStatus,
} from "@/domain";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  resultDraftSubmissionSchema,
  sportsListQuerySchema,
} from "./schemas";
import {
  isMysteryTrackRevealed,
  publicRaceTrack,
} from "@/lib/races/visibility";
import type {
  ChampionshipPageData,
  RaceOption,
  RaceResultsView,
  ResultAdminData,
  ResultRowView,
  SportsListQuery,
} from "./types";
import {
  defaultPositionRows,
} from "./scoring";
import { leagueBelowCode } from "./result-engine";

const defaultScoring = {
  fastestLapPoint: 0,
  fastestLapRequiresTopPosition: null,
  polePositionPoint: 0,
  dnfScoresPoints: false,
  retiredScoresPoints: false,
  minimumClassifiedPercentage: null,
  teamPointsEnabled: true,
  substituteDriverPointsEnabled: true,
  positions: defaultPositionRows(),
};

export function parseSportsListQuery(
  input: Record<string, string | string[] | undefined>,
): SportsListQuery {
  return sportsListQuerySchema.parse(input);
}

function tieBreakSummary(value: unknown): string {
  if (
    typeof value !== "object" ||
    value === null ||
    !("finishCounts" in value)
  ) {
    return "Keine Zielresultate";
  }
  const finishCounts = (value as {
    finishCounts?: Record<string, unknown>;
  }).finishCounts;
  if (!finishCounts || typeof finishCounts !== "object") {
    return "Keine Zielresultate";
  }

  const summary = Object.entries(finishCounts)
    .map(([position, count]) => ({
      position: Number(position),
      count: Number(count),
    }))
    .filter(
      (item) =>
        Number.isFinite(item.position) &&
        Number.isFinite(item.count) &&
        item.count > 0,
    )
    .sort((left, right) => left.position - right.position)
    .map((item) => `${item.count}× P${item.position}`)
    .join(" · ");

  return summary || "Keine Zielresultate";
}

function raceOption(race: {
  id: number;
  name: string;
  circuit: string | null;
  countryCode: string | null;
  round: number;
  scheduledAt: Date;
  sprint: boolean;
  doublePoints: boolean;
  mystery: boolean;
  status: string;
  leagueSchedules: Array<{
    id: number;
    leagueId: number;
    scheduledAt: Date;
    timezone: string;
  }>;
  season: {
    id: number;
    name: string;
    archivedAt: Date | null;
    league: { id: number; code: string; name: string };
    participatingLeagues: Array<{
      id: number;
      code: string;
      name: string;
    }>;
  };
}, leagueId?: number): RaceOption {
  const revealMystery = isMysteryTrackRevealed(race);
  const leagueSchedule =
    race.leagueSchedules.find(
      (schedule) => schedule.leagueId === leagueId,
    ) ?? race.leagueSchedules[0];
  if (!leagueSchedule) {
    throw new Error("RACE_LEAGUE_SCHEDULE_MISSING");
  }
  return {
    id: race.id,
    name: revealMystery ? race.name : "Mystery Track",
    circuit: revealMystery ? race.circuit : null,
    countryCode: revealMystery ? race.countryCode : null,
    round: race.round,
    leagueScheduleId: leagueSchedule.id,
    scheduledAt: leagueSchedule.scheduledAt.toISOString(),
    timezone: leagueSchedule.timezone,
    sprint: race.sprint,
    doublePoints: race.doublePoints,
    mystery: race.mystery,
    season: {
      id: race.season.id,
      name: race.season.name,
      archived: race.season.archivedAt !== null,
      league:
        race.season.participatingLeagues.find(
          (league) => league.id === leagueId,
        ) ?? race.season.league,
    },
  };
}

const raceOptionInclude = {
  leagueSchedules: {
    select: {
      id: true,
      leagueId: true,
      scheduledAt: true,
      timezone: true,
    },
    orderBy: { scheduledAt: "asc" },
  },
  season: {
    include: {
      league: { select: { id: true, code: true, name: true } },
      participatingLeagues: {
        where: { active: true },
        select: { id: true, code: true, name: true },
        orderBy: { code: "asc" },
      },
    },
  },
} as const;

export async function getChampionshipPageData(
  query: SportsListQuery,
): Promise<ChampionshipPageData> {
  const prisma = getPrismaClient();
  const [leagues, seasons] = await Promise.all([
    prisma.league.findMany({
      orderBy: [{ displayOrder: "asc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        color: true,
        currentSeasonId: true,
      },
    }),
    prisma.season.findMany({
      where: query.leagueId
        ? {
            participatingLeagues: {
              some: { id: query.leagueId },
            },
          }
        : undefined,
      orderBy: [{ startsOn: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        archivedAt: true,
      },
    }),
  ]);
  const preferredSeasonId =
    query.seasonId ??
    leagues.find((league) => league.id === query.leagueId)
      ?.currentSeasonId ??
    leagues.find((league) => league.currentSeasonId)?.currentSeasonId ??
    seasons[0]?.id;
  const leagueOptions = leagues.map((league) => ({
    id: league.id,
    code: league.code,
    name: league.name,
    color: league.color,
  }));
  const selectedLeague =
    leagueOptions.find((league) => league.id === query.leagueId) ??
    leagueOptions.find(
      (league) =>
        league.id ===
        leagues.find(
          (item) => item.currentSeasonId === preferredSeasonId,
        )?.id,
    ) ??
    leagueOptions[0];

  if (!preferredSeasonId) {
    return {
      leagues: leagueOptions,
      seasons: [],
      selectedSeason: null,
      drivers: [],
      teams: [],
      updatedAt: null,
    };
  }

  const season = await prisma.season.findUnique({
    where: { id: preferredSeasonId },
    include: {
      league: { select: { id: true, code: true, name: true } },
      championships: {
        where: {
          leagueId:
            query.leagueId ??
            leagues.find(
              (league) => league.currentSeasonId === preferredSeasonId,
            )?.id ??
            selectedLeague?.id,
        },
        take: 1,
        include: {
          driverStandings: {
            orderBy: { position: "asc" },
            include: {
              driver: {
                include: {
                  team: {
                    select: {
                      id: true,
                      name: true,
                      shortName: true,
                      color: true,
                      logoUrl: true,
                      organization: {
                        select: {
                          id: true, name: true, shortName: true, color: true, logoUrl: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          teamStandings: {
            orderBy: { position: "asc" },
            include: {
              team: {
                select: {
                  id: true,
                  name: true,
                  shortName: true,
                  color: true,
                  logoUrl: true,
                  organization: {
                    select: {
                      id: true,
                      name: true,
                      shortName: true,
                      color: true,
                      logoUrl: true,
                      carImageUrl: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!season) {
    return {
      leagues: leagueOptions,
      seasons: seasons.map((item) => ({
        id: item.id,
        name: item.name,
        archived: item.archivedAt !== null,
      })),
      selectedSeason: null,
      drivers: [],
      teams: [],
      updatedAt: null,
    };
  }

  const search = query.q.toLocaleLowerCase("de-DE");
  const driverRows =
    season.championships[0]?.driverStandings.filter(
      (standing) =>
        !search ||
        standing.driver.name
          .toLocaleLowerCase("de-DE")
          .includes(search) ||
        (standing.driver.team?.organization?.name ?? standing.driver.team?.name)
          ?.toLocaleLowerCase("de-DE")
          .includes(search),
    ) ?? [];
  const teamRows =
    season.championships[0]?.teamStandings.filter(
      (standing) =>
        !search ||
        (standing.team.organization?.name ?? standing.team.name)
          .toLocaleLowerCase("de-DE")
          .includes(search),
    ) ?? [];

  return {
    leagues: leagueOptions,
    seasons: seasons.map((item) => ({
      id: item.id,
      name: item.name,
      archived: item.archivedAt !== null,
    })),
    selectedSeason: {
      id: season.id,
      name: season.name,
      league: selectedLeague ?? season.league,
    },
    drivers: driverRows.map((standing) => ({
      position: standing.position,
      points: standing.points,
      racePoints: standing.racePoints,
      sprintPoints: standing.sprintPoints,
      bonusPoints: standing.bonusPoints,
      adjustments: standing.adjustments,
      wins: standing.wins,
      podiums: standing.podiums,
      polePositions: standing.polePositions,
      fastestLaps: standing.fastestLaps,
      starts: standing.starts,
      dnfs: standing.dnfs,
      dsqs: standing.dsqs,
      bestResult: standing.bestResult,
      substituteStarts: standing.substituteStarts,
      penaltyPoints: standing.penaltyPoints,
      tieBreakSummary: tieBreakSummary(standing.tieBreak),
      driver: {
        id: standing.driver.id,
        name: standing.driver.name,
        number: standing.driver.number,
        flag: standing.driver.flag,
        imageUrl: standing.driver.imageUrl,
        team: standing.driver.team
          ? (standing.driver.team.organization ?? standing.driver.team)
          : null,
      },
    })),
    teams: teamRows.map((standing) => ({
      position: standing.position,
      points: standing.points,
      racePoints: standing.racePoints,
      sprintPoints: standing.sprintPoints,
      bonusPoints: standing.bonusPoints,
      adjustments: standing.adjustments,
      wins: standing.wins,
      podiums: standing.podiums,
      polePositions: standing.polePositions,
      fastestLaps: standing.fastestLaps,
      tieBreakSummary: tieBreakSummary(standing.tieBreak),
      team: standing.team.organization ?? { ...standing.team, carImageUrl: null },
    })),
    updatedAt:
      season.championships[0]?.updatedAt.toISOString() ?? null,
  };
}

function resultRow(result: {
  id: number;
  driverId: number;
  representedTeamId: number;
  expectedDriverId: number | null;
  position: number | null;
  startingPosition: number | null;
  baseStatus: string;
  status: string;
  gapToWinnerMs: number | null;
  gapToPreviousMs: number | null;
  lapsBehind: number;
  totalTimeMs: number | null;
  fastestLapMs: number | null;
  qualifyingTimeMs: number | null;
  qualifyingLaps: number | null;
  q1TimeMs: number | null;
  q1Laps: number | null;
  q2TimeMs: number | null;
  q2Laps: number | null;
  q3TimeMs: number | null;
  q3Laps: number | null;
  tireCompound: string | null;
  fastestLap: boolean;
  polePosition: boolean;
  lapsCompleted: number;
  classifiedPercentage: number | null;
  penaltySeconds: number;
  licensePoints: number;
  gridPenalty: number;
  effectivePenaltyMs: number;
  adjustedTimeMs: number | null;
  finalPosition: number | null;
  notes: string | null;
  substitute: boolean;
  racePoints: number;
  bonusPoints: number;
  teamPoints: number;
  driver: {
    id: number;
    name: string;
    number: number;
    flag: string;
    imageUrl: string | null;
  };
  representedTeam: {
    id: number;
    name: string;
    shortName: string;
    color: string;
    logoUrl: string | null;
    organization: {
      id: number;
      name: string;
      shortName: string;
      color: string;
      logoUrl: string | null;
    } | null;
  };
  expectedDriver: { id: number; name: string } | null;
  penaltyApplications: Array<{
    id: number;
    decisionId: number | null;
    source: string;
    penaltyType: string;
    penaltyMilliseconds: number;
    disqualified: boolean;
    reason: string | null;
    active: boolean;
    decision: { ticketId: number } | null;
  }>;
}): ResultRowView {
  const organization = result.representedTeam.organization;
  return {
    ...result,
    driver: { id: result.driver.id, name: result.driver.name, number: result.driver.number, flag: result.driver.flag, imageUrl: result.driver.imageUrl },
    representedTeam: {
      ...(organization ?? result.representedTeam),
    },
    baseStatus: result.baseStatus as ResultStatus,
    status: result.status as ResultStatus,
    penaltyApplications: result.penaltyApplications.map(
      ({ decision, ...application }) => ({
        ...application,
        ticketId: decision?.ticketId ?? null,
        source: application.source as ResultPenaltySource,
        penaltyType: application.penaltyType as PenaltyType,
      }),
    ),
  };
}

function resultDraftPayload(value: unknown) {
  const parsed = resultDraftSubmissionSchema.safeParse(value);
  if (!parsed.success) return null;
  return {
    gapMode: parsed.data.gapMode,
    qualifyingFormat: parsed.data.qualifyingFormat,
    results: parsed.data.results,
  };
}

export async function getRaceResults(
  raceId: number,
  leagueId?: number,
  includeDrafts = false,
): Promise<RaceResultsView | null> {
  const prisma = getPrismaClient();
  let resultLeagueId = leagueId;
  if (!resultLeagueId) {
    const [existingSession, raceContext] = await Promise.all([
      prisma.raceResultSession.findFirst({
        where: {
          raceId,
          publicationStatus: includeDrafts ? undefined : ResultPublicationStatus.Published,
        },
        orderBy: [{ league: { displayOrder: "asc" } }, { leagueId: "asc" }],
        select: { leagueId: true },
      }),
      prisma.race.findUnique({
        where: { id: raceId },
        select: {
          season: {
            select: {
              participatingLeagues: {
                where: { active: true },
                orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
                select: { id: true },
              },
            },
          },
        },
      }),
    ]);
    resultLeagueId = existingSession?.leagueId ?? raceContext?.season.participatingLeagues[0]?.id;
  }
  const race = await prisma.race.findUnique({
    where: { id: raceId },
    include: {
      ...raceOptionInclude,
      resultSessions: {
        where: {
          leagueId: resultLeagueId,
          publicationStatus: includeDrafts
            ? undefined
            : "PUBLISHED",
        },
        orderBy: { session: "asc" },
        include: {
          results: {
            orderBy: includeDrafts
              ? [{ position: "asc" }, { id: "asc" }]
              : [
                  {
                    finalPosition: {
                      sort: "asc",
                      nulls: "last",
                    },
                  },
                  { position: "asc" },
                  { id: "asc" },
                ],
            include: {
              driver: {
                select: {
                  id: true, name: true, number: true, flag: true, imageUrl: true,
                },
              },
              representedTeam: {
                select: {
                  id: true,
                  name: true,
                  shortName: true,
                  color: true,
                  logoUrl: true,
                  organization: {
                    select: {
                      id: true,
                      name: true,
                      shortName: true,
                      color: true,
                      logoUrl: true,
                    },
                  },
                },
              },
              expectedDriver: { select: { id: true, name: true } },
              penaltyApplications: {
                orderBy: { createdAt: "asc" },
                include: {
                  decision: { select: { ticketId: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (
    !race ||
    !race.season.participatingLeagues.some(
      (league) => league.id === resultLeagueId,
    )
  ) {
    return null;
  }
  const track = publicRaceTrack(race);
  const revealMystery = track.revealed;
  const option = raceOption(race, resultLeagueId);

  return {
    race: {
      ...option,
      name: track.name,
      circuit: track.circuit ?? "Mystery Track",
      countryCode: track.countryCode ?? "–",
      status: race.status,
      revealMystery,
    },
    sessions: race.resultSessions.map((session) => ({
      id: session.id,
      session: session.session as ResultSession,
      gapMode: session.gapMode as ResultGapMode,
      publicationStatus:
        session.publicationStatus as ResultPublicationStatus,
      qualifyingFormat: session.qualifyingFormat as import("@/domain").QualifyingFormat | null,
      revision: session.revision,
      lockedAt: session.lockedAt?.toISOString() ?? null,
      publishedAt: session.publishedAt?.toISOString() ?? null,
      updatedAt: session.updatedAt.toISOString(),
      draftPayload: resultDraftPayload(session.draftPayload),
      results: session.results.map(resultRow),
    })),
  };
}

export async function getResultAdminData(
  raceId?: number,
  leagueId?: number,
  seasonId?: number,
): Promise<ResultAdminData> {
  const prisma = getPrismaClient();
  const racesRaw = await prisma.race.findMany({
    where: { seasonId },
    orderBy: [{ scheduledAt: "desc" }, { round: "desc" }],
    take: seasonId ? undefined : 60,
    include: raceOptionInclude,
  });
  const eligibleRaces = leagueId
    ? racesRaw.filter((race) =>
        race.season.participatingLeagues.some(
          (league) => league.id === leagueId,
        ),
      )
    : racesRaw;
  const races = eligibleRaces.map((race) =>
    raceOption(race, leagueId),
  );
  const selectedRaceId =
    eligibleRaces.find((race) => race.id === raceId)?.id ??
    eligibleRaces[0]?.id;

  if (!selectedRaceId) {
    return {
      races,
      selected: null,
      weekendLeagueResults: [],
      drivers: [],
      teams: [],
      scoring: defaultScoring,
    };
  }

  const selected = await getRaceResults(
    selectedRaceId,
    leagueId,
    true,
  );
  if (!selected) {
    return {
      races,
      selected: null,
      weekendLeagueResults: [],
      drivers: [],
      teams: [],
      scoring: defaultScoring,
    };
  }
  const existingDriverIds = new Set(
    selected.sessions.flatMap((resultSession) => [
      ...resultSession.results.flatMap((result) => [
        result.driverId,
        ...(result.expectedDriverId
          ? [result.expectedDriverId]
          : []),
      ]),
      // Drafts too: guests (inactive drivers without an account) are only listed through their results.
      ...(resultSession.draftPayload?.results ?? []).flatMap((result) => (typeof result.driverId === "number" ? [result.driverId] : [])),
    ]),
  );
  const existingTeamIds = new Set(
    selected.sessions.flatMap((resultSession) =>
      resultSession.results.map((result) => result.representedTeamId),
    ),
  );
  const selectedRaceContext = eligibleRaces.find(
    (race) => race.id === selectedRaceId,
  );
  const belowCode = leagueBelowCode(selected.race.season.league.code);
  const leagueBelow = belowCode
    ? await prisma.league.findFirst({ where: { code: { equals: belowCode, mode: "insensitive" } }, select: { id: true } })
    : null;
  const [weekendSessions, scoringConfiguration, driverCandidates, teams, otherOrganizations] = await Promise.all([
    prisma.raceResultSession.findMany({
      where: { raceId: selectedRaceId },
      select: {
        leagueId: true,
        session: true,
        publicationStatus: true,
      },
    }),
    prisma.scoringConfiguration.findUnique({
      where: {
        leagueId_seasonId: {
          leagueId: selected.race.season.league.id,
          seasonId: selected.race.season.id,
        },
      },
      include: {
        positions: {
          orderBy: [{ session: "asc" }, { position: "asc" }],
        },
      },
    }),
    prisma.driver.findMany({
      where: {
        OR: [
          { leagueId: selected.race.season.league.id },
          // One F higher is allowed: the drivers of the league directly below (F4 in F3).
          ...(leagueBelow ? [{ leagueId: leagueBelow.id }] : []),
          { id: { in: [...existingDriverIds] } },
        ],
      },
      orderBy: { name: "asc" },
      include: {
        user: { select: { displayName: true } },
        league: { select: { code: true } },
        team: {
          select: { id: true, name: true, seasonId: true },
        },
        seasonAssignments: {
          where: { seasonId: selected.race.season.id, active: true },
          select: { leagueId: true, organizationId: true },
        },
      },
    }),
    prisma.team.findMany({
      where: {
        seasonId: selected.race.season.id,
        leagueId: selected.race.season.league.id,
        OR: [
          { active: true, archivedAt: null },
          { id: { in: [...existingTeamIds] } },
        ],
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        shortName: true,
        color: true,
        logoUrl: true,
        organizationId: true,
        organization: { select: { logoUrl: true } },
      },
    }),
    // Every team may run in every F: teams without a slot in this F and season yet (no own driver
    // here – e.g. Williams, Audi, Haas) are offered too, so an EF driver can drive for them.
    prisma.teamOrganization.findMany({
      where: {
        active: true,
        archivedAt: null,
        teams: { none: { seasonId: selected.race.season.id, leagueId: selected.race.season.league.id, active: true, archivedAt: null } },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, shortName: true, color: true, logoUrl: true },
    }),
  ]);
  const weekendLeagueResults =
    selectedRaceContext?.season.participatingLeagues.map((league) => ({
      league,
      sessions: weekendSessions
        .filter((result) => result.leagueId === league.id)
        .map((result) => ({
          session: result.session as ResultSession,
          publicationStatus:
            result.publicationStatus as ResultPublicationStatus,
        })),
    })) ?? [];
  const raceLeagueId = selected.race.season.league.id;
  const raceSeasonId = selected.race.season.id;
  // Team of the driver in THIS season: the direct team if it belongs to the season,
  // otherwise the league team of the organization from the season assignment.
  const seasonTeamId = (driver: (typeof driverCandidates)[number]): number | null => {
    if (driver.team && driver.team.seasonId === raceSeasonId) return driver.team.id;
    const organizationId = driver.seasonAssignments.find(
      (assignment) => assignment.leagueId === raceLeagueId,
    )?.organizationId;
    return organizationId
      ? teams.find((team) => team.organizationId === organizationId)?.id ?? null
      : null;
  };
  // Every active driver of the league can be entered – also when the season
  // lineup is not maintained yet (then the team is chosen in the row).
  const drivers = driverCandidates
    .filter(
      (driver) =>
        existingDriverIds.has(driver.id) ||
        (driver.active && (driver.leagueId === raceLeagueId || (leagueBelow !== null && driver.leagueId === leagueBelow.id))),
    )
    .map((driver) => ({ driver, teamId: seasonTeamId(driver) }))
    .sort(
      (left, right) =>
        Number(left.teamId === null) - Number(right.teamId === null) ||
        left.driver.name.localeCompare(right.driver.name, "de"),
    );

  return {
    races,
    selected,
    weekendLeagueResults,
    drivers: drivers.map(({ driver, teamId }) => ({
      id: driver.id,
      name: driver.name,
      number: driver.number,
      flag: driver.flag,
      discordName: driver.user?.displayName ?? null,
      eaName: driver.eaName ?? null,
      // Drivers of the league below race here one F higher.
      fromLeague: driver.leagueId !== raceLeagueId ? driver.league?.code ?? null : null,
      teamId,
      teamName: teams.find((team) => team.id === teamId)?.name ?? null,
      registered: true,
      registrationOrder: null,
      replacement: false,
      expectedDriverId: null,
    })),
    teams: [
      ...teams.map((team) => ({
        id: team.id,
        name: team.name,
        shortName: team.shortName,
        color: team.color,
        logoUrl: team.organization?.logoUrl ?? team.logoUrl,
      })),
      // Negative id = team without a slot here yet; saving creates the slot (pendingTeamOrganizationId).
      ...otherOrganizations.filter((organization) => !teams.some((team) => team.organizationId === organization.id)).map((organization) => ({
        id: -organization.id,
        name: organization.name,
        shortName: organization.shortName,
        color: organization.color,
        logoUrl: organization.logoUrl,
      })),
    ].sort((a, b) => a.name.localeCompare(b.name, "de")),
    scoring: scoringConfiguration
      ? {
          fastestLapPoint: scoringConfiguration.fastestLapPoint,
          fastestLapRequiresTopPosition:
            scoringConfiguration.fastestLapRequiresTopPosition,
          polePositionPoint: scoringConfiguration.polePositionPoint,
          dnfScoresPoints: scoringConfiguration.dnfScoresPoints,
          retiredScoresPoints:
            scoringConfiguration.retiredScoresPoints,
          minimumClassifiedPercentage:
            scoringConfiguration.minimumClassifiedPercentage,
          teamPointsEnabled: scoringConfiguration.teamPointsEnabled,
          substituteDriverPointsEnabled:
            scoringConfiguration.substituteDriverPointsEnabled,
          positions: scoringConfiguration.positions.map(
            (position) => ({
              session: position.session as ResultSession,
              position: position.position,
              points: position.points,
            }),
          ),
        }
      : defaultScoring,
  };
}

export async function getScoringAdminData(
  seasonId?: number,
  leagueId?: number,
) {
  const prisma = getPrismaClient();
  const seasons = await prisma.season.findMany({
    where: leagueId
      ? {
          participatingLeagues: {
            some: { id: leagueId },
          },
        }
      : undefined,
    orderBy: [{ startsOn: "desc" }, { name: "asc" }],
    include: {
      league: { select: { id: true, code: true, name: true } },
      participatingLeagues: {
        select: { id: true, code: true, name: true },
        orderBy: { code: "asc" },
      },
      scoringConfigurations: {
        include: {
          positions: {
            orderBy: [{ session: "asc" }, { position: "asc" }],
          },
        },
      },
    },
  });
  const selected =
    seasons.find((season) => season.id === seasonId) ??
    seasons[0] ??
    null;

  return {
    seasons: seasons.map((season) => {
      const league =
        season.participatingLeagues.find(
          (item) => item.id === leagueId,
        ) ?? season.participatingLeagues[0] ?? season.league;
      return {
        ...season,
        league,
        scoringConfiguration:
          season.scoringConfigurations.find(
            (configuration) =>
              configuration.leagueId === league.id,
          ) ?? null,
      };
    }),
    selected: selected
      ? {
          ...selected,
          league:
            selected.participatingLeagues.find(
              (item) => item.id === leagueId,
            ) ?? selected.participatingLeagues[0] ?? selected.league,
          scoringConfiguration:
            selected.scoringConfigurations.find(
              (configuration) =>
                configuration.leagueId ===
                (selected.participatingLeagues.find(
                  (item) => item.id === leagueId,
                )?.id ??
                  selected.participatingLeagues[0]?.id ??
                  selected.leagueId),
            ) ?? null,
        }
      : null,
  };
}

export async function getAdjustmentAdminData(
  seasonId?: number,
  leagueId?: number,
) {
  const prisma = getPrismaClient();
  const seasons = await prisma.season.findMany({
    where: leagueId
      ? {
          participatingLeagues: {
            some: { id: leagueId },
          },
        }
      : undefined,
    orderBy: [{ startsOn: "desc" }, { name: "asc" }],
    include: {
      league: { select: { id: true, code: true } },
      participatingLeagues: {
        select: { id: true, code: true },
        orderBy: { code: "asc" },
      },
    },
  });
  const selectedSeasonId =
    seasons.find((season) => season.id === seasonId)?.id ??
    seasons[0]?.id;

  if (!selectedSeasonId) {
    return {
      seasons,
      selectedSeasonId: null,
      selectedLeagueId: null,
      drivers: [],
      teams: [],
      races: [],
      adjustments: [],
    };
  }

  const selectedSeason = seasons.find(
    (season) => season.id === selectedSeasonId,
  );
  const selectedLeague =
    selectedSeason?.participatingLeagues.find(
      (item) => item.id === leagueId,
    ) ?? selectedSeason?.participatingLeagues[0] ?? selectedSeason?.league;
  const [drivers, teams, races, adjustments] =
    await Promise.all([
      prisma.driver.findMany({
        where: { leagueId: selectedLeague?.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true, number: true },
      }),
      prisma.team.findMany({
        where: {
          seasonId: selectedSeasonId,
          leagueId: selectedLeague?.id,
          active: true,
          archivedAt: null,
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.race.findMany({
        where: { seasonId: selectedSeasonId },
        orderBy: { round: "asc" },
        select: {
          id: true,
          name: true,
          circuit: true,
          countryCode: true,
          mystery: true,
          scheduledAt: true,
          round: true,
        },
      }),
      prisma.championshipAdjustment.findMany({
        where: {
          seasonId: selectedSeasonId,
          leagueId: selectedLeague?.id,
        },
        orderBy: { createdAt: "desc" },
        include: {
          driver: { select: { name: true } },
          team: { select: { name: true } },
          actor: { select: { displayName: true } },
          race: {
            select: {
              name: true,
              circuit: true,
              countryCode: true,
              mystery: true,
              scheduledAt: true,
            },
          },
        },
      }),
    ]);

  return {
    seasons: seasons.map((season) => ({
      ...season,
      league:
        season.participatingLeagues.find(
          (item) => item.id === leagueId,
        ) ?? season.participatingLeagues[0] ?? season.league,
    })),
    selectedSeasonId,
    selectedLeagueId: selectedLeague?.id ?? null,
    drivers,
    teams,
    races: races.map((race) => ({
      id: race.id,
      name: publicRaceTrack(race).name,
      round: race.round,
    })),
    adjustments: adjustments.map((adjustment) => ({
      ...adjustment,
      race: adjustment.race
        ? { name: publicRaceTrack(adjustment.race).name }
        : null,
    })),
  };
}

export async function getChampionshipValidationOverview() {
  const prisma = getPrismaClient();
  const seasons = await prisma.season.findMany({
    orderBy: [{ startsOn: "desc" }, { name: "asc" }],
    include: {
      league: { select: { id: true, code: true } },
      participatingLeagues: {
        select: { id: true, code: true },
        orderBy: { code: "asc" },
      },
      scoringConfigurations: {
        select: { id: true, leagueId: true },
      },
      races: {
        include: {
          resultSessions: {
            select: {
              id: true,
              leagueId: true,
              session: true,
              lockedAt: true,
            },
          },
        },
      },
      championships: {
        select: {
          leagueId: true,
          updatedAt: true,
          _count: {
            select: { driverStandings: true, teamStandings: true },
          },
        },
      },
    },
  });

  return seasons.flatMap((season) =>
    season.participatingLeagues.map((league) => {
      const missingSprintResults = season.races.filter(
        (race) =>
          race.sprint &&
          !race.resultSessions.some(
            (session) =>
              session.leagueId === league.id &&
              session.session === ResultSession.Sprint,
          ),
      ).length;
      const missingRaceResults = season.races.filter(
        (race) =>
          race.status === "COMPLETED" &&
          !race.resultSessions.some(
            (session) =>
              session.leagueId === league.id &&
              session.session === ResultSession.Race,
          ),
      ).length;
      const championship = season.championships.find(
        (item) => item.leagueId === league.id,
      );

      return {
        id: season.id,
        leagueId: league.id,
        label: `${league.code} · ${season.name}`,
        hasScoring: season.scoringConfigurations.some(
          (configuration) => configuration.leagueId === league.id,
        ),
        missingRaceResults,
        missingSprintResults,
        driverStandings:
          championship?._count.driverStandings ?? 0,
        teamStandings: championship?._count.teamStandings ?? 0,
        recalculatedAt:
          championship?.updatedAt.toISOString() ?? null,
      };
    }),
  );
}
