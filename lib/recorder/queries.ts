import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { matchScreenshotDriver, type LeagueDriver } from "@/lib/championship/screenshot-format";
import type { RecordedSession, SessionGroup } from "./session";

export type RaceRecording = {
  /** The upload used when "Übernehmen" is pressed (the most complete one of the session). */
  uploadId: number;
  label: string;
  group: SessionGroup;
  trackName: string;
  /** null when the track or the race country is unknown */
  trackMatches: boolean | null;
  recordedAt: string;
  uploaders: string[];
  cars: number;
  /** Drivers of this F (and the one below) found by name. */
  matched: number;
  complete: boolean;
  hiddenNames: number;
};

const DAY = 86_400_000;

/**
 * Recordings around a race weekend (one day before to four days after the scheduled date),
 * one entry per game session even when several drivers recorded it.
 */
export async function getRecordingsForRace(input: {
  scheduledAt: string;
  countryCode: string | null;
  drivers: readonly LeagueDriver[];
}): Promise<RaceRecording[]> {
  const start = new Date(new Date(input.scheduledAt).getTime() - DAY);
  const end = new Date(new Date(input.scheduledAt).getTime() + 4 * DAY);
  const uploads = await getPrismaClient().recorderUpload.findMany({
    where: { createdAt: { gte: start, lte: end } },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: {
      id: true, sessionUid: true, sessionType: true, source: true, carCount: true, summary: true, updatedAt: true,
      user: { select: { discordGlobalName: true, discordUsername: true, driver: { select: { name: true } } } },
    },
  }).catch((error: unknown) => {
    // Tables not migrated yet: the Ergebnis-Center works on without recordings.
    console.error("[recorder] Recordings unavailable.", { code: error instanceof Error ? error.name : "UnknownError" });
    return null;
  });
  if (!uploads) return [];

  const groups = new Map<string, NonNullable<typeof uploads>>();
  for (const upload of uploads) {
    const key = `${upload.sessionUid}:${upload.sessionType}`;
    groups.set(key, [...(groups.get(key) ?? []), upload]);
  }
  const country = input.countryCode?.toUpperCase() ?? null;
  const recordings = [...groups.values()].map((list): RaceRecording => {
    // Prefer the game's final classification, then the longest list, then the newest.
    const best = [...list].sort((a, b) => Number(b.source === "classification") - Number(a.source === "classification") || b.carCount - a.carCount || b.updatedAt.getTime() - a.updatedAt.getTime())[0];
    const summary = best.summary as unknown as RecordedSession;
    const used = new Set<number>();
    let matched = 0;
    for (const car of summary.cars ?? []) {
      if (car.ai) continue;
      const driver = matchScreenshotDriver(car.name, input.drivers);
      if (driver && !used.has(driver.id)) {
        used.add(driver.id);
        matched += 1;
      }
    }
    return {
      uploadId: best.id,
      label: summary.sessionLabel,
      group: summary.group,
      trackName: summary.trackName,
      trackMatches: country && summary.countryCode ? summary.countryCode === country : null,
      recordedAt: best.updatedAt.toISOString(),
      uploaders: [...new Set(list.map((upload) => upload.user.driver?.name ?? upload.user.discordGlobalName ?? upload.user.discordUsername ?? "?"))],
      cars: summary.cars?.length ?? best.carCount,
      matched,
      complete: best.source === "classification",
      hiddenNames: summary.hiddenNames ?? 0,
    };
  });
  return recordings.sort((a, b) => Number(b.trackMatches === true) - Number(a.trackMatches === true) || b.matched - a.matched || b.recordedAt.localeCompare(a.recordedAt));
}
