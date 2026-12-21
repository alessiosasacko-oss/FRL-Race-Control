"use server";

import { ResultSession } from "@/domain";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { applyScreenshotResultsAction, type ScreenshotApplyResult } from "@/lib/championship/screenshot-actions";
import { buildRecordedSession, recordedSessionReading, type RecordedSession, type RecorderBundle } from "./session";

/**
 * Fills the open session of the Ergebnis-Center from a recording – the same way as from
 * screenshots (driver / team matching, guests, grid), so the draft is checked and published as usual.
 */
export async function applyRecordingAction(input: { raceId: number; leagueId: number; uploadId: number; session: ResultSession }): Promise<ScreenshotApplyResult> {
  await requirePermission(Permission.ManageResults);
  const uploadId = Number(input?.uploadId);
  const kind = input?.session === ResultSession.Qualifying ? "qualifying" : input?.session === ResultSession.Sprint ? "sprint" : input?.session === ResultSession.Race ? "race" : null;
  if (!Number.isInteger(uploadId) || uploadId <= 0 || !kind) return { status: "error", message: "Ungültige Anfrage.", sessions: [] };
  const upload = await getPrismaClient().recorderUpload.findUnique({ where: { id: uploadId }, select: { summary: true, bundle: true } });
  if (!upload) return { status: "error", message: "Aufnahme nicht gefunden.", sessions: [] };
  // Read the packets again, so improvements of the reader also apply to older recordings.
  let recorded: RecordedSession;
  try {
    recorded = buildRecordedSession(upload.bundle as unknown as RecorderBundle);
  } catch {
    recorded = upload.summary as unknown as RecordedSession;
  }
  if (!recorded.cars?.length) return { status: "error", message: "Die Aufnahme enthält kein Ergebnis.", sessions: [] };
  return applyScreenshotResultsAction({ raceId: input.raceId, leagueId: input.leagueId, readings: [recordedSessionReading(recorded, kind)] });
}
