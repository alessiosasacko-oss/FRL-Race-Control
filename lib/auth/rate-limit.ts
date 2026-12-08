import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";

/**
 * Counts one attempt for `key` and says whether it is still allowed.
 * Stored in the database, because on Vercel every request may land on another server.
 */
export async function takeAttempt(key: string, limit: number, windowMs: number): Promise<boolean> {
  const resetAt = new Date(Date.now() + windowMs);
  const rows = await getPrismaClient().$queryRaw<{ count: number }[]>`
    INSERT INTO "AuthRateLimit" ("key", "count", "resetAt")
    VALUES (${key.slice(0, 200)}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "AuthRateLimit"."resetAt" < NOW() THEN 1 ELSE "AuthRateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "AuthRateLimit"."resetAt" < NOW() THEN EXCLUDED."resetAt" ELSE "AuthRateLimit"."resetAt" END
    RETURNING "count"`;
  return Number(rows[0]?.count ?? 1) <= limit;
}

export async function clearAttempts(key: string): Promise<void> {
  await getPrismaClient().authRateLimit.deleteMany({ where: { key } });
}
