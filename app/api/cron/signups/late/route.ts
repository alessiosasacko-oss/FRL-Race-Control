import { announceOpenSignups } from "@/lib/attendance/notify";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Second Wednesday run one hour later (winter time). Same job – nothing is sent twice. */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await announceOpenSignups();
  return Response.json({ ok: true, ...summary });
}
