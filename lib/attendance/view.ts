// Race sign-ups: who of a team is in, who is out, who has not answered (pure, testable).

export type AttendanceState = "REGISTERED" | "DECLINED" | "NO_RESPONSE";

export type LineupDriver = {
  driverId: number;
  name: string;
  number: number;
  imageUrl: string | null;
  leagueId: number;
  leagueCode: string;
  reserve: boolean;
};

export type AttendanceRecord = {
  driverId: number;
  status: AttendanceState;
  reason: string | null;
  changedAt: string;
  source: string;
};

export type LeagueSchedule = { scheduleId: number; leagueId: number; leagueCode: string; scheduledAt: string };

export type AttendanceRow = LineupDriver & { status: AttendanceState; reason: string | null; changedAt: string | null; source: string | null };

export type LeagueAttendance = LeagueSchedule & {
  drivers: AttendanceRow[];
  counts: { registered: number; declined: number; open: number };
  /** Regular drivers who are in – a full team usually needs two. */
  regularIn: number;
};

const ORDER: Record<AttendanceState, number> = { DECLINED: 0, NO_RESPONSE: 1, REGISTERED: 2 };

/**
 * One block per league of the team for the selected race. Regular drivers first, reserves after;
 * within them: cancelled, then no answer, then in – what the team principal must act on comes first.
 */
export function buildTeamAttendance(schedules: readonly LeagueSchedule[], lineup: readonly LineupDriver[], records: readonly AttendanceRecord[]): LeagueAttendance[] {
  const byDriver = new Map(records.map((record) => [record.driverId, record]));
  return schedules
    .map((schedule) => {
      const drivers = lineup
        .filter((driver) => driver.leagueId === schedule.leagueId)
        .map((driver): AttendanceRow => {
          const record = byDriver.get(driver.driverId);
          return { ...driver, status: record?.status ?? "NO_RESPONSE", reason: record?.reason ?? null, changedAt: record?.changedAt ?? null, source: record?.source ?? null };
        })
        .sort((a, b) => Number(a.reserve) - Number(b.reserve) || ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, "de"));
      return {
        ...schedule,
        drivers,
        counts: {
          registered: drivers.filter((driver) => driver.status === "REGISTERED").length,
          declined: drivers.filter((driver) => driver.status === "DECLINED").length,
          open: drivers.filter((driver) => driver.status === "NO_RESPONSE").length,
        },
        regularIn: drivers.filter((driver) => !driver.reserve && driver.status === "REGISTERED").length,
      };
    })
    .filter((league) => league.drivers.length > 0);
}

/** Drivers can change their answer until the race of their league starts. */
export function signupOpen(scheduledAt: string | Date, now: Date = new Date()): boolean {
  return new Date(scheduledAt).getTime() > now.getTime();
}

export const attendanceLabels: Record<AttendanceState, string> = {
  REGISTERED: "Dabei",
  DECLINED: "Abgesagt",
  NO_RESPONSE: "Keine Antwort",
};
