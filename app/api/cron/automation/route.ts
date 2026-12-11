import { runDueAutomationJobs } from "@/lib/automation/runner";
import { logger } from "@/lib/observability/logger";
import { pruneExpiredAuditLogs } from "@/lib/privacy/retention-server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Daily safety run of all automation jobs (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`).
 * In between, jobs run in the background while people use the app.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    // Privacy policy: change logs are deleted after the retention period. Never blocks the jobs.
    const prunedAuditLogs = await pruneExpiredAuditLogs().catch((error: unknown) => {
      logger.error("Audit log pruning failed", error);
      return null;
    });
    return Response.json({ ...(await runDueAutomationJobs(25)), prunedAuditLogs });
  } catch (error: unknown) {
    logger.error("Automation cron failed", error);
    return Response.json({ error: "Automation processing failed." }, { status: 500 });
  }
}
