"use server";

import { refreshStatsCache } from "@/lib/stats/cache";
import { revalidatePath } from "next/cache";
import { afterResponse } from "@/lib/server/after-response";
import {
  ChampionshipAuditAction,
  PenaltyType as PrismaPenaltyType,
  Prisma,
  ResultPenaltySource,
  ResultPublicationStatus,
  ResultSession as PrismaResultSession,
  ResultStatus as PrismaResultStatus,
} from "@/generated/prisma/client";
import {
  DiscordChannelPurpose,
  NotificationPriority,
  NotificationType,
  ResultGapMode,
  ResultSession,
  ResultStatus,
  WebhookEventType,
} from "@/domain";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { recordWebhookEvent } from "@/lib/integrations/events";
import {
  createNotifications,
  leagueUserIds,
} from "@/lib/notifications/service";
import { publicRaceTrack } from "@/lib/races/visibility";
import {
  calculateFinalClassification,
  driverBelongsToResultContext,
  leagueBelowCode,
  fastestLapKeys,
  normalizeGaps,
  parseFastestLapInput,
  parseGapInput,
} from "./result-engine";
import { resultRowsForIntent } from "./result-editor";
import { resolveGuestDrivers } from "./guest-drivers";
import { applyIdentityChanges, parseIdentityChanges, type SessionIdentityChange } from "./session-identity";
import { ensureInternalTeamSlot } from "@/lib/master-data/internal-team-slots";
import { applyGridPenalties } from "./grid-penalty";
import { recalculateChampionship } from "./recalculation";
import { synchronizeGlobalTeamPrincipalChampionship } from "./team-principal-championship";
import {
  resultDraftSubmissionSchema,
  resultSubmissionSchema,
} from "./schemas";
import type { SportsActionState } from "./types";
import { enqueuePublishedResultGraphics, processResultGraphics } from "@/lib/graphics/result-graphic-service";
import { notifyLicenseThresholds } from "@/lib/drivers/license-notifications";
import { licensePointTotals } from "@/lib/drivers/license-points-queries";

function errorState(
  message: string,
  fieldErrors?: Record<string, string[]>,
): SportsActionState {
  return { status: "error", message, fieldErrors };
}

function successState(
  message: string,
  persisted = false,
): SportsActionState {
  return {
    status: "success",
    message,
    completedAt: new Date().toISOString(),
    persisted,
  };
}

function serializable(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * After a qualifying save: sprint and race drafts of the same weekend take the new
 * grid (qualifying order with grid penalties). Published sessions stay untouched.
 */
async function refreshDraftGridsFromQualifying(raceId: number, leagueId: number): Promise<void> {
  const prisma = getPrismaClient();
  const sessions = await prisma.raceResultSession.findMany({
    where: { raceId, leagueId },
    select: {
      id: true, session: true, publicationStatus: true, draftPayload: true,
      results: { select: { driverId: true, position: true, finalPosition: true, gridPenalty: true } },
    },
  });
  const qualifying = sessions.find((item) => item.session === PrismaResultSession.QUALIFYING);
  if (!qualifying) return;
  const draftRows = isRecord(qualifying.draftPayload) && Array.isArray(qualifying.draftPayload.results) ? qualifying.draftPayload.results : [];
  const entries = qualifying.publicationStatus === ResultPublicationStatus.PUBLISHED
    ? qualifying.results.flatMap((row) => {
        const position = row.finalPosition ?? row.position;
        return position ? [{ driverId: row.driverId, position, gridPenalty: row.gridPenalty }] : [];
      })
    : draftRows.flatMap((row, index) => {
        if (!isRecord(row) || typeof row.position !== "number") return [];
        // Unregistered drivers (lobby name only) keep their place, so nobody behind them moves up;
        // their id is a placeholder that matches no race row.
        const driverId = typeof row.driverId === "number" ? row.driverId : -(index + 1);
        return [{ driverId, position: row.position, gridPenalty: typeof row.gridPenalty === "number" ? row.gridPenalty : 0 }];
      });
  if (entries.length === 0) return;
  const grid = applyGridPenalties(entries);
  for (const session of sessions) {
    if (session.session === PrismaResultSession.QUALIFYING || session.publicationStatus === ResultPublicationStatus.PUBLISHED) continue;
    const payload = session.draftPayload;
    if (!isRecord(payload) || !Array.isArray(payload.results)) continue;
    let changed = false;
    const results = payload.results.map((row) => {
      if (!isRecord(row) || typeof row.driverId !== "number") return row;
      const start = grid.get(row.driverId);
      if (!start || row.startingPosition === start) return row;
      changed = true;
      return { ...row, startingPosition: start };
    });
    if (changed) {
      await prisma.raceResultSession.update({ where: { id: session.id }, data: { draftPayload: serializable({ ...payload, results }) } });
    }
  }
}

/**
 * Driver / team changes saved in one session go to the drafts of the other sessions of the
 * weekend (qualifying ↔ sprint ↔ race). Published sessions are left untouched.
 */
async function carryIdentityChanges(raceId: number, leagueId: number, savedSession: string, changes: readonly SessionIdentityChange[]): Promise<void> {
  if (!changes.length) return;
  try {
    const prisma = getPrismaClient();
    const sessions = await prisma.raceResultSession.findMany({
      where: { raceId, leagueId, publicationStatus: { not: ResultPublicationStatus.PUBLISHED } },
      select: { id: true, session: true, draftPayload: true },
    });
    for (const session of sessions) {
      if (session.session === savedSession) continue;
      const payload = session.draftPayload;
      if (!isRecord(payload) || !Array.isArray(payload.results)) continue;
      const results = applyIdentityChanges(payload.results, changes);
      if (results) {
        await prisma.raceResultSession.update({ where: { id: session.id }, data: { draftPayload: serializable({ ...payload, results }) } });
      }
    }
  } catch (error: unknown) {
    console.error("Carrying driver changes to the other sessions failed", { raceId, leagueId, error: error instanceof Error ? error.message : "unknown" });
  }
}

async function revalidateResults(raceId: number): Promise<void> {
  for (const path of [
    "/admin/results",
    "/championship",
    "/calendar",
    "/dashboard",
    "/notifications",
    `/results/${raceId}`,
  ]) {
    revalidatePath(path);
  }
  revalidatePath("/statistiken", "layout");
  refreshStatsCache();
  await touchAppDataRevisionSafely(getPrismaClient(), ["results", "championship", "calendar", "notifications"]);
}

export async function saveResultsAction(
  _previousState: SportsActionState,
  formData: FormData,
): Promise<SportsActionState> {
  const user = await requirePermission(Permission.ManageResults);
  const rawSubmission = formData.get("submission");
  if (typeof rawSubmission !== "string") {
    return errorState("Ergebnisdaten fehlen.");
  }

  let input: unknown;
  try {
    input = JSON.parse(rawSubmission);
    if (
      typeof input === "object" &&
      input !== null &&
      typeof formData.get("intent") === "string"
    ) {
      input = { ...input, intent: formData.get("intent") };
    }
    if (
      typeof input === "object" &&
      input !== null &&
      "results" in input &&
      Array.isArray(input.results) &&
      "intent" in input
    ) {
      input = {
        ...input,
        results: resultRowsForIntent(input.results, input.intent),
      };
    }
  } catch {
    return errorState("Ergebnisdaten sind ungültig.");
  }

  // Driver / team changes to carry over to the other sessions of the weekend after saving.
  let identityChanges = parseIdentityChanges(typeof input === "object" && input !== null && "identityChanges" in input ? input.identityChanges : null);

  // A team chosen that has no slot in this F and season yet (negative id = -organization id):
  // the slot is created now, for drafts and publishing alike.
  if (typeof input === "object" && input !== null && "results" in input && Array.isArray(input.results) && "leagueId" in input && "raceId" in input) {
    const pending = [...new Set([
      ...input.results.map((row: unknown) => pendingTeamOrganizationId(row)),
      ...identityChanges.map((change) => (change.to.teamId && change.to.teamId < 0 ? -change.to.teamId : null)),
    ].filter((id): id is number => id !== null))];
    if (pending.length) {
      const leagueId = Number(input.leagueId);
      const database = getPrismaClient();
      const race = await database.race.findUnique({ where: { id: Number(input.raceId) }, select: { seasonId: true } });
      if (!race || !Number.isInteger(leagueId) || leagueId <= 0) return errorState("Rennen oder Liga nicht gefunden.");
      try {
        const slots = new Map<number, number>();
        for (const organizationId of pending) {
          slots.set(organizationId, (await ensureInternalTeamSlot(database, { organizationId, seasonId: race.seasonId, leagueId })).id);
        }
        identityChanges = identityChanges.map((change) => (change.to.teamId && change.to.teamId < 0 ? { ...change, to: { ...change.to, teamId: slots.get(-change.to.teamId) ?? null } } : change));
        input = {
          ...input,
          results: input.results.map((row: unknown) => {
            const organizationId = pendingTeamOrganizationId(row);
            return organizationId === null ? row : { ...(row as Record<string, unknown>), representedTeamId: slots.get(organizationId) };
          }),
        };
      } catch (error: unknown) {
        console.error("Team slot creation failed", { leagueId, error: error instanceof Error ? error.message : "unknown" });
        return errorState("Das gewählte Team konnte für diese Liga nicht angelegt werden.");
      }
    }
  }

  // Unregistered drivers: only on publishing do rows with just the lobby name get a guest driver
  // (see guest-drivers.ts). A saved draft keeps the name as it is, so the row stays yellow until
  // a driver is chosen by hand.
  if (typeof input === "object" && input !== null && "results" in input && Array.isArray(input.results) && "leagueId" in input && "intent" in input && input.intent === "PUBLISH") {
    const leagueId = Number(input.leagueId);
    if (Number.isInteger(leagueId) && leagueId > 0) {
      try {
        input = { ...input, results: await resolveGuestDrivers(input.results, leagueId) };
      } catch (error: unknown) {
        console.error("Guest driver resolution failed", { leagueId, error: error instanceof Error ? error.message : "unknown" });
        return errorState(`Nicht registrierte Fahrer konnten nicht angelegt werden (${error instanceof Error ? error.message.slice(0, 120) : "unbekannter Fehler"}).`);
      }
    }
  }

  if (
    typeof input === "object" &&
    input !== null &&
    "intent" in input &&
    input.intent === "DRAFT"
  ) {
    const draftParsed = resultDraftSubmissionSchema.safeParse(input);
    if (!draftParsed.success) {
      return errorState(
        "Der Ergebnisentwurf enthält ungültige Daten.",
        draftParsed.error.flatten().fieldErrors as Record<
          string,
          string[]
        >,
      );
    }

    const prisma = getPrismaClient();
    const race = await prisma.race.findUnique({
      where: { id: draftParsed.data.raceId },
      include: {
        season: {
          include: {
            participatingLeagues: {
              where: {
                id: draftParsed.data.leagueId,
                active: true,
              },
            },
          },
        },
        resultSessions: {
          where: {
            leagueId: draftParsed.data.leagueId,
            session:
              draftParsed.data.session as PrismaResultSession,
          },
        },
      },
    });
    if (!race || race.season.participatingLeagues.length === 0) {
      return errorState(
        "Rennen wurde für diese Liga nicht gefunden.",
      );
    }
    if (
      draftParsed.data.session === ResultSession.Sprint &&
      !race.sprint
    ) {
      return errorState(
        "Sprint-Ergebnisse sind nur für Sprint-Rennen erlaubt.",
      );
    }
    if (race.season.archivedAt && !draftParsed.data.allowArchived) {
      return errorState(
        "Die Bearbeitung einer archivierten Saison muss bestätigt werden.",
      );
    }

    const existingSession = race.resultSessions[0];
    if (
      existingSession?.publicationStatus ===
      ResultPublicationStatus.PUBLISHED
    ) {
      return errorState(
        "Ein veröffentlichtes Ergebnis kann nicht wieder als Entwurf gespeichert werden.",
      );
    }
    if (
      (existingSession?.lockedAt ||
        race.status === "COMPLETED") &&
      !draftParsed.data.confirmLockedEdit
    ) {
      return errorState(
        "Das Ergebnis ist gesperrt. Bestätige die bewusste Bearbeitung.",
      );
    }

    try {
      await prisma.$transaction(async (transaction) => {
        const resultSession =
          await transaction.raceResultSession.upsert({
            where: {
              raceId_leagueId_session: {
                raceId: race.id,
                leagueId: draftParsed.data.leagueId,
                session:
                  draftParsed.data.session as PrismaResultSession,
              },
            },
            update: {
              gapMode: draftParsed.data.gapMode,
              qualifyingFormat: draftParsed.data.qualifyingFormat,
              publicationStatus: ResultPublicationStatus.DRAFT,
              draftPayload: serializable(draftParsed.data),
              revision: { increment: 1 },
              lockedAt: null,
            },
            create: {
              raceId: race.id,
              leagueId: draftParsed.data.leagueId,
              session:
                draftParsed.data.session as PrismaResultSession,
              gapMode: draftParsed.data.gapMode,
              qualifyingFormat: draftParsed.data.qualifyingFormat,
              publicationStatus: ResultPublicationStatus.DRAFT,
              draftPayload: serializable(draftParsed.data),
            },
          });

        await transaction.championshipAudit.create({
          data: {
            leagueId: draftParsed.data.leagueId,
            seasonId: race.seasonId,
            raceId: race.id,
            actorId: user.id,
            action: existingSession
              ? ChampionshipAuditAction.RESULT_UPDATED
              : ChampionshipAuditAction.RESULT_CREATED,
            entityType: "RaceResultSession",
            entityId: resultSession.id,
            previousState: existingSession
              ? serializable(existingSession)
              : undefined,
            newState: serializable({
              intent: "DRAFT",
              gapMode: draftParsed.data.gapMode,
              qualifyingFormat: draftParsed.data.qualifyingFormat,
              resultCount: draftParsed.data.results.length,
              revision: resultSession.revision,
            }),
          },
        });
      });
    } catch (error) {
      console.error("Result draft persistence failed", {
        error:
          error instanceof Error
            ? { name: error.name, message: error.message }
            : "Unknown error",
        raceId: race.id,
        leagueId: draftParsed.data.leagueId,
        session: draftParsed.data.session,
      });
      return errorState(
        "Der Ergebnisentwurf konnte nicht gespeichert werden.",
      );
    }

    await carryIdentityChanges(race.id, draftParsed.data.leagueId, draftParsed.data.session, identityChanges);
    if (draftParsed.data.session === ResultSession.Qualifying) {
      await refreshDraftGridsFromQualifying(race.id, draftParsed.data.leagueId).catch((error: unknown) => {
        console.error("Grid refresh after qualifying draft failed", { raceId: race.id, error: error instanceof Error ? error.message : "unknown" });
      });
    }
    await revalidateResults(race.id);
    return successState("Ergebnisentwurf wurde gespeichert.", true);
  }

  const parsed = resultSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    return errorState(
      "Bitte prüfe die markierten Angaben.",
      parsed.error.flatten().fieldErrors as Record<string, string[]>,
    );
  }

  const prisma = getPrismaClient();
  const race = await prisma.race.findUnique({
    where: { id: parsed.data.raceId },
    include: {
      season: {
        include: {
          participatingLeagues: {
            where: { id: parsed.data.leagueId, active: true },
          },
        },
      },
      resultSessions: {
        where: {
          leagueId: parsed.data.leagueId,
          session: parsed.data.session as PrismaResultSession,
        },
        include: {
          results: {
            include: { penaltyApplications: true },
          },
        },
      },
    },
  });
  if (!race || race.season.participatingLeagues.length === 0) {
    return errorState("Rennen wurde für diese Liga nicht gefunden.");
  }
  if (parsed.data.session === ResultSession.Sprint && !race.sprint) {
    return errorState(
      "Sprint-Ergebnisse sind nur für Sprint-Rennen erlaubt.",
    );
  }
  if (race.season.archivedAt && !parsed.data.allowArchived) {
    return errorState(
      "Die Bearbeitung einer archivierten Saison muss bestätigt werden.",
    );
  }

  const existingSession = race.resultSessions[0];
  if (
    parsed.data.intent === "PUBLISH" &&
    existingSession?.lastPublicationKey === parsed.data.publicationKey
  ) {
    return successState("Dieses Ergebnis wurde bereits veröffentlicht.", true);
  }
  if (
    parsed.data.intent !== "VALIDATE" &&
    existingSession?.publicationStatus ===
      ResultPublicationStatus.PUBLISHED &&
    parsed.data.intent === "DRAFT"
  ) {
    return errorState(
      "Ein veröffentlichtes Ergebnis kann nicht wieder als Entwurf gespeichert werden.",
    );
  }
  if (
    parsed.data.intent !== "VALIDATE" &&
    existingSession &&
    (existingSession.lockedAt ||
      race.status === "COMPLETED" ||
      existingSession.publicationStatus ===
        ResultPublicationStatus.PUBLISHED) &&
    !parsed.data.confirmLockedEdit
  ) {
    return errorState(
      "Das veröffentlichte Ergebnis ist gesperrt. Bestätige die bewusste Bearbeitung.",
    );
  }

  const driverIds = new Set(
    parsed.data.results.flatMap((result) => [
      result.driverId,
      ...(result.expectedDriverId ? [result.expectedDriverId] : []),
    ]),
  );
  const teamIds = new Set(
    parsed.data.results.map((result) => result.representedTeamId),
  );
  const selectedLeague = await prisma.league.findUnique({ where: { id: parsed.data.leagueId }, select: { code: true } });
  const belowCode = selectedLeague ? leagueBelowCode(selectedLeague.code) : null;
  const leagueBelowId = belowCode
    ? (await prisma.league.findFirst({ where: { code: { equals: belowCode, mode: "insensitive" } }, select: { id: true } }))?.id ?? null
    : null;
  const [drivers, teams] = await prisma.$transaction([
    prisma.driver.findMany({
      where: { id: { in: [...driverIds] } },
      select: { id: true, leagueId: true, active: true },
    }),
    prisma.team.findMany({
      where: { id: { in: [...teamIds] } },
      select: { id: true, leagueId: true, seasonId: true },
    }),
  ]);
  if (drivers.length !== driverIds.size) {
    return errorState("Mindestens ein Fahrer wurde nicht gefunden.");
  }
  const driverById = new Map(
    drivers.map((driver) => [driver.id, driver]),
  );

  for (const result of parsed.data.results) {
    const driver = driverById.get(result.driverId);
    const expectedDriver = result.expectedDriverId
      ? driverById.get(result.expectedDriverId)
      : null;
    if (
      !driver ||
      !driverBelongsToResultContext({
        driverLeagueId: driver.leagueId,
        selectedLeagueId: parsed.data.leagueId,
        substitute: result.substitute,
        expectedDriverLeagueId:
          expectedDriver?.leagueId ?? null,
        leagueBelowId,
      })
    ) {
      return errorState(
        "Fahrer müssen zur Liga gehören oder aus der Liga direkt darunter kommen (eine F höher fahren ist erlaubt, niedriger nicht); Ersatzfahrer benötigen einen gültigen vertretenen Fahrer.",
      );
    }
  }
  if (
    teams.length !== teamIds.size ||
    teams.some(
      (team) =>
        team.leagueId !== parsed.data.leagueId ||
        team.seasonId !== race.seasonId,
    )
  ) {
    return errorState(
      "Alle Teams müssen zur ausgewählten Liga und Saison gehören.",
    );
  }

  const parsedGaps = parsed.data.results.map((result) =>
    parseGapInput(result.gapInput),
  );
  if (parsedGaps.some((gap) => gap === null)) {
    return errorState("Mindestens ein Abstand ist ungültig.");
  }
  const normalizedGaps = normalizeGaps(
    parsedGaps as NonNullable<(typeof parsedGaps)[number]>[],
    parsed.data.gapMode as ResultGapMode,
  );
  if (normalizedGaps.error) {
    return errorState(normalizedGaps.error);
  }

  const existingResultByDriver = new Map(
    (existingSession?.results ?? []).map((result) => [
      result.driverId,
      result,
    ]),
  );
  const calculations = parsed.data.results.map((result, index) => {
    const storedHistoricalApplications =
      existingResultByDriver
        .get(result.driverId)
        ?.penaltyApplications.filter(
          (application) =>
            application.source !== ResultPenaltySource.MANUAL &&
            application.active,
        ) ?? [];
    const imported = {
      penaltyMilliseconds: storedHistoricalApplications.reduce(
        (sum, application) =>
          sum + application.penaltyMilliseconds,
        0,
      ),
      disqualified: storedHistoricalApplications.some(
        (application) => application.disqualified,
      ),
    };
    return {
      key: String(result.driverId),
      order: index,
      status: result.status as ResultStatus,
      gapToLeaderMs:
        normalizedGaps.rows[index]?.gapToLeaderMs ?? null,
      lapsBehind: normalizedGaps.rows[index]?.lapsBehind ?? 0,
      importedPenaltyMs: imported.penaltyMilliseconds,
      importedDisqualified: imported.disqualified,
      hasManualOverride: result.manualOverride,
      manualPenaltyMs: Math.round(
        result.manualPenaltySeconds * 1000,
      ),
      manualDisqualified: result.manualDisqualified,
    };
  });
  const finalClassification =
    calculateFinalClassification(calculations);
  const finalByDriver = new Map(
    finalClassification.map((result) => [
      Number(result.key),
      result,
    ]),
  );
  const fastestTimes = parsed.data.results.map((result) =>
    parseFastestLapInput(result.fastestLapInput),
  );
  const fastestDrivers = fastestLapKeys(
    parsed.data.results.map((result, index) => ({
      key: String(result.driverId),
      fastestLapMs: fastestTimes[index],
      status:
        finalByDriver.get(result.driverId)?.effectiveStatus ??
        (result.status as ResultStatus),
    })),
  );

  if (
    parsed.data.intent === "PUBLISH" &&
    !finalClassification.some(
      (result) =>
        result.effectiveStatus !== ResultStatus.Dns &&
        result.effectiveStatus !== ResultStatus.Dsq,
    )
  ) {
    return errorState(
      "Ein veröffentlichtes Ergebnis benötigt mindestens einen klassifizierten Fahrer.",
    );
  }
  if (parsed.data.intent === "VALIDATE") {
    return successState("Ergebnis ist vollständig und kann veröffentlicht werden.");
  }

  const publish = parsed.data.intent === "PUBLISH";
  const previousState = existingSession
    ? serializable(existingSession)
    : undefined;
  let renderJobIds: number[] = [];
  // Set inside the transaction callback (TypeScript cannot see that assignment).
  let publishedRevision = null as number | null;

  try {
    await prisma.$transaction(async (transaction) => {
      const licenseDriverIds = parsed.data.results.map((result) => result.driverId);
      const licenseBefore = publish
        ? await licensePointTotals(transaction, race.seasonId, licenseDriverIds)
        : null;
      const resultSession = await transaction.raceResultSession.upsert({
        where: {
          raceId_leagueId_session: {
            raceId: race.id,
            leagueId: parsed.data.leagueId,
            session: parsed.data.session as PrismaResultSession,
          },
        },
        update: {
          gapMode: parsed.data.gapMode,
          qualifyingFormat: parsed.data.qualifyingFormat,
          lastPublicationKey: publish ? parsed.data.publicationKey : existingSession?.lastPublicationKey,
          publicationStatus: publish
            ? ResultPublicationStatus.PUBLISHED
            : ResultPublicationStatus.DRAFT,
          fiaPenaltyVersion: existingSession?.fiaPenaltyVersion,
          draftPayload: Prisma.DbNull,
          revision: { increment: 1 },
          lockedAt: publish ? new Date() : null,
          publishedAt: publish ? new Date() : existingSession?.publishedAt,
          publishedByUserId: publish
            ? user.id
            : existingSession?.publishedByUserId,
        },
        create: {
          raceId: race.id,
          leagueId: parsed.data.leagueId,
          session: parsed.data.session as PrismaResultSession,
          gapMode: parsed.data.gapMode,
          qualifyingFormat: parsed.data.qualifyingFormat,
          lastPublicationKey: publish ? parsed.data.publicationKey : null,
          publicationStatus: publish
            ? ResultPublicationStatus.PUBLISHED
            : ResultPublicationStatus.DRAFT,
          fiaPenaltyVersion: null,
          draftPayload: Prisma.DbNull,
          lockedAt: publish ? new Date() : null,
          publishedAt: publish ? new Date() : null,
          publishedByUserId: publish ? user.id : null,
        },
      });

      await transaction.raceResult.updateMany({
        where: { resultSessionId: resultSession.id },
        data: { position: null },
      });

      const retainedResultIds: number[] = [];
      for (const [index, result] of parsed.data.results.entries()) {
        const calculated = finalByDriver.get(result.driverId);
        if (!calculated) throw new Error("CALCULATION_MISSING");
        const row = await transaction.raceResult.upsert({
          where: {
            resultSessionId_driverId: {
              resultSessionId: resultSession.id,
              driverId: result.driverId,
            },
          },
          update: {
            representedTeamId: result.representedTeamId,
            expectedDriverId: result.substitute
              ? result.expectedDriverId
              : null,
            position: index + 1,
            startingPosition: result.startingPosition,
            baseStatus: result.status as PrismaResultStatus,
            status: calculated.effectiveStatus as PrismaResultStatus,
            gapToWinnerMs: calculated.gapToLeaderMs,
            gapToPreviousMs:
              normalizedGaps.rows[index]?.gapToPreviousMs ?? null,
            lapsBehind: calculated.lapsBehind,
            fastestLapMs: fastestTimes[index],
            qualifyingTimeMs: parseFastestLapInput(result.qualifyingTimeInput),
            qualifyingLaps: result.qualifyingLaps,
            q1TimeMs: parseFastestLapInput(result.q1TimeInput),
            q1Laps: result.q1Laps,
            q2TimeMs: parseFastestLapInput(result.q2TimeInput),
            q2Laps: result.q2Laps,
            q3TimeMs: parseFastestLapInput(result.q3TimeInput),
            q3Laps: result.q3Laps,
            tireCompound: result.tireCompound || null,
            fastestLap:
              fastestDrivers.has(String(result.driverId)) ||
              (!fastestTimes.some((value) => value !== null) &&
                result.legacyFastestLap),
            polePosition: result.polePosition,
            lapsCompleted: result.lapsCompleted,
            penaltySeconds: calculated.effectivePenaltyMs / 1000,
            effectivePenaltyMs: calculated.effectivePenaltyMs,
            adjustedTimeMs: calculated.adjustedTimeMs,
            finalPosition: calculated.finalPosition,
            notes: result.notes,
            substitute: result.substitute,
            licensePoints: result.licensePoints,
            gridPenalty: parsed.data.session === ResultSession.Qualifying ? result.gridPenalty : 0,
          },
          create: {
            resultSessionId: resultSession.id,
            driverId: result.driverId,
            representedTeamId: result.representedTeamId,
            expectedDriverId: result.substitute
              ? result.expectedDriverId
              : null,
            position: index + 1,
            startingPosition: result.startingPosition,
            baseStatus: result.status as PrismaResultStatus,
            status: calculated.effectiveStatus as PrismaResultStatus,
            gapToWinnerMs: calculated.gapToLeaderMs,
            gapToPreviousMs:
              normalizedGaps.rows[index]?.gapToPreviousMs ?? null,
            lapsBehind: calculated.lapsBehind,
            fastestLapMs: fastestTimes[index],
            qualifyingTimeMs: parseFastestLapInput(result.qualifyingTimeInput),
            qualifyingLaps: result.qualifyingLaps,
            q1TimeMs: parseFastestLapInput(result.q1TimeInput),
            q1Laps: result.q1Laps,
            q2TimeMs: parseFastestLapInput(result.q2TimeInput),
            q2Laps: result.q2Laps,
            q3TimeMs: parseFastestLapInput(result.q3TimeInput),
            q3Laps: result.q3Laps,
            tireCompound: result.tireCompound || null,
            fastestLap:
              fastestDrivers.has(String(result.driverId)) ||
              (!fastestTimes.some((value) => value !== null) &&
                result.legacyFastestLap),
            polePosition: result.polePosition,
            lapsCompleted: result.lapsCompleted,
            penaltySeconds: calculated.effectivePenaltyMs / 1000,
            effectivePenaltyMs: calculated.effectivePenaltyMs,
            adjustedTimeMs: calculated.adjustedTimeMs,
            finalPosition: calculated.finalPosition,
            notes: result.notes,
            substitute: result.substitute,
            licensePoints: result.licensePoints,
            gridPenalty: parsed.data.session === ResultSession.Qualifying ? result.gridPenalty : 0,
          },
        });
        retainedResultIds.push(row.id);

        const previousManual =
          existingResultByDriver
            .get(result.driverId)
            ?.penaltyApplications.find(
              (application) =>
                application.source === ResultPenaltySource.MANUAL &&
                application.active,
            ) ?? null;
        await transaction.resultPenaltyApplication.deleteMany({
          where: {
            resultId: row.id,
            source: ResultPenaltySource.MANUAL,
          },
        });
        if (result.manualOverride) {
          await transaction.resultPenaltyApplication.create({
            data: {
              resultId: row.id,
              source: ResultPenaltySource.MANUAL,
              penaltyType: result.manualDisqualified
                ? PrismaPenaltyType.DISQUALIFICATION
                : PrismaPenaltyType.TIME_PENALTY,
              penaltyMilliseconds: Math.round(
                result.manualPenaltySeconds * 1000,
              ),
              disqualified: result.manualDisqualified,
              reason: result.manualOverrideReason ?? "Strafe durch Race Control",
              createdByUserId: user.id,
            },
          });
          await transaction.championshipAudit.create({
            data: {
              leagueId: parsed.data.leagueId,
              seasonId: race.seasonId,
              raceId: race.id,
              actorId: user.id,
              action: ChampionshipAuditAction.RESULT_UPDATED,
              entityType: "ResultPenaltyApplication",
              entityId: row.id,
              previousState: previousManual
                ? serializable(previousManual)
                : undefined,
              newState: serializable({
                penaltyMilliseconds: Math.round(
                  result.manualPenaltySeconds * 1000,
                ),
                disqualified: result.manualDisqualified,
                reason: result.manualOverrideReason,
              }),
            },
          });
        }
      }

      await transaction.raceResult.deleteMany({
        where: {
          resultSessionId: resultSession.id,
          id: { notIn: retainedResultIds },
        },
      });
      await transaction.championshipAudit.create({
        data: {
          leagueId: parsed.data.leagueId,
          seasonId: race.seasonId,
          raceId: race.id,
          actorId: user.id,
          action: existingSession
            ? ChampionshipAuditAction.RESULT_UPDATED
            : ChampionshipAuditAction.RESULT_CREATED,
          entityType: "RaceResultSession",
          entityId: resultSession.id,
          previousState,
          newState: serializable({
            intent: parsed.data.intent,
            gapMode: parsed.data.gapMode,
            qualifyingFormat: parsed.data.qualifyingFormat,
            resultCount: parsed.data.results.length,
            revision: resultSession.revision,
          }),
        },
      });

      await synchronizeGlobalTeamPrincipalChampionship(
        transaction,
        race.id,
        user.id,
      );
      if (!publish) return;

      await recalculateChampionship(
        transaction,
        parsed.data.leagueId,
        race.seasonId,
        user.id,
        { discordDelivery: false },
      );
      if (licenseBefore) {
        await notifyLicenseThresholds(transaction, {
          seasonId: race.seasonId,
          before: licenseBefore,
          after: await licensePointTotals(transaction, race.seasonId, licenseDriverIds),
        });
      }
      renderJobIds = await enqueuePublishedResultGraphics(transaction, {
        raceId: race.id,
        leagueId: parsed.data.leagueId,
        resultSessionId: resultSession.id,
        session: parsed.data.session,
        version: resultSession.revision,
      });
      if (parsed.data.session === ResultSession.Race) {
        await recordWebhookEvent(transaction, {
          type: WebhookEventType.RaceFinished,
          source: "result-table",
          dedupeKey: `race-finished:${race.id}:${parsed.data.leagueId}:${resultSession.revision}`,
          payload: {
            raceId: race.id,
            leagueId: parsed.data.leagueId,
            seasonId: race.seasonId,
            resultSessionId: resultSession.id,
            revision: resultSession.revision,
          },
        });
      }
      // Notifications go out after the commit (see below): one row per league member
      // would otherwise keep this transaction open for seconds.
      publishedRevision = resultSession.revision;
    }, { maxWait: 10_000, timeout: 30_000 });
  } catch {
    return errorState(
      "Das Ergebnis konnte nicht gespeichert werden. Bitte prüfe die Eingaben und versuche es erneut.",
    );
  }

  if (publish && publishedRevision !== null) {
    const revision = publishedRevision;
    const track = publicRaceTrack(race);
    await afterResponse(async () => {
      try {
        const recipientIds = await leagueUserIds(prisma, parsed.data.leagueId);
        await createNotifications(
          prisma,
          recipientIds,
          {
            type: NotificationType.RaceResult,
            priority: NotificationPriority.High,
            title: parsed.data.session === ResultSession.Sprint
              ? `${track.name}: Sprint-Ergebnis veröffentlicht`
              : `${track.name}: Ergebnis veröffentlicht`,
            message:
              "Das Ergebnis wurde veröffentlicht und die Meisterschaft aktualisiert.",
            href: `/results/${race.id}`,
            relatedEntity: { type: "Race", id: race.id },
            dedupeKey: `race-result:${race.id}:${parsed.data.leagueId}:${parsed.data.session}:${revision}`,
          },
          {
            allowDiscord: parsed.data.session === ResultSession.Sprint,
            discordPurpose:
              parsed.data.session === ResultSession.Sprint
                ? DiscordChannelPurpose.SprintResults
                : DiscordChannelPurpose.RaceResults,
            leagueId: parsed.data.leagueId,
            discordContext: {
              league: race.season.participatingLeagues[0].name,
              season: race.season.name,
              race: track.name,
              track: track.circuit ?? "Mystery Track",
            },
          },
        );
      } catch (error: unknown) {
        console.error("[results] Notifications after publication failed.", {
          raceId: race.id,
          leagueId: parsed.data.leagueId,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    });
  }

  if (publish && renderJobIds.length > 0) {
    await afterResponse(async () => {
      const outcomes = await processResultGraphics(renderJobIds);
      const failed = outcomes.filter((outcome) => outcome.status === "rejected").length;
      if (failed > 0) console.error("[result-graphics] Rendering jobs failed.", { raceId: race.id, leagueId: parsed.data.leagueId, failed });
    });
  }

  await carryIdentityChanges(race.id, parsed.data.leagueId, parsed.data.session, identityChanges);
  if (parsed.data.session === ResultSession.Qualifying) {
    await refreshDraftGridsFromQualifying(race.id, parsed.data.leagueId).catch((error: unknown) => {
      console.error("Grid refresh after qualifying failed", { raceId: race.id, error: error instanceof Error ? error.message : "unknown" });
    });
  }
  await revalidateResults(race.id);
  return successState(
    publish
      ? "Ergebnis wurde veröffentlicht und die Meisterschaft neu berechnet."
      : "Ergebnis wurde als Entwurf gespeichert.",
    true,
  );
}

/** Team chosen in the editor that has no slot in this F yet: its id is the negative organization id. */
function pendingTeamOrganizationId(row: unknown): number | null {
  if (typeof row !== "object" || row === null) return null;
  const value = Number((row as Record<string, unknown>).representedTeamId);
  return Number.isInteger(value) && value < 0 ? -value : null;
}
