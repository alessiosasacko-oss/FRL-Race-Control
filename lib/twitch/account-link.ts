import "server-only";
import { cookies } from "next/headers";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";
import { twitchLoginForUserId } from "./api";
import { normalizeTwitchLogin } from "./channel";

export function twitchSignInConfigured(): boolean {
  return Boolean(process.env.TWITCH_CLIENT_ID?.trim() && process.env.TWITCH_CLIENT_SECRET?.trim());
}

/** The signed-in app user of this request, read straight from the session cookie. */
export async function sessionUserIdFromCookie(): Promise<number | null> {
  const store = await cookies();
  const token = store.get("__Secure-authjs.session-token")?.value ?? store.get("authjs.session-token")?.value;
  if (!token) return null;
  const session = await getPrismaClient().session.findUnique({ where: { sessionToken: token }, select: { userId: true, expires: true } });
  return session && session.expires > new Date() ? session.userId : null;
}

/**
 * After a Twitch sign-in or "Twitch verbinden": the proven channel goes onto the user's driver profile.
 * A channel someone else had only typed in by hand is taken away from them – the Twitch login proves the owner.
 */
export async function applyVerifiedTwitchChannel(userId: number, twitchUserId: string, fallbackName?: string | null): Promise<void> {
  try {
    const fromApi = await twitchLoginForUserId(twitchUserId);
    const fallback = normalizeTwitchLogin(fallbackName ?? "");
    const login = fromApi ?? (fallback && fallback !== "invalid" ? fallback : null);
    if (!login) return;
    const prisma = getPrismaClient();
    const driver = await prisma.driver.findUnique({ where: { userId }, select: { id: true } });
    if (!driver) return;
    await prisma.$transaction([
      prisma.driver.updateMany({ where: { twitchLogin: login, id: { not: driver.id } }, data: { twitchLogin: null, twitchVerifiedAt: null } }),
      prisma.driver.update({ where: { id: driver.id }, data: { twitchLogin: login, twitchVerifiedAt: new Date() } }),
    ]);
  } catch (error: unknown) {
    logger.warn("Verified Twitch channel could not be saved", { userId, reason: error instanceof Error ? error.name : "unknown" });
  }
}
