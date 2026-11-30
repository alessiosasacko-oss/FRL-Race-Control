import { runMemberSync } from "@/lib/discord/member-sync";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Daily safety run (Vercel Cron). Vercel sends `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runMemberSync("cron");
  return Response.json({ ok: !summary.error, assigned: summary.assigned, removed: summary.removed, renamed: summary.renamed, issues: summary.issues.length, error: summary.error ?? null });
}
