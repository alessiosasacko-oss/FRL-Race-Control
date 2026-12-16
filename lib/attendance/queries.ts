import "server-only";

import { cache } from "react";
import { displayDriverName } from "@/lib/archive/rows";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";
import { buildTeamAttendance, eventStartOf, signupOpensAt, signupPhase, type AttendanceRecord, type AttendanceState, type LeagueAttendance, type LineupDriver, type SignupPhase } from "./view";

/** Races stay visible a few hours after the start, so late changes can still be seen. */
const RECENT_MS = 4 * 60 * 60 * 1000;

const raceSelect = { id: true, name: true, round: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true } as const;
type RaceRow = { id: number; name: string; round: number; circuit: string | null; countryCode: string | null; mystery: boolean; scheduledAt: Date };

function track(race: RaceRow) {
  const visible = publicRaceTrack(race);
  return { name: visible.name, countryCode: visible.countryCode ?? null };
}

export type MemberTeam = { id: number; name: string; color: string; principal: boolean };

/**
 * Teams the user belongs to in the current season – as driver of the team or as (co-)principal.
 * Each gets a team channel in the menu.
 */
export const getMemberTeams = cache(async (userId: number): Promise<MemberTeam[]> => {
  const prisma = getPrismaClient();
  const [principalTeams, assignments] = await Promise.all([
    getPrincipalTeams(userId),
    prisma.driverSeasonAssignment
      .findMany({
        where: { active: true, season: { isCurrent: true }, organizationId: { not: null }, driver: { userId } },
        select: { organization: { select: { id: true, name: true, color: true } } },
      })
      .catch((): Array<{ organization: { id: number; name: string; color: string } | null }> => []),
  ]);
  const teams = new Map<number, MemberTeam>();
  for (const entry of assignments) {
    if (entry.organization) teams.set(entry.organization.id, { ...entry.organization, principal: false });
  }
  for (const team of principalTeams) teams.set(team.id, { ...team, principal: true });
  return [...teams.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
});

export type SignupPrompt = {
  scheduleId: number;
  round: number;
  trackName: string;
  countryCode: string | null;
  leagueCode: string;
  scheduledAt: string;
  teamId: number | null;
  teamName: string | null;
};

/** The sign-up that should pop up: open (from Wednesday 15:00), not started, and not answered yet. */
export const getOpenSignupPrompt = cache(async (userId: number): Promise<SignupPrompt | null> => {
  const prisma = getPrismaClient();
  const assignment = await prisma.driverSeasonAssignment
    .findFirst({
      where: { active: true, season: { isCurrent: true }, driver: { userId } },
      select: { driverId: true, leagueId: true, league: { select: { code: true } }, organization: { select: { id: true, name: true } } },
    })
    .catch(() => null);
  if (!assignment) return null;

  const now = new Date();
  const next = await prisma.raceLeagueSchedule.findFirst({
    where: { leagueId: assignment.leagueId, scheduledAt: { gt: now }, race: { season: { isCurrent: true } } },
    orderBy: { scheduledAt: "asc" },
    select: {
      id: true,
      scheduledAt: true,
      race: { select: { ...raceSelect, leagueSchedules: { select: { scheduledAt: true } } } },
      attendanceEntries: { where: { driverId: assignment.driverId, status: { in: ["REGISTERED", "DECLINED"] } }, select: { id: true } },
    },
  });
  if (!next || next.attendanceEntries.length) return null;
  const eventStart = eventStartOf(next.race.leagueSchedules.map((schedule) => schedule.scheduledAt), next.scheduledAt);
  if (signupPhase(next.scheduledAt, now, eventStart) !== "open") return null;
  const visible = track(next.race);
  return {
    scheduleId: next.id,
    round: next.race.round,
    trackName: visible.name,
    countryCode: visible.countryCode,
    leagueCode: assignment.league.code,
    scheduledAt: next.scheduledAt.toISOString(),
    teamId: assignment.organization?.id ?? null,
    teamName: assignment.organization?.name ?? null,
  };
});

export type ChannelLeague = LeagueAttendance & { phase: SignupPhase; opensAt: string };

/** Everything for the team channel: team, people, standings, the sign-up board of the selected race. */
export async function getTeamChannel(organizationId: number, viewerUserId: number, requestedRaceId: number | null) {
  const prisma = getPrismaClient();
  const organization = await prisma.teamOrganization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      color: true,
      logoUrl: true,
      seasons: {
        where: { season: { isCurrent: true } },
        select: { principal: { select: { displayName: true } }, coPrincipal: { select: { displayName: true } } },
        take: 1,
      },
    },
  });
  if (!organization) return null;

  const [assignments, standings] = await Promise.all([
    prisma.driverSeasonAssignment.findMany({
      where: { organizationId, active: true, season: { isCurrent: true } },
      select: {
        lineupStatus: true,
        league: { select: { id: true, code: true, displayOrder: true } },
        driver: { select: { id: true, name: true, number: true, imageUrl: true, userId: true } },
      },
    }),
    prisma.teamStanding
      .findMany({
        where: { team: { organizationId }, championship: { season: { isCurrent: true } } },
        select: { position: true, points: true, championship: { select: { league: { select: { code: true, displayOrder: true } } } } },
      })
      .catch((): Array<{ position: number; points: number; championship: { league: { code: string; displayOrder: number } } }> => []),
  ]);

  const lineup: LineupDriver[] = assignments.map((entry) => ({
    driverId: entry.driver.id,
    name: displayDriverName(entry.driver.name),
    number: entry.driver.number,
    imageUrl: entry.driver.imageUrl,
    leagueId: entry.league.id,
    leagueCode: entry.league.code,
    reserve: entry.lineupStatus !== "PRIMARY",
  }));
  const viewerDriverId = assignments.find((entry) => entry.driver.userId === viewerUserId)?.driver.id ?? null;
  const leagueIds = [...new Set(lineup.map((driver) => driver.leagueId))];
  const leagueOrder = new Map(assignments.map((entry) => [entry.league.id, entry.league.displayOrder]));

  const upcoming = leagueIds.length
    ? await prisma.raceLeagueSchedule.findMany({
        where: { leagueId: { in: leagueIds }, scheduledAt: { gte: new Date(Date.now() - RECENT_MS) }, race: { season: { isCurrent: true } } },
        orderBy: { scheduledAt: "asc" },
        take: 60,
        select: { raceId: true, race: { select: raceSelect } },
      })
    : [];
  const races = [...new Map(upcoming.map((schedule) => [schedule.raceId, schedule.race])).values()].slice(0, 5).map((race) => ({
    id: race.id,
    round: race.round,
    ...track(race),
    scheduledAt: race.scheduledAt.toISOString(),
  }));
  const selected = races.find((race) => race.id === requestedRaceId) ?? races[0] ?? null;

  let leagues: ChannelLeague[] = [];
  if (selected) {
    const [allSchedules, records] = await Promise.all([
      // Every league of the weekend: the earliest start decides when the sign-up opens for all.
      prisma.raceLeagueSchedule.findMany({
        where: { raceId: selected.id },
        select: { id: true, leagueId: true, scheduledAt: true, league: { select: { code: true } } },
      }),
      prisma.raceAttendance.findMany({
        where: { raceId: selected.id, driverId: { in: lineup.map((driver) => driver.driverId) } },
        select: { driverId: true, status: true, changeReason: true, changedAt: true, changeSource: true },
      }),
    ]);
    const eventStart = eventStartOf(allSchedules.map((schedule) => schedule.scheduledAt), selected.scheduledAt);
    const schedules = allSchedules.filter((schedule) => leagueIds.includes(schedule.leagueId));
    const board = buildTeamAttendance(
      schedules
        .sort((a, b) => (leagueOrder.get(a.leagueId) ?? 0) - (leagueOrder.get(b.leagueId) ?? 0) || a.league.code.localeCompare(b.league.code, "de", { numeric: true }))
        .map((schedule) => ({ scheduleId: schedule.id, leagueId: schedule.leagueId, leagueCode: schedule.league.code, scheduledAt: schedule.scheduledAt.toISOString() })),
      lineup,
      records.map(
        (record): AttendanceRecord => ({
          driverId: record.driverId,
          status: record.status as AttendanceState,
          reason: record.changeReason,
          changedAt: record.changedAt.toISOString(),
          source: record.changeSource,
        }),
      ),
    );
    const opensAt = signupOpensAt(eventStart).toISOString();
    leagues = board.map((league) => ({ ...league, phase: signupPhase(league.scheduledAt, new Date(), eventStart), opensAt }));
  }

  const season = organization.seasons[0];
  return {
    organization: { id: organization.id, name: organization.name, color: organization.color, logoUrl: organization.logoUrl },
    principal: season?.principal?.displayName ? displayDriverName(season.principal.displayName) : null,
    coPrincipal: season?.coPrincipal?.displayName ? displayDriverName(season.coPrincipal.displayName) : null,
    lineup,
    standings: standings
      .sort((a, b) => a.championship.league.displayOrder - b.championship.league.displayOrder)
      .map((standing) => ({ leagueCode: standing.championship.league.code, position: standing.position, points: standing.points })),
    viewerDriverId,
    races,
    selected,
    leagues,
  };
}

/** Earliest league start of a race weekend (decides when the sign-up opens for every league). */
export async function raceEventStart(raceId: number, fallback: Date): Promise<Date> {
  const result = await getPrismaClient().raceLeagueSchedule.aggregate({ where: { raceId }, _min: { scheduledAt: true } });
  return result._min.scheduledAt ?? fallback;
}
