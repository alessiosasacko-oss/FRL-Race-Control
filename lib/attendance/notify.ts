import "server-only";

import { NotificationPriority, NotificationType } from "@/domain";
import { getPrismaClient } from "@/lib/db/prisma";
import { createNotifications } from "@/lib/notifications/service";
import { publicRaceTrack } from "@/lib/races/visibility";
import { eventStartOf, signupOpensAt, signupPhase } from "./view";

/** Only sign-ups that opened in the last day and a half are announced (the cron runs every Wednesday). */
const ANNOUNCE_WINDOW_MS = 36 * 60 * 60 * 1000;
const LOOKAHEAD_MS = 16 * 24 * 60 * 60 * 1000;

/**
 * Wednesday 15:00: tell every driver whose next race just opened for sign-up – unless they already answered.
 * One notification per driver and race (dedupe key), so running it twice sends nothing twice.
 */
export async function announceOpenSignups(now: Date = new Date()): Promise<{ races: number; notified: number }> {
  const prisma = getPrismaClient();
  const schedules = await prisma.raceLeagueSchedule.findMany({
    where: { scheduledAt: { gt: now, lte: new Date(now.getTime() + LOOKAHEAD_MS) }, race: { season: { isCurrent: true } }, league: { active: true } },
    select: {
      id: true,
      raceId: true,
      leagueId: true,
      scheduledAt: true,
      league: { select: { code: true } },
      race: {
        select: {
          id: true, name: true, round: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true, seasonId: true,
          leagueSchedules: { select: { scheduledAt: true } },
        },
      },
    },
  });

  let races = 0;
  let notified = 0;
  for (const schedule of schedules) {
    // The whole weekend opens at once – on the Wednesday before its earliest league race.
    const eventStart = eventStartOf(schedule.race.leagueSchedules.map((entry) => entry.scheduledAt), schedule.scheduledAt);
    if (signupPhase(schedule.scheduledAt, now, eventStart) !== "open") continue;
    if (now.getTime() - signupOpensAt(eventStart).getTime() > ANNOUNCE_WINDOW_MS) continue;
    races += 1;

    const [assignments, answered] = await Promise.all([
      prisma.driverSeasonAssignment.findMany({
        where: { leagueId: schedule.leagueId, seasonId: schedule.race.seasonId, active: true, organizationId: { not: null }, driver: { userId: { not: null } } },
        select: { organizationId: true, driver: { select: { id: true, userId: true } } },
      }),
      prisma.raceAttendance.findMany({
        where: { raceId: schedule.raceId, status: { in: ["REGISTERED", "DECLINED"] } },
        select: { driverId: true },
      }),
    ]);
    const done = new Set(answered.map((entry) => entry.driverId));
    const byTeam = new Map<number, number[]>();
    for (const entry of assignments) {
      if (!entry.organizationId || !entry.driver.userId || done.has(entry.driver.id)) continue;
      byTeam.set(entry.organizationId, [...(byTeam.get(entry.organizationId) ?? []), entry.driver.userId]);
    }

    const track = publicRaceTrack(schedule.race, now);
    for (const [organizationId, userIds] of byTeam) {
      await createNotifications(
        prisma,
        userIds,
        {
          type: NotificationType.RaceReminder,
          priority: NotificationPriority.High,
          title: `Anmeldung offen: R${schedule.race.round} ${track.name} (${schedule.league.code})`,
          message: "Bist du dabei? Sag es im Team-Channel – bis zum Rennstart.",
          href: `/teamchannel/${organizationId}`,
          relatedEntity: { type: "Race", id: schedule.race.id },
          dedupeKey: `signup-open:${schedule.id}`,
        },
        // In the app, as push and – for everyone who switched e-mails on – by mail.
        { allowEmail: true, allowDiscord: false },
      );
      notified += userIds.length;
    }
  }
  return { races, notified };
}
