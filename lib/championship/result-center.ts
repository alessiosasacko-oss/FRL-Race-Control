import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { isMysteryTrackRevealed } from "@/lib/races/visibility";
import { ResultPublicationStatus, ResultSession } from "@/domain";
import { resultWorkspaceStatus, type ResultWorkspaceStatus } from "./result-workspace";

export type ResultCenterLeague = {
  id: number;
  code: string;
  name: string;
  color: string | null;
  /** Status per session of the weekend (Qualifying, optional Sprint, Race). */
  sessions: Array<{ session: ResultSession; status: ResultWorkspaceStatus }>;
};

export type ResultCenterRace = {
  id: number;
  round: number;
  name: string;
  circuit: string | null;
  countryCode: string | null;
  scheduledAt: string;
  timezone: string;
  sprint: boolean;
  leagues: ResultCenterLeague[];
};

export type ResultCenterSeason = { id: number; name: string; archived: boolean };

/** Sessions of a weekend in the order they are driven. */
export function weekendSessions(sprint: boolean): ResultSession[] {
  return [ResultSession.Qualifying, ...(sprint ? [ResultSession.Sprint] : []), ResultSession.Race];
}

/**
 * Season shown in the Ergebnis-Center: the active one (isCurrent). An explicit season id is only
 * honoured for deep links, e.g. from the season archive.
 */
export async function getResultCenterSeason(seasonId?: number): Promise<ResultCenterSeason | null> {
  const prisma = getPrismaClient();
  const select = { id: true, name: true, archivedAt: true } as const;
  const season = (seasonId ? await prisma.season.findUnique({ where: { id: seasonId }, select }) : null)
    ?? await prisma.season.findFirst({ where: { isCurrent: true }, orderBy: { startsOn: "desc" }, select })
    ?? await prisma.season.findFirst({ where: { archivedAt: null }, orderBy: { startsOn: "desc" }, select });
  return season ? { id: season.id, name: season.name, archived: season.archivedAt !== null } : null;
}

/** All race weekends of a season with the result status of every league and session. */
export async function getResultCenterRaces(seasonId: number): Promise<ResultCenterRace[]> {
  const races = await getPrismaClient().race.findMany({
    where: { seasonId },
    orderBy: [{ round: "asc" }, { scheduledAt: "asc" }],
    select: {
      id: true, round: true, name: true, circuit: true, countryCode: true, scheduledAt: true, sprint: true, mystery: true,
      leagueSchedules: { select: { leagueId: true, scheduledAt: true, timezone: true }, orderBy: { scheduledAt: "asc" } },
      season: { select: { participatingLeagues: { where: { active: true }, select: { id: true, code: true, name: true, color: true, displayOrder: true }, orderBy: [{ displayOrder: "asc" }, { code: "asc" }] } } },
      resultSessions: { select: { leagueId: true, session: true, publicationStatus: true } },
    },
  });
  return races.map((race) => {
    const schedule = race.leagueSchedules[0];
    const scheduledAt = schedule?.scheduledAt ?? race.scheduledAt;
    const revealed = isMysteryTrackRevealed({ mystery: race.mystery, scheduledAt });
    const sessions = weekendSessions(race.sprint);
    return {
      id: race.id,
      round: race.round,
      name: revealed ? race.name : "Mystery Track",
      circuit: revealed ? race.circuit : null,
      countryCode: revealed ? race.countryCode : null,
      scheduledAt: scheduledAt.toISOString(),
      timezone: schedule?.timezone ?? "Europe/Berlin",
      sprint: race.sprint,
      leagues: race.season.participatingLeagues.map((league) => {
        const leagueSessions = race.resultSessions
          .filter((entry) => entry.leagueId === league.id)
          .map((entry) => ({ session: entry.session as ResultSession, publicationStatus: entry.publicationStatus as ResultPublicationStatus }));
        return {
          id: league.id, code: league.code, name: league.name, color: league.color,
          sessions: sessions.map((session) => ({ session, status: resultWorkspaceStatus(leagueSessions, session) })),
        };
      }),
    };
  });
}

/** Overall state of a league's weekend or a whole race: everything live, something started, or nothing. */
export function combinedStatus(statuses: readonly ResultWorkspaceStatus[]): ResultWorkspaceStatus {
  if (statuses.length && statuses.every((status) => status === "PUBLISHED")) return "PUBLISHED";
  return statuses.some((status) => status !== "NOT_STARTED") ? "DRAFT" : "NOT_STARTED";
}
