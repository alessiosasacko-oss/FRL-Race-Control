"use server";

import { revalidatePath } from "next/cache";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser, type AuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";
import { raceEventStart } from "./queries";
import { signupOpensAt, signupPhase, type AttendanceState } from "./view";

export type AttendanceActionState = { status: "idle" | "success" | "error"; message: string };

const STATES: AttendanceState[] = ["REGISTERED", "DECLINED", "NO_RESPONSE"];
const ROLE_PRIORITY = ["SUPER_ADMIN", "ADMIN", "CO_OWNER", "TEAM_PRINCIPAL", "CO_TEAM_PRINCIPAL", "DRIVER"] as const;

function numberFrom(formData: FormData, key: string): number | null {
  const value = Number(formData.get(key));
  return Number.isInteger(value) && value > 0 ? value : null;
}

function stateFrom(formData: FormData, allowOpen: boolean): AttendanceState | null {
  const value = String(formData.get("status") ?? "") as AttendanceState;
  if (!STATES.includes(value)) return null;
  return value === "NO_RESPONSE" && !allowOpen ? null : value;
}

function reasonFrom(formData: FormData, status: AttendanceState): string | null {
  if (status !== "DECLINED") return null;
  const text = String(formData.get("reason") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return text || null;
}

function actorRole(user: AuthenticatedUser): (typeof ROLE_PRIORITY)[number] {
  return ROLE_PRIORITY.find((role) => (user.roles as readonly string[]).includes(role)) ?? "DRIVER";
}

const opensFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

// The pop-up lives in the app shell, so the whole app is refreshed after an answer.
function refresh() {
  revalidatePath("/", "layout");
}

/** Saves an answer and writes the change into the attendance log, in one transaction. */
async function saveAttendance(input: {
  user: AuthenticatedUser;
  schedule: { id: number; raceId: number; leagueId: number };
  driverId: number;
  status: AttendanceState;
  reason: string | null;
  source: "DRIVER" | "TEAM_PRINCIPAL" | "ADMIN";
}) {
  const prisma = getPrismaClient();
  await prisma.$transaction(async (tx) => {
    const previous = await tx.raceAttendance.findUnique({
      where: { raceId_driverId: { raceId: input.schedule.raceId, driverId: input.driverId } },
      select: { status: true },
    });
    const saved = await tx.raceAttendance.upsert({
      where: { raceId_driverId: { raceId: input.schedule.raceId, driverId: input.driverId } },
      create: {
        raceId: input.schedule.raceId,
        leagueScheduleId: input.schedule.id,
        driverId: input.driverId,
        submittedByUserId: input.user.id,
        status: input.status,
        changeSource: input.source,
        changeReason: input.reason,
      },
      update: {
        leagueScheduleId: input.schedule.id,
        submittedByUserId: input.user.id,
        status: input.status,
        changeSource: input.source,
        changeReason: input.reason,
        changedAt: new Date(),
      },
      select: { id: true },
    });
    await tx.attendanceAudit.create({
      data: {
        attendanceId: saved.id,
        leagueScheduleId: input.schedule.id,
        raceId: input.schedule.raceId,
        leagueId: input.schedule.leagueId,
        driverId: input.driverId,
        changedByUserId: input.user.id,
        actorRole: actorRole(input.user),
        source: input.source,
        previousStatus: previous?.status ?? "NO_RESPONSE",
        newStatus: input.status,
        reason: input.reason,
      },
    });
  });
}

/** Driver: "Dabei" / "Nicht dabei" for a race of their own league, until it starts. */
export async function setMyAttendanceAction(_previous: AttendanceActionState, formData: FormData): Promise<AttendanceActionState> {
  const user = await requireAuthenticatedUser();
  const scheduleId = numberFrom(formData, "scheduleId");
  const status = stateFrom(formData, false);
  if (!scheduleId || !status) return { status: "error", message: "Ungültige Anmeldung." };

  const prisma = getPrismaClient();
  const [driver, schedule] = await Promise.all([
    prisma.driver.findUnique({ where: { userId: user.id }, select: { id: true } }),
    prisma.raceLeagueSchedule.findUnique({ where: { id: scheduleId }, select: { id: true, raceId: true, leagueId: true, scheduledAt: true, race: { select: { season: { select: { isCurrent: true } } } } } }),
  ]);
  if (!driver) return { status: "error", message: "Dein Konto ist noch keinem Fahrer zugeordnet." };
  if (!schedule || !schedule.race.season.isCurrent) return { status: "error", message: "Dieses Rennen gibt es nicht (mehr)." };
  const eventStart = await raceEventStart(schedule.raceId, schedule.scheduledAt);
  const phase = signupPhase(schedule.scheduledAt, new Date(), eventStart);
  if (phase === "closed") return { status: "error", message: "Das Rennen hat schon begonnen – Änderungen nur noch über deinen Teamchef." };
  if (phase === "upcoming") return { status: "error", message: `Die Anmeldung öffnet am ${opensFormat.format(signupOpensAt(eventStart))} Uhr.` };

  const assignment = await prisma.driverSeasonAssignment.findFirst({
    where: { driverId: driver.id, leagueId: schedule.leagueId, active: true, season: { isCurrent: true } },
    select: { id: true },
  });
  if (!assignment) return { status: "error", message: "Du fährst in dieser Saison nicht in dieser Liga." };

  await saveAttendance({ user, schedule, driverId: driver.id, status, reason: reasonFrom(formData, status), source: "DRIVER" });
  refresh();
  return { status: "success", message: status === "REGISTERED" ? "Du bist angemeldet." : "Abmeldung gespeichert." };
}

/** Team principal / co-principal (or race control): set the answer for a driver of the team. */
export async function setTeamAttendanceAction(_previous: AttendanceActionState, formData: FormData): Promise<AttendanceActionState> {
  const user = await requireAuthenticatedUser();
  const organizationId = numberFrom(formData, "organizationId");
  const scheduleId = numberFrom(formData, "scheduleId");
  const driverId = numberFrom(formData, "driverId");
  const status = stateFrom(formData, true);
  if (!organizationId || !scheduleId || !driverId || !status) return { status: "error", message: "Ungültige Eingabe." };

  const principal = (await getPrincipalTeams(user.id)).some((team) => team.id === organizationId);
  const staff = hasPermission(user.roles, Permission.ManageResults);
  if (!principal && !staff) return { status: "error", message: "Nur Teamchef und Co-Teamchef dürfen Anmeldungen des Teams ändern." };

  const prisma = getPrismaClient();
  const schedule = await prisma.raceLeagueSchedule.findUnique({ where: { id: scheduleId }, select: { id: true, raceId: true, leagueId: true, scheduledAt: true } });
  if (!schedule) return { status: "error", message: "Dieses Rennen gibt es nicht (mehr)." };
  // Before Wednesday 15:00 nobody can answer – not even the team principal. After the start corrections stay possible.
  const eventStart = await raceEventStart(schedule.raceId, schedule.scheduledAt);
  if (signupPhase(schedule.scheduledAt, new Date(), eventStart) === "upcoming") {
    return { status: "error", message: `Die Anmeldung öffnet am ${opensFormat.format(signupOpensAt(eventStart))} Uhr.` };
  }
  const assignment = await prisma.driverSeasonAssignment.findFirst({
    where: { driverId, organizationId, leagueId: schedule.leagueId, active: true, season: { isCurrent: true } },
    select: { id: true },
  });
  if (!assignment) return { status: "error", message: "Dieser Fahrer gehört in dieser Liga nicht zum Team." };

  await saveAttendance({ user, schedule, driverId, status, reason: reasonFrom(formData, status), source: principal ? "TEAM_PRINCIPAL" : "ADMIN" });
  refresh();
  return { status: "success", message: "Gespeichert." };
}
