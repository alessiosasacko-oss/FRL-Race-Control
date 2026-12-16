import "server-only";

import { displayDriverName } from "@/lib/archive/rows";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import { buildTeamAttendance, type AttendanceRecord, type AttendanceState, type LeagueAttendance, type LineupDriver } from "./view";

/** Races stay on the list a few hours after the start, so a late change can still be seen. */
const RECENT_MS = 4 * 60 * 60 * 1000;

const raceSelect = { id: true, name: true, round: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true } as const;

type RaceRow = { id: number; name: string; round: number; circuit: string | null; countryCode: string | null; mystery: boolean; scheduledAt: Date };

function track(race: RaceRow) {
  const visible = publicRaceTrack(race);
  return { name: visible.name, countryCode: visible.countryCode ?? null };
}

export type DriverSignup = {
  scheduleId: number;
  raceId: number;
  round: number;
  trackName: string;
  countryCode: string | null;
  leagueCode: string;
  scheduledAt: string;
  status: AttendanceState;
  reason: string | null;
};

/** The signed-in driver: next races of their league with their own answer. */
export async function getDriverSignups(userId: number) {
  const prisma = getPrismaClient();
  const driver = await prisma.driver.findUnique({
    where: { userId },
    select: {
      id: true,
      name: true,
      seasonAssignments: {
        where: { active: true, season: { isCurrent: true } },
        select: { leagueId: true, lineupStatus: true, league: { select: { code: true } }, organization: { select: { name: true, color: true } } },
      },
    },
  });
  if (!driver) return { driver: null, assignment: null, races: [] as DriverSignup[] };
  const assignment = driver.seasonAssignments[0] ?? null;
  if (!assignment) return { driver: { id: driver.id, name: driver.name }, assignment: null, races: [] as DriverSignup[] };

  const schedules = await prisma.raceLeagueSchedule.findMany({
    where: { leagueId: assignment.leagueId, scheduledAt: { gte: new Date(Date.now() - RECENT_MS) }, race: { season: { isCurrent: true } } },
    orderBy: { scheduledAt: "asc" },
    take: 6,
    select: {
      id: true,
      scheduledAt: true,
      race: { select: raceSelect },
      attendanceEntries: { where: { driverId: driver.id }, select: { status: true, changeReason: true } },
    },
  });

  return {
    driver: { id: driver.id, name: driver.name },
    assignment: {
      leagueCode: assignment.league.code,
      reserve: assignment.lineupStatus !== "PRIMARY",
      teamName: assignment.organization?.name ?? null,
      teamColor: assignment.organization?.color ?? null,
    },
    races: schedules.map((schedule): DriverSignup => {
      const visible = track(schedule.race);
      const own = schedule.attendanceEntries[0];
      return {
        scheduleId: schedule.id,
        raceId: schedule.race.id,
        round: schedule.race.round,
        trackName: visible.name,
        countryCode: visible.countryCode,
        leagueCode: assignment.league.code,
        scheduledAt: schedule.scheduledAt.toISOString(),
        status: (own?.status ?? "NO_RESPONSE") as AttendanceState,
        reason: own?.changeReason ?? null,
      };
    }),
  };
}

/** A team's drivers for the selected race (default: the next one), per league. */
export async function getTeamAttendance(organizationId: number, requestedRaceId: number | null) {
  const prisma = getPrismaClient();
  const organization = await prisma.teamOrganization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, color: true, logoUrl: true } });
  if (!organization) return null;

  const assignments = await prisma.driverSeasonAssignment.findMany({
    where: { organizationId, active: true, season: { isCurrent: true } },
    select: {
      lineupStatus: true,
      league: { select: { id: true, code: true, displayOrder: true } },
      driver: { select: { id: true, name: true, number: true, imageUrl: true } },
    },
  });
  const lineup: LineupDriver[] = assignments.map((entry) => ({
    driverId: entry.driver.id,
    // "Jannik Fränzel F1 CoTC" → "Jannik Fränzel": league and role are shown on the page anyway.
    name: displayDriverName(entry.driver.name),
    number: entry.driver.number,
    imageUrl: entry.driver.imageUrl,
    leagueId: entry.league.id,
    leagueCode: entry.league.code,
    reserve: entry.lineupStatus !== "PRIMARY",
  }));
  const leagueIds = [...new Set(lineup.map((driver) => driver.leagueId))];
  const leagueOrder = new Map(assignments.map((entry) => [entry.league.id, entry.league.displayOrder]));

  const upcoming = leagueIds.length
    ? await prisma.raceLeagueSchedule.findMany({
        where: { leagueId: { in: leagueIds }, scheduledAt: { gte: new Date(Date.now() - RECENT_MS) }, race: { season: { isCurrent: true } } },
        orderBy: { scheduledAt: "asc" },
        take: 60,
        select: { raceId: true, scheduledAt: true, race: { select: raceSelect } },
      })
    : [];
  // One entry per race weekend for the race picker (next five).
  const races = [...new Map(upcoming.map((schedule) => [schedule.raceId, schedule.race])).values()].slice(0, 5).map((race) => ({
    id: race.id,
    round: race.round,
    ...track(race),
    scheduledAt: race.scheduledAt.toISOString(),
  }));
  const selected = races.find((race) => race.id === requestedRaceId) ?? races[0] ?? null;
  if (!selected) return { organization, lineup, races, selected: null, leagues: [] as LeagueAttendance[] };

  const [schedules, records] = await Promise.all([
    prisma.raceLeagueSchedule.findMany({
      where: { raceId: selected.id, leagueId: { in: leagueIds } },
      select: { id: true, leagueId: true, scheduledAt: true, league: { select: { code: true } } },
    }),
    prisma.raceAttendance.findMany({
      where: { raceId: selected.id, driverId: { in: lineup.map((driver) => driver.driverId) } },
      select: { driverId: true, status: true, changeReason: true, changedAt: true, changeSource: true },
    }),
  ]);

  const leagues = buildTeamAttendance(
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
  return { organization, lineup, races, selected, leagues };
}
