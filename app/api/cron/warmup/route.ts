import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Keeps the app warm on Cloud Run: called every few minutes by Cloud Scheduler,
 * so a running instance with an open database connection is there when someone
 * opens the app – no cold start. Public on purpose: it reads nothing and
 * returns nothing but "ok", so the scheduler job needs no secret.
 */
export async function GET(): Promise<Response> {
  try {
    await getPrismaClient().$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    logger.error("Warmup database ping failed", error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
