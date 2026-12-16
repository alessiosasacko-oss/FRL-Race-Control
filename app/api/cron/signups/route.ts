import { announceOpenSignups } from "@/lib/attendance/notify";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Wednesday 15:00 German time (Vercel Cron, scheduled at 13:00 and 14:00 UTC for summer and winter time).
 * Sends "Anmeldung offen" to every driver whose next race just opened; repeated runs send nothing twice.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await announceOpenSignups();
  return Response.json({ ok: true, ...summary });
}
