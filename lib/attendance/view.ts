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

// ── When does the sign-up open? Every Wednesday 15:00 (German time) for the next race. ──

const ZONE = "Europe/Berlin";
const DAY_MS = 24 * 60 * 60 * 1000;
export const SIGNUP_WEEKDAY = 3; // Wednesday
export const SIGNUP_HOUR = 15;

const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  weekday: "short",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function berlinParts(date: Date) {
  const parts = Object.fromEntries(partsFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: WEEKDAYS.indexOf(parts.weekday),
  };
}

/** A wall-clock time in Germany as an instant (handles summer and winter time). */
function berlinTime(year: number, month: number, day: number, hour: number): Date {
  const wanted = Date.UTC(year, month - 1, day, hour, 0);
  let guess = wanted;
  for (let step = 0; step < 2; step += 1) {
    const seen = berlinParts(new Date(guess));
    const shown = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute);
    guess += wanted - shown;
  }
  return new Date(guess);
}

/**
 * The sign-up for a race opens on the last Wednesday 15:00 that is at least a day before the start –
 * i.e. the Wednesday after the previous weekly race.
 */
export function signupOpensAt(raceStart: Date | string): Date {
  const start = new Date(raceStart);
  const local = berlinParts(start);
  const back = (local.weekday - SIGNUP_WEEKDAY + 7) % 7;
  let opens = berlinTime(local.year, local.month, local.day - back, SIGNUP_HOUR);
  if (opens.getTime() > start.getTime() - DAY_MS) opens = berlinTime(local.year, local.month, local.day - back - 7, SIGNUP_HOUR);
  return opens;
}

export type SignupPhase = "upcoming" | "open" | "closed";

/**
 * A race weekend opens for every league at once: on the Wednesday before the earliest league start
 * (eventStart). Each league closes with its own start.
 */
export function signupPhase(leagueStart: Date | string, now: Date = new Date(), eventStart: Date | string = leagueStart): SignupPhase {
  if (!signupOpen(leagueStart, now)) return "closed";
  return signupOpensAt(eventStart).getTime() <= now.getTime() ? "open" : "upcoming";
}

/** Earliest start of a race weekend over all its leagues. */
export function eventStartOf(starts: ReadonlyArray<Date | string>, fallback: Date | string): Date {
  const times = starts.map((start) => new Date(start).getTime()).filter(Number.isFinite);
  return new Date(times.length ? Math.min(...times) : new Date(fallback).getTime());
}
