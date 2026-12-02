import { runDueAutomationJobs } from "@/lib/automation/runner";
import { logger } from "@/lib/observability/logger";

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
    return Response.json(await runDueAutomationJobs(25));
  } catch (error: unknown) {
    logger.error("Automation cron failed", error);
    return Response.json({ error: "Automation processing failed." }, { status: 500 });
  }
}
