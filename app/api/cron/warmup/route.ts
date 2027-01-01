import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Keeps the app warm on Cloud Run: called every few minutes by Cloud Scheduler
 * (`Authorization: Bearer <CRON_SECRET>`), so a running instance with an open
 * database connection is there when someone opens the app – no cold start.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  try {
    await getPrismaClient().$queryRaw`SELECT 1`;
    return Response.json({ ok: true, databaseMs: Date.now() - started });
  } catch (error: unknown) {
    logger.error("Warmup database ping failed", error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
