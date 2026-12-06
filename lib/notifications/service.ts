import "server-only";
import { after } from "next/server";
import {
  EmailDeliveryStatus as PrismaEmailDeliveryStatus,
  NotificationPriority as PrismaNotificationPriority,
  NotificationType as PrismaNotificationType,
  Role as PrismaRole,
  type Prisma,
  type PrismaClient,
} from "@/generated/prisma/client";
import {
  DiscordChannelPurpose,
  NotificationPriority,
  NotificationType as DomainNotificationType,
  WebhookEventType,
  type NotificationType,
} from "@/domain";
import { enqueueDiscordDelivery } from "@/lib/discord/outbox";
import { recordWebhookEvent } from "@/lib/integrations/events";
import { zonedLocalToUtc } from "@/lib/master-data/timezone";
import { renderNotificationEmail } from "@/lib/email/templates";
import type { NotificationPayload } from "./types";
import { retiredNotificationTypes } from "./types";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

const discordPurposeByNotification: Partial<
  Record<DomainNotificationType, DiscordChannelPurpose>
> = {
  [DomainNotificationType.RaceReminder]:
    DiscordChannelPurpose.RaceWeekend,
  [DomainNotificationType.NewRace]:
    DiscordChannelPurpose.RaceWeekend,
  [DomainNotificationType.RaceResult]:
    DiscordChannelPurpose.RaceResults,
  [DomainNotificationType.Penalty]:
    DiscordChannelPurpose.PenaltyIssued,
  [DomainNotificationType.NewSeason]:
    DiscordChannelPurpose.SeasonStarted,
  [DomainNotificationType.AdminAnnouncement]:
    DiscordChannelPurpose.AdminAnnouncement,
};

function categoryEnabled(
  categories: readonly string[],
  type: NotificationType,
): boolean {
  return categories.includes(type);
}

function zonedParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function nextDeliveryTime(
  now: Date,
  settings: {
    quietHoursEnabled: boolean;
    quietHoursStartMinute: number | null;
    quietHoursEndMinute: number | null;
    timezone: string;
  },
): Date {
  const { quietHoursStartMinute: start, quietHoursEndMinute: end } =
    settings;
  if (
    !settings.quietHoursEnabled ||
    start === null ||
    end === null ||
    start === end
  ) {
    return now;
  }

  const local = zonedParts(now, settings.timezone);
  const minute = local.hour * 60 + local.minute;
  const inQuietHours =
    start < end
      ? minute >= start && minute < end
      : minute >= start || minute < end;
  if (!inQuietHours) return now;

  const endHour = Math.floor(end / 60);
  const endMinute = end % 60;
  const nextDay = start > end && minute >= start;
  const localDate = new Date(
    Date.UTC(local.year, local.month - 1, local.day + (nextDay ? 1 : 0)),
  );
  const pad = (value: number) => String(value).padStart(2, "0");
  const localEnd = `${localDate.getUTCFullYear()}-${pad(
    localDate.getUTCMonth() + 1,
  )}-${pad(localDate.getUTCDate())}T${pad(endHour)}:${pad(endMinute)}`;

  try {
    return zonedLocalToUtc(localEnd, settings.timezone);
  } catch {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }
}

/**
 * Phone/desktop push runs after the response (and after the surrounding transaction committed),
 * so pushes never slow down or break saving. The automation job picks up anything missed.
 */
function schedulePushDelivery(): void {
  try {
    after(async () => {
      try {
        const { deliverPendingPushNotifications } = await import("@/lib/push/delivery");
        await deliverPendingPushNotifications();
      } catch {
        // Logged in the delivery module; the automation job retries.
      }
    });
  } catch {
    // Outside of a request (scripts/tests) – the automation job delivers later.
  }
}

export async function createNotifications(
  database: DatabaseClient,
  recipientIds: readonly number[],
  payload: NotificationPayload,
  options: {
    inApp?: boolean;
    allowEmail?: boolean;
    allowDiscord?: boolean;
    discordPurpose?: DiscordChannelPurpose;
    leagueId?: number | null;
    discordContext?: {
      league?: string | null;
      season?: string | null;
      race?: string | null;
      track?: string | null;
      color?: string;
      iconUrl?: string | null;
      fields?: Array<{
        name: string;
        value: string;
        inline?: boolean;
      }>;
    };
  } = {},
): Promise<void> {
  if (retiredNotificationTypes.includes(payload.type as typeof retiredNotificationTypes[number])) return;
  const uniqueRecipientIds = [...new Set(recipientIds)];
  if (uniqueRecipientIds.length === 0) return;

  const users = await database.user.findMany({
    where: { id: { in: uniqueRecipientIds }, active: true },
    include: { settings: true },
  });
  const priority =
    payload.priority ?? NotificationPriority.Normal;

  // Bulk writes: one statement for all in-app notifications instead of one per
  // recipient (an announcement reaches every member of the league).
  const plans = users.map((user) => {
    const settings = user.settings;
    const inApp =
      options.inApp !== false &&
      (settings?.inAppEnabled ?? true) &&
      (settings
        ? categoryEnabled(settings.inAppCategories, payload.type)
        : true);
    const email =
      Boolean(user.email) &&
      options.allowEmail !== false &&
      settings?.emailEnabled === true &&
      categoryEnabled(settings.emailCategories, payload.type);
    return { user, inApp, email };
  });
  const notificationData = (userId: number) => ({
    userId,
    type: payload.type as PrismaNotificationType,
    priority: priority as PrismaNotificationPriority,
    title: payload.title,
    message: payload.message,
    href: payload.href ?? null,
    relatedEntityType: payload.relatedEntity?.type,
    relatedEntityId: payload.relatedEntity?.id,
    dedupeKey: payload.dedupeKey ? `${payload.dedupeKey}:${userId}` : null,
  });

  const notificationIdByUser = new Map<number, number>();
  const inAppPlans = plans.filter((plan) => plan.inApp);
  if (payload.dedupeKey) {
    if (inAppPlans.length) {
      // Already delivered (same dedupe key) stays as it is.
      await database.notification.createMany({
        data: inAppPlans.map((plan) => notificationData(plan.user.id)),
        skipDuplicates: true,
      });
    }
    if (inAppPlans.some((plan) => plan.email)) {
      const keys = inAppPlans.filter((plan) => plan.email).map((plan) => `${payload.dedupeKey}:${plan.user.id}`);
      const stored = await database.notification.findMany({
        where: { dedupeKey: { in: keys } },
        select: { id: true, userId: true },
      });
      for (const row of stored) notificationIdByUser.set(row.userId, row.id);
    }
  } else {
    // Without a dedupe key only e-mail recipients need the id of their notification.
    const withEmail = inAppPlans.filter((plan) => plan.email);
    const withoutEmail = inAppPlans.filter((plan) => !plan.email);
    if (withoutEmail.length) {
      await database.notification.createMany({
        data: withoutEmail.map((plan) => notificationData(plan.user.id)),
      });
    }
    for (const plan of withEmail) {
      const created = await database.notification.create({
        data: notificationData(plan.user.id),
        select: { id: true },
      });
      notificationIdByUser.set(plan.user.id, created.id);
    }
  }

  const emails = plans.filter((plan) => plan.email && plan.user.email).map(({ user }) => {
    const settings = user.settings;
    return {
      userId: user.id,
      recipient: user.email!,
      subject: `[FRL] ${payload.title}`,
      html: renderNotificationEmail({
        displayName: user.displayName,
        type: payload.type,
        priority,
        title: payload.title,
        message: payload.message,
        href: payload.href,
      }),
      status: PrismaEmailDeliveryStatus.PENDING,
      scheduledFor: nextDeliveryTime(
        new Date(),
        settings ?? {
          quietHoursEnabled: false,
          quietHoursStartMinute: null,
          quietHoursEndMinute: null,
          timezone: "Europe/Berlin",
        },
      ),
      notificationId: notificationIdByUser.get(user.id) ?? null,
    };
  });
  if (emails.length) {
    // One e-mail per notification (unique notificationId) – repeats are skipped.
    await database.emailDelivery.createMany({ data: emails, skipDuplicates: true });
  }

  schedulePushDelivery();

  const eventKey =
    payload.dedupeKey ?? `notification:${crypto.randomUUID()}`;
  await recordWebhookEvent(database, {
    type: WebhookEventType.NotificationCreated,
    source: "notification-service",
    dedupeKey: `webhook:${eventKey}`,
    payload: {
      type: payload.type,
      priority,
      title: payload.title,
      recipientCount: users.length,
      relatedEntity: payload.relatedEntity ?? null,
    },
  });

  const purpose =
    options.discordPurpose ??
    discordPurposeByNotification[payload.type];
  if (options.allowDiscord !== false && purpose) {
    await enqueueDiscordDelivery(database, {
      purpose,
      leagueId: options.leagueId,
      payload: {
        title: payload.title,
        description: payload.message,
        href: payload.href,
        color:
          options.discordContext?.color ??
          (priority === NotificationPriority.Urgent
            ? "#DC2626"
            : priority === NotificationPriority.High
              ? "#F59E0B"
              : "#2563EB"),
        iconUrl: options.discordContext?.iconUrl,
        league: options.discordContext?.league,
        season: options.discordContext?.season,
        race: options.discordContext?.race,
        track: options.discordContext?.track,
        fields: options.discordContext?.fields,
      },
      dedupeKey: `discord:${eventKey}`,
    });
  }
}

export async function activeUserIds(
  database: DatabaseClient,
): Promise<number[]> {
  const users = await database.user.findMany({
    where: { active: true },
    select: { id: true },
  });
  return users.map((user) => user.id);
}

export async function leagueUserIds(
  database: DatabaseClient,
  leagueId: number,
): Promise<number[]> {
  const users = await database.user.findMany({
    where: {
      active: true,
      OR: [
        { driver: { leagueId } },
        { principalTeams: { some: { leagueId } } },
        {
          roles: {
            hasSome: [
              PrismaRole.SUPER_ADMIN,
              PrismaRole.ADMIN,
            ],
          },
        },
      ],
    },
    select: { id: true },
  });
  return users.map((user) => user.id);
}
