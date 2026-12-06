"use server";

import { QualifyingFormat, ResultGapMode, ResultPublicationStatus, ResultSession, resultSessionLabels } from "@/domain";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getResultAdminData } from "./queries";
import { saveResultsAction } from "./result-actions";
import { initialSportsActionState } from "./types";
import {
  appendScreenshotRows,
  buildScreenshotDraft,
  continuesList,
  dedupeDraftRows,
  screenshotGamertag,
  mergeScreenshotRows,
  parseScreenshotReading,
  screenshotSession,
  type ScreenshotReading,
} from "./screenshot-format";
import { applyGridPenalties } from "./grid-penalty";

export type ScreenshotSessionSummary = {
  session: ResultSession;
  label: string;
  status: "saved" | "skipped" | "error";
  message: string;
  rows: number;
  matched: number;
  unmatched: string[];
  uncertain: number;
  /** Things to check (merged duplicates, odd times, missing places …) */
  warnings: string[];
};

export type ScreenshotApplyResult = { status: "success" | "error"; message: string; sessions: ScreenshotSessionSummary[] };

const ORDER = [ResultSession.Qualifying, ResultSession.Sprint, ResultSession.Race];

/**
 * Turns the screenshots read for one league into result drafts (qualifying, sprint, race).
 * Published sessions are never overwritten. Uses the normal draft saving, so every
 * rule of the editor (archived season, locked result …) applies here too.
 */
export async function applyScreenshotResultsAction(input: { raceId: number; leagueId: number; readings: unknown[] }): Promise<ScreenshotApplyResult> {
  await requirePermission(Permission.ManageResults);
  const raceId = Number(input?.raceId);
  const leagueId = Number(input?.leagueId);
  if (!Number.isInteger(raceId) || !Number.isInteger(leagueId) || !Array.isArray(input?.readings) || input.readings.length > 30) {
    return { status: "error", message: "Ungültige Anfrage.", sessions: [] };
  }
  const readings = input.readings.map(parseScreenshotReading).filter((reading): reading is ScreenshotReading => reading !== null);

  const data = await getResultAdminData(raceId, leagueId);
  const selected = data.selected;
  if (!selected || selected.race.id !== raceId || selected.race.season.league.id !== leagueId) {
    return { status: "error", message: "Rennwochenende oder Liga nicht gefunden.", sessions: [] };
  }

  const grouped = new Map<ResultSession, ScreenshotReading[]>();
  for (const reading of readings) {
    const session = screenshotSession(reading.kind);
    if (!session || !reading.rows.length) continue;
    grouped.set(session, [...(grouped.get(session) ?? []), reading]);
  }
  if (!grouped.size) return { status: "error", message: "Auf den Bildern wurde kein Qualifying- oder Rennergebnis erkannt.", sessions: [] };

  const sessions: ScreenshotSessionSummary[] = [];
  let grid: Map<number, number> | undefined;
  const existingQualifying = selected.sessions.find((item) => item.session === ResultSession.Qualifying);
  // Race grid = qualifying order with grid penalties applied.
  if (existingQualifying?.publicationStatus === ResultPublicationStatus.Published) {
    grid = applyGridPenalties(existingQualifying.results.flatMap((result) => {
      const position = result.finalPosition ?? result.position;
      return position ? [{ driverId: result.driverId, position, gridPenalty: result.gridPenalty }] : [];
    }));
  } else if (existingQualifying?.draftPayload) {
    grid = applyGridPenalties(existingQualifying.draftPayload.results.flatMap((result) => (result.driverId ? [{ driverId: result.driverId, position: result.position, gridPenalty: result.gridPenalty }] : [])));
  }

  for (const session of ORDER) {
    const group = grouped.get(session);
    if (!group) continue;
    const label = resultSessionLabels[session];
    const base = { session, label, rows: 0, matched: 0, unmatched: [] as string[], uncertain: 0, warnings: [] as string[] };
    if (session === ResultSession.Sprint && !selected.race.sprint) {
      sessions.push({ ...base, status: "skipped", message: "Sprint erkannt, aber dieses Rennwochenende hat keinen Sprint." });
      continue;
    }
    const existing = selected.sessions.find((item) => item.session === session);
    if (existing?.publicationStatus === ResultPublicationStatus.Published) {
      sessions.push({ ...base, status: "skipped", message: `${label} ist schon veröffentlicht – wurde nicht überschrieben.` });
      continue;
    }

    const combined = mergeScreenshotRows(group.map((reading) => reading.rows));
    const previousDraft = existing?.publicationStatus === ResultPublicationStatus.Draft ? existing.draftPayload?.results ?? [] : [];
    const draft = buildScreenshotDraft({
      poleTime: previousDraft.find((row) => row.position === 1)?.qualifyingTimeInput ?? null,
      session,
      rows: combined.rows,
      drivers: data.drivers,
      teams: data.teams,
      grid,
      // Only the short qualifying is driven now; old (archived) seasons keep their own format.
      qualifyingFormat: session !== ResultSession.Qualifying
        ? null
        : selected.race.season.archived
          ? (existing?.draftPayload?.qualifyingFormat ?? existing?.qualifyingFormat ?? null) as QualifyingFormat | null
          : QualifyingFormat.Short,
    });
    // A further picture of the same list (P15 onwards) is added to the draft instead of replacing it.
    const previousRows = previousDraft;
    const appended = previousRows.length > 0 && continuesList(draft.screenPositions);
    const joined = appended
      ? appendScreenshotRows(previousRows.map((row) => ({ ...row, notes: row.notes ?? null })) as typeof draft.rows, draft.rows, draft.screenPositions)
      : draft.rows;
    // Last safety net: never the same driver / gamertag twice.
    const { rows, removed } = dedupeDraftRows(joined);
    const warnings = [
      ...combined.merged.map((pair) => `Zusammengeführt (gleicher Fahrer auf zwei Bildern): ${pair}`),
      ...removed.map((name) => `Doppelt entfernt: ${name}`),
      ...draft.warnings,
    ];
    const unmatched = rows.flatMap((row) => (row.driverId ? [] : [screenshotGamertag(row.notes) ?? "unbekannt"]));
    if (session === ResultSession.Qualifying) {
      grid = new Map(rows.flatMap((row) => (row.driverId ? [[row.driverId, row.position] as [number, number]] : [])));
    }

    const formData = new FormData();
    formData.set("intent", "DRAFT");
    formData.set("submission", JSON.stringify({
      leagueId,
      raceId,
      session,
      qualifyingFormat: draft.qualifyingFormat,
      publicationKey: "",
      gapMode: existing?.draftPayload?.gapMode ?? ResultGapMode.ToLeader,
      intent: "DRAFT",
      allowArchived: false,
      confirmLockedEdit: false,
      lockAfterSave: false,
      results: rows,
    }));
    const saved = await saveResultsAction(initialSportsActionState, formData);
    sessions.push({
      ...base,
      status: saved.status === "success" ? "saved" : "error",
      message: saved.status === "success"
        ? appended ? `${label}: ${draft.rows.length} Fahrer angehängt – jetzt ${rows.length} in der Liste.` : `${label}: ${rows.length} Fahrer eingetragen.`
        : `${label}: ${saved.message}`,
      rows: rows.length,
      matched: rows.length - unmatched.length,
      unmatched,
      uncertain: draft.uncertain,
      warnings,
    });
  }

  const savedCount = sessions.filter((item) => item.status === "saved").length;
  return {
    status: savedCount ? "success" : "error",
    message: savedCount ? `${savedCount} ${savedCount === 1 ? "Entwurf" : "Entwürfe"} erstellt – jetzt prüfen und veröffentlichen.` : "Es wurde kein Entwurf erstellt.",
    sessions,
  };
}
