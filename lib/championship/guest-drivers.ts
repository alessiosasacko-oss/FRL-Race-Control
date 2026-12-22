import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";

/** Guests get numbers from 900 up: a league allows each number once, so they can't all be #0. */
const GUEST_NUMBER_START = 900;

/** New driver without an account (a "guest") in a league; returns its id. */
export async function createGuestDriver(name: string, leagueId: number): Promise<number> {
  const prisma = getPrismaClient();
  for (let attempt = 0; attempt < 5; attempt++) {
    const highest = await prisma.driver.findFirst({
      where: { leagueId, number: { gte: GUEST_NUMBER_START } },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const number = Math.max(GUEST_NUMBER_START, (highest?.number ?? GUEST_NUMBER_START - 1) + 1) + attempt;
    try {
      const created = await prisma.driver.create({
        data: { name, eaName: name, number, countryCode: "DE", flag: "DE", leagueId, active: false },
        select: { id: true },
      });
      return created.id;
    } catch (error: unknown) {
      // Taken by a save running at the same moment: try the next number.
      if (!(typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) throw error;
    }
  }
  throw new Error("No free guest number");
}

/** Lobby name of a result row whose driver is not registered in the app (or null). */
export function guestNameOf(row: unknown): string | null {
  if (typeof row !== "object" || row === null) return null;
  const value = row as { driverId?: unknown; guestName?: unknown };
  if (value.driverId !== null && value.driverId !== undefined && value.driverId !== "") return null;
  const name = typeof value.guestName === "string" ? value.guestName.replace(/\s+/g, " ").trim().slice(0, 64) : "";
  return name.length >= 2 ? name : null;
}

/**
 * Drivers who are not registered still get their result: for every row with only a lobby name
 * the app uses a driver without an account under that name – an existing one (same lobby or
 * display name, no account) or a new one. Guests stay inactive, so they don't show up in rosters
 * or sign-ups; their results, points and statistics count like everyone else's.
 */
export async function resolveGuestDrivers<T>(rows: readonly T[], leagueId: number): Promise<T[]> {
  const names = [...new Set(rows.map(guestNameOf).filter((name): name is string => Boolean(name)))];
  if (!names.length) return [...rows];
  const prisma = getPrismaClient();
  const ids = new Map<string, number>();
  for (const name of names) {
    const key = name.toLowerCase();
    const candidates = await prisma.driver.findMany({
      where: {
        userId: null,
        OR: [{ eaName: { equals: name, mode: "insensitive" } }, { name: { equals: name, mode: "insensitive" } }],
      },
      orderBy: { id: "asc" },
      select: { id: true, leagueId: true },
      take: 10,
    });
    // Only a guest of this league is reused: one from another league would be refused when
    // saving ("Fahrer müssen zur Liga gehören") and the whole save would fail.
    const existing = candidates.find((candidate) => candidate.leagueId === leagueId);
    const id = existing?.id ?? (await createGuestDriver(name, leagueId));
    ids.set(key, id);
  }
  return rows.map((row) => {
    const name = guestNameOf(row);
    return name ? { ...row, driverId: ids.get(name.toLowerCase()) ?? null } : row;
  });
}
