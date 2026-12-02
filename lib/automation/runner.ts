import "server-only";
import {
  AutomationJobType,
  NotificationPriority,
  NotificationType,
} from "@/domain";
import {
  AutomationJobStatus as PrismaJobStatus,
  AutomationJobType as PrismaJobType,
  type Prisma,
} from "@/generated/prisma/client";
import { publishDueAnnouncements } from "@/lib/announcements/service";
import { processDiscordOutbox } from "@/lib/discord/outbox";
import { deliverPendingPushNotifications } from "@/lib/push/delivery";
import { processEmailOutbox } from "@/lib/email/outbox";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  createNotifications,
  leagueUserIds,
} from "@/lib/notifications/service";
import { logger } from "@/lib/observability/logger";
import { processPendingResultGraphics } from "@/lib/graphics/result-graphic-service";
import { recoverPublishedRaceFinances } from "@/lib/finance/automation";
import { processFinanceDiscordOutbox } from "@/lib/finance/discord";
import { publicRaceTrack } from "@/lib/races/visibility";
import { cleanupMobileAuthRecords } from "@/lib/mobile-api/auth/cleanup";

type JobDefinition = {
  type: AutomationJobType;
  name: string;
  intervalMinutes: number;
};

const jobDefinitions: readonly JobDefinition[] = [
  { type: AutomationJobType.UpcomingRaceReminders, name: "Rennwochenend-Erinnerungen", intervalMinutes: 60 },
  { type: AutomationJobType.ChampionshipVerification, name: "Meisterschaftsprüfung", intervalMinutes: 360 },
  { type: AutomationJobType.NotificationCleanup, name: "Benachrichtigungs-Bereinigung", intervalMinutes: 1440 },
  { type: AutomationJobType.EmailQueue, name: "E-Mail- & Push-Outbox", intervalMinutes: 5 },
  { type: AutomationJobType.DiscordQueue, name: "Discord-Outbox", intervalMinutes: 2 },
  { type: AutomationJobType.MysteryRacePublication, name: "Mystery-Race-Veröffentlichung", intervalMinutes: 30 },
  { type: AutomationJobType.StatisticsRefresh, name: "Statistik-Aktualisierung", intervalMinutes: 60 },
  { type: AutomationJobType.AnnouncementPublication, name: "Geplante Mitteilungen", intervalMinutes: 2 },
  { type: AutomationJobType.FinanceReconciliation, name: "Tägliche Finance-Wiederherstellung", intervalMinutes: 1440 },
] as const;

export async function ensureAutomationJobs(): Promise<void> {
  const prisma = getPrismaClient();
  await prisma.automationJob.updateMany({
    where: { type: PrismaJobType.ATTENDANCE_REMINDERS },
    data: { enabled: false },
  });
  // Old app → Discord role push. Retired: Discord is the source of truth now (member sync Discord → app).
  await prisma.automationJob.updateMany({
    where: { type: PrismaJobType.DISCORD_ROLE_SYNC },
    data: { enabled: false },
  });
  for (const definition of jobDefinitions) {
    await prisma.automationJob.upsert({
      where: { type: definition.type as PrismaJobType },
      update: {
        name: definition.name,
        intervalMinutes: definition.intervalMinutes,
      },
      create: {
        type: definition.type as PrismaJobType,
        name: definition.name,
        intervalMinutes: definition.intervalMinutes,
        nextRunAt: new Date(),
      },
    });
  }
}

async function upcomingRaceReminders() {
  const prisma = getPrismaClient();
  const now = new Date();
  const until = new Date(now.getTime() + 36 * 60 * 60 * 1000);
  const schedules = await prisma.raceLeagueSchedule.findMany({
    where: {
      scheduledAt: { gt: now, lte: until },
      race: { status: "SCHEDULED" },
    },
    include: {
      league: true,
      race: {
        include: {
          season: { select: { name: true } },
        },
      },
    },
  });

  for (const schedule of schedules) {
    const race = schedule.race;
    const league = schedule.league;
    const track = publicRaceTrack(race, now);
    const recipients = await leagueUserIds(prisma, league.id);
    await createNotifications(
      prisma,
      recipients,
      {
        type: NotificationType.RaceReminder,
        priority: NotificationPriority.High,
        title: `${league.name}: Rennwochenende`,
        message: `${track.name}${track.circuit ? ` auf ${track.circuit}` : ""} startet am ${new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: schedule.timezone }).format(schedule.scheduledAt)}.`,
        href: `/calendar?raceId=${race.id}&leagueId=${league.id}`,
        relatedEntity: { type: "Race", id: race.id },
        dedupeKey: `race-weekend:${race.id}:${league.id}`,
      },
      {
        leagueId: league.id,
        discordContext: {
          league: league.name,
          season: race.season.name,
          race: track.name,
          track: track.circuit ?? "Mystery Track",
        },
      },
    );
  }
  return { races: schedules.length };
}

async function verifyChampionships() {
  const prisma = getPrismaClient();
  const championships = await prisma.championship.findMany({
    include: {
      season: { select: { active: true } },
      driverStandings: { select: { position: true } },
      teamStandings: { select: { position: true } },
    },
  });
  const issues = championships.filter((championship) => {
    const driverPositions = championship.driverStandings
      .map((standing) => standing.position)
      .sort((a, b) => a - b);
    const teamPositions = championship.teamStandings
      .map((standing) => standing.position)
      .sort((a, b) => a - b);
    return (
      driverPositions.some((position, index) => position !== index + 1) ||
      teamPositions.some((position, index) => position !== index + 1)
    );
  });
  if (issues.length > 0) {
    throw new Error(
      `Invalid standing positions in championships: ${issues.map((item) => item.id).join(", ")}`,
    );
  }
  return { checked: championships.length, issues: 0 };
}

async function cleanupNotifications() {
  const prisma = getPrismaClient();
  const notificationCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const eventCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [notifications, webhooks] = await prisma.$transaction([
    prisma.notification.deleteMany({
      where: { archivedAt: { lt: notificationCutoff } },
    }),
    prisma.webhookEvent.deleteMany({
      where: { status: "PROCESSED", processedAt: { lt: eventCutoff } },
    }),
  ]);
  const mobileAuth = await cleanupMobileAuthRecords();
  return {
    deletedNotifications: notifications.count,
    deletedWebhookEvents: webhooks.count,
    deletedMobileAuthorizationCodes: mobileAuth.authorizationCodes,
    deletedMobileOAuthAttempts: mobileAuth.oauthAttempts,
    deletedMobileSessions: mobileAuth.sessions,
  };
}

async function publishMysteryRaces() {
  const prisma = getPrismaClient();
  const cutoff = new Date(Date.now() + 60 * 60 * 1000);
  const races = await prisma.race.findMany({
    where: {
      mystery: true,
      status: "SCHEDULED",
      scheduledAt: { lte: cutoff },
      circuit: { not: null },
      countryCode: { not: null },
    },
    include: {
      season: {
        include: {
          participatingLeagues: {
            where: { active: true },
            orderBy: { code: "asc" },
          },
        },
      },
    },
  });
  for (const race of races) {
    for (const league of race.season.participatingLeagues) {
      const recipients = await leagueUserIds(prisma, league.id);
      await createNotifications(
        prisma,
        recipients,
        {
          type: NotificationType.NewRace,
          priority: NotificationPriority.High,
          title: `Mystery Track enthüllt: ${race.name}`,
          message: `Gefahren wird auf ${race.circuit}.`,
          href: `/calendar?raceId=${race.id}`,
          relatedEntity: { type: "Race", id: race.id },
          dedupeKey: `mystery-published:${race.id}:${league.id}`,
        },
        {
          leagueId: league.id,
          discordContext: {
            league: league.name,
            season: race.season.name,
            race: race.name,
            track: race.circuit,
          },
        },
      );
    }
  }
  return { published: races.length };
}

async function refreshStatistics() {
  const prisma = getPrismaClient();
  const [activeUsers, upcomingRaces, pendingDeliveries] =
    await prisma.$transaction([
      prisma.user.count({ where: { active: true } }),
      prisma.race.count({
        where: { status: "SCHEDULED", scheduledAt: { gte: new Date() } },
      }),
      prisma.discordDelivery.count({
        where: { status: { in: ["PENDING", "FAILED"] } },
      }),
    ]);
  return { activeUsers, upcomingRaces, pendingDeliveries };
}

async function executeJob(
  type: AutomationJobType,
): Promise<Prisma.InputJsonValue> {
  switch (type) {
    case AutomationJobType.AttendanceReminders:
      return { retired: true };
    case AutomationJobType.UpcomingRaceReminders:
      return upcomingRaceReminders();
    case AutomationJobType.ChampionshipVerification:
      return verifyChampionships();
    case AutomationJobType.NotificationCleanup:
      return cleanupNotifications();
    case AutomationJobType.EmailQueue:
      return { email: await processEmailOutbox(), push: await deliverPendingPushNotifications() };
    case AutomationJobType.DiscordQueue:
      return {
        graphics: await processPendingResultGraphics(),
        finance: await processFinanceDiscordOutbox(),
        discord: await processDiscordOutbox(),
      };
    case AutomationJobType.MysteryRacePublication:
      return publishMysteryRaces();
    case AutomationJobType.StatisticsRefresh:
      return refreshStatistics();
    case AutomationJobType.AnnouncementPublication:
      return publishDueAnnouncements();
    case AutomationJobType.DiscordRoleSync:
      // Retired: would push app roles to Discord and fight the Discord → app member sync.
      return { retired: true };
    case AutomationJobType.FinanceReconciliation:
      return recoverPublishedRaceFinances();
  }
}

const OPPORTUNISTIC_INTERVAL_MS = 60_000;
let lastOpportunisticRun = 0;

/**
 * Runs due jobs in the background while people use the app (Vercel Hobby crons only run once a day).
 * Cheap when nothing is due: one count query, at most once a minute per server instance.
 */
export async function maybeRunAutomationJobs(): Promise<void> {
  const now = Date.now();
  if (now - lastOpportunisticRun < OPPORTUNISTIC_INTERVAL_MS) return;
  lastOpportunisticRun = now;
  try {
    const prisma = getPrismaClient();
    const [jobs, due] = await Promise.all([
      prisma.automationJob.count({ where: { enabled: true } }),
      prisma.automationJob.count({ where: { enabled: true, nextRunAt: { lte: new Date(now) }, status: { not: PrismaJobStatus.RUNNING } } }),
    ]);
    if (jobs > 0 && due === 0) return;
    await runDueAutomationJobs(3);
  } catch (error: unknown) {
    logger.warn("Background automation run skipped", { reason: error instanceof Error ? error.message : "unknown" });
  }
}

export async function runDueAutomationJobs(
  limit = 10,
): Promise<{ completed: number; failed: number }> {
  await ensureAutomationJobs();
  const prisma = getPrismaClient();
  const now = new Date();
  await prisma.automationJob.updateMany({
    where: {
      status: PrismaJobStatus.RUNNING,
      lockedAt: { lt: new Date(now.getTime() - 30 * 60 * 1000) },
    },
    data: {
      status: PrismaJobStatus.FAILED,
      lockedAt: null,
      lastError: "Interrupted job recovered by automation runner.",
      nextRunAt: now,
    },
  });
  const jobs = await prisma.automationJob.findMany({
    where: {
      enabled: true,
      type: { not: PrismaJobType.ATTENDANCE_REMINDERS },
      status: {
        in: [PrismaJobStatus.SCHEDULED, PrismaJobStatus.FAILED, PrismaJobStatus.COMPLETED],
      },
      nextRunAt: { lte: now },
    },
    orderBy: [{ nextRunAt: "asc" }, { id: "asc" }],
    take: Math.min(Math.max(limit, 1), 25),
  });
  let completed = 0;
  let failed = 0;

  for (const job of jobs) {
    const claimed = await prisma.automationJob.updateMany({
      where: {
        id: job.id,
        enabled: true,
        status: { not: PrismaJobStatus.RUNNING },
      },
      data: {
        status: PrismaJobStatus.RUNNING,
        lockedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    if (claimed.count === 0) continue;

    const run = await prisma.automationJobRun.create({
      data: { jobId: job.id, status: PrismaJobStatus.RUNNING },
    });
    try {
      const result = await executeJob(job.type as AutomationJobType);
      const finishedAt = new Date();
      await prisma.$transaction([
        prisma.automationJobRun.update({
          where: { id: run.id },
          data: {
            status: PrismaJobStatus.COMPLETED,
            finishedAt,
            result,
          },
        }),
        prisma.automationJob.update({
          where: { id: job.id },
          data: {
            status: PrismaJobStatus.COMPLETED,
            lockedAt: null,
            lastRunAt: finishedAt,
            nextRunAt: new Date(
              finishedAt.getTime() + job.intervalMinutes * 60 * 1000,
            ),
            lastError: null,
            lastResult: result,
            attempts: 0,
          },
        }),
      ]);
      completed += 1;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message.slice(0, 2000) : String(error);
      const finishedAt = new Date();
      await prisma.$transaction([
        prisma.automationJobRun.update({
          where: { id: run.id },
          data: {
            status: PrismaJobStatus.FAILED,
            finishedAt,
            error: message,
          },
        }),
        prisma.automationJob.update({
          where: { id: job.id },
          data: {
            status: PrismaJobStatus.FAILED,
            lockedAt: null,
            lastRunAt: finishedAt,
            nextRunAt: new Date(
              finishedAt.getTime() +
                Math.min(360, 2 ** (job.attempts + 1)) * 60 * 1000,
            ),
            lastError: message,
          },
        }),
      ]);
      logger.error("Automation job failed", error, {
        jobId: job.id,
        jobType: job.type,
      });
      failed += 1;
    }
  }
  return { completed, failed };
}
