import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";

/** Seen within this time = online (the open app checks for new data every 2 minutes). */
export const ONLINE_WINDOW_MS = 5 * 60_000;
/** Do not write more than once per 90 s per user. */
const TOUCH_EVERY_MS = 90_000;

export type Presence = {
  /** Has signed in to the app (a user account is linked to the driver). */
  registered: boolean;
  lastSeenAt: string | null;
  online: boolean;
};

/**
 * Marks the user as active (called from the data check the open app already makes).
 * The last activity is kept on the login session (its updatedAt moves on every
 * touch), so no extra column is needed.
 */
export async function touchPresence(userId: number): Promise<void> {
  const now = Date.now();
  await getPrismaClient().session.updateMany({
    where: { userId, expires: { gt: new Date(now) }, updatedAt: { lt: new Date(now - TOUCH_EVERY_MS) } },
    data: { userId },
  });
}

async function lastSeenByUser(userIds: number[]): Promise<Map<number, Date>> {
  if (userIds.length === 0) return new Map();
  const rows = await getPrismaClient().session.groupBy({
    by: ["userId"],
    where: { userId: { in: userIds } },
    _max: { updatedAt: true },
  });
  return new Map(rows.flatMap((row) => (row._max.updatedAt ? [[row.userId, row._max.updatedAt] as const] : [])));
}

function toPresence(userId: number | null, seen: Map<number, Date>, now: number): Presence {
  const last = userId ? seen.get(userId) ?? null : null;
  return { registered: userId !== null, lastSeenAt: last?.toISOString() ?? null, online: Boolean(last && now - last.getTime() < ONLINE_WINDOW_MS) };
}

/** Presence of every driver plus the counts for the driver list (active drivers only). */
export async function getDriverPresence(): Promise<{ byDriver: Map<number, Presence>; activeDrivers: number; registered: number; online: number }> {
  const drivers = await getPrismaClient().driver.findMany({ select: { id: true, userId: true, active: true } });
  const seen = await lastSeenByUser(drivers.flatMap((driver) => (driver.userId ? [driver.userId] : [])));
  const now = Date.now();
  const byDriver = new Map(drivers.map((driver) => [driver.id, toPresence(driver.userId, seen, now)]));
  const active = drivers.filter((driver) => driver.active);
  return {
    byDriver,
    activeDrivers: active.length,
    registered: active.filter((driver) => byDriver.get(driver.id)?.registered).length,
    online: active.filter((driver) => byDriver.get(driver.id)?.online).length,
  };
}

export async function getPresenceForDriver(driverId: number): Promise<Presence> {
  const driver = await getPrismaClient().driver.findUnique({ where: { id: driverId }, select: { userId: true } });
  const userId = driver?.userId ?? null;
  return toPresence(userId, await lastSeenByUser(userId ? [userId] : []), Date.now());
}

/** "Online", "vor 5 Min.", "vor 3 Std.", "vor 2 Tagen", "am 12.11." */
export function presenceLabel(presence: Presence, now = Date.now()): string {
  if (!presence.registered) return "Noch nicht in der App";
  if (presence.online) return "Online";
  if (!presence.lastSeenAt) return "In der App registriert";
  const minutes = Math.max(1, Math.round((now - new Date(presence.lastSeenAt).getTime()) / 60_000));
  if (minutes < 60) return `Zuletzt online vor ${minutes} Min.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Zuletzt online vor ${hours} Std.`;
  const days = Math.round(hours / 24);
  if (days < 14) return `Zuletzt online vor ${days} ${days === 1 ? "Tag" : "Tagen"}`;
  return `Zuletzt online am ${new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(presence.lastSeenAt))}`;
}
