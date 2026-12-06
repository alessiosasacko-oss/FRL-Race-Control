import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { nextDeliveryTime } from "@/lib/notifications/service";
import { logger } from "@/lib/observability/logger";
import { sendWebPush, type PushUrgency, type VapidKeys } from "./web-push";
import { runWithConcurrency } from "./concurrency";

/** How long a notification may wait for its push – older ones are not pushed anymore. */
const MAX_PUSH_AGE_MS = 6 * 60 * 60 * 1000;
/** After this many failed sends in a row a device is removed. */
const MAX_FAILURES = 10;

export function getVapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:race-control@frl.invalid";
  return { publicKey, privateKey, subject };
}

export type PushMessage = { title: string; body: string; url: string; tag?: string; urgency?: PushUrgency };

/** Sends one message to every device of a user. Dead devices are cleaned up. */
export async function pushToUser(userId: number, message: PushMessage): Promise<{ sent: number; failed: number }> {
  const keys = getVapidKeys();
  if (!keys) return { sent: 0, failed: 0 };
  const prisma = getPrismaClient();
  const devices = await prisma.pushSubscription.findMany({ where: { userId }, select: { id: true, endpoint: true, p256dh: true, auth: true, failureCount: true } });
  let sent = 0;
  let failed = 0;
  for (const device of devices) {
    try {
      const result = await sendWebPush(device, {
        title: message.title.slice(0, 120),
        body: message.body.slice(0, 300),
        url: message.url.startsWith("/") ? message.url : "/notifications",
        tag: message.tag,
      }, keys, { urgency: message.urgency });
      if (result.ok) {
        sent += 1;
        await prisma.pushSubscription.update({ where: { id: device.id }, data: { failureCount: 0, lastSuccessAt: new Date() } });
      } else if (result.gone || device.failureCount + 1 >= MAX_FAILURES) {
        failed += 1;
        await prisma.pushSubscription.delete({ where: { id: device.id } }).catch(() => undefined);
      } else {
        failed += 1;
        await prisma.pushSubscription.update({ where: { id: device.id }, data: { failureCount: { increment: 1 } } });
        logger.warn("Push delivery rejected", { status: result.status, subscriptionId: device.id });
      }
    } catch (error: unknown) {
      failed += 1;
      logger.error("Push delivery failed", error, { subscriptionId: device.id });
      await prisma.pushSubscription.update({ where: { id: device.id }, data: { failureCount: { increment: 1 } } }).catch(() => undefined);
    }
  }
  return { sent, failed };
}

const PUSH_CONCURRENCY = 10;

/**
 * Pushes every fresh app notification to the devices of its user – exactly once
 * (claimed via `pushedAt`). Respects the user's quiet hours: then the bell keeps it, the phone stays silent.
 */
export async function deliverPendingPushNotifications(limit = 200): Promise<{ pushed: number; skipped: number }> {
  if (!getVapidKeys()) return { pushed: 0, skipped: 0 };
  const prisma = getPrismaClient();
  const now = new Date();
  const pending = await prisma.notification.findMany({
    where: {
      pushedAt: null,
      archivedAt: null,
      createdAt: { gte: new Date(now.getTime() - MAX_PUSH_AGE_MS) },
      user: { active: true, pushSubscriptions: { some: {} } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: Math.min(Math.max(limit, 1), 500),
    select: {
      id: true,
      userId: true,
      title: true,
      message: true,
      href: true,
      priority: true,
      user: { select: { settings: { select: { quietHoursEnabled: true, quietHoursStartMinute: true, quietHoursEndMinute: true, timezone: true } } } },
    },
  });
  let pushed = 0;
  let skipped = 0;
  const deliver = async (notification: (typeof pending)[number]) => {
    const claimed = await prisma.notification.updateMany({ where: { id: notification.id, pushedAt: null }, data: { pushedAt: now } });
    if (claimed.count === 0) return;
    const settings = notification.user.settings;
    if (settings && nextDeliveryTime(now, settings).getTime() > now.getTime()) {
      skipped += 1;
      return;
    }
    const result = await pushToUser(notification.userId, {
      title: notification.title,
      body: notification.message,
      url: notification.href ?? "/notifications",
      tag: `frl-notification-${notification.id}`,
      urgency: notification.priority === "HIGH" || notification.priority === "URGENT" ? "high" : "normal",
    });
    if (result.sent > 0) pushed += 1;
  };
  // Several at once: an announcement to every member would otherwise take a minute.
  await runWithConcurrency(pending, PUSH_CONCURRENCY, deliver, (error) => logger.error("Push delivery item failed", error));
  return { pushed, skipped };
}
