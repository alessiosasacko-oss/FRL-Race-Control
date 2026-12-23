"use server";

import { revalidatePath } from "next/cache";
import { FinanceTransactionType, ResultPublicationStatus, ResultSession } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { reconcilePublishedResultFinance } from "./automation";
import { queueAutomaticFinancePublication, queueFinanceDiscordPublication } from "./discord";
import {
  createFinanceRuleVersion,
  createManualFinanceTransaction,
  saveFinancePublishSetting,
  saveResultFinanceDamage,
  bookTeamTransfer,
  setTeamStartBalance,
} from "./mutations";
import { reconcileRaceFinances } from "./reconciliation";
import { reconcileSeasonFinances } from "./season-settlement";
import {
  financeDamageSchema,
  financePublishSettingSchema,
  FINANCE_RULE_MESSAGES,
  financeRuleSchema,
  manualFinanceTransactionSchema,
  raceFinanceSchema,
  seasonFinanceSchema,
  startBalanceSchema,
  teamTransferSchema,
  TRANSFER_MESSAGES,
} from "./schemas";
import type { FinanceActionState } from "./types";

function errorState(message: string): FinanceActionState {
  return { status: "error", message };
}

function successState(message: string): FinanceActionState {
  return { status: "success", message };
}

function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "Die Finanzaktion konnte nicht abgeschlossen werden.";
  const messages: Record<string, string> = {
    RESULTS_NOT_READY: "Qualifying und Rennen müssen zuerst veröffentlicht werden.",
    NO_TEAMS: "Es wurden keine veröffentlichten Rennteilnehmer gefunden.",
    FINANCE_PUBLISHING_DISABLED: "Finance-Publishing ist für diese Liga nicht aktiv.",
    FINANCE_SETTLEMENT_NOT_FOUND: "Die Rennfinanzen müssen zuerst finalisiert werden.",
    TEAM_ORGANIZATION_NOT_FOUND: "Das technische Team ist keiner globalen Teamorganisation zugeordnet.",
    DISCORD_CHANNEL_INVALID: "Der ausgewählte Discord-Kanal ist nicht verfügbar oder dem Bot fehlen Rechte.",
    DISCORD_ROLE_INVALID: "Die ausgewählte Discord-Rolle ist nicht konfiguriert.",
    SEASON_LEAGUE_MISMATCH: "Diese Liga nimmt an der gewählten Saison nicht teil.",
    TEAM_NOT_FOUND: "Das Team hat in dieser Saison noch keinen Ligaplatz – zuerst das Team der Saison zuordnen.",
    DRIVER_NOT_FOUND: "Der Fahrer wurde nicht gefunden.",
    TRANSFER_SAME_TEAM: "Zahlendes und empfangendes Team müssen verschieden sein.",
    TRANSFER_RECEIVER_REQUIRED: "Bei einer Ablöse muss das empfangende Team gewählt werden.",
  };
  return messages[error.message] ?? "Die Finanzaktion konnte nicht abgeschlossen werden.";
}

function revalidateFinance(): void {
  revalidatePath("/admin/finance");
  revalidatePath("/admin/finance/rennen");
  revalidatePath("/admin/transfers");
  revalidatePath("/admin/results");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
}

export async function setStartBalanceAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = startBalanceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Bitte Team, Kontext, Betrag und Begründung vollständig prüfen.");
  try {
    await setTeamStartBalance({ ...parsed.data, amountEuro: BigInt(parsed.data.amountEuro), actorUserId: actor.id });
    revalidateFinance();
    return successState("Startkontostand wurde revisionssicher angepasst.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function createManualFinanceTransactionAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = manualFinanceTransactionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Bitte Buchung, Betrag und Begründung vollständig prüfen.");
  try {
    await createManualFinanceTransaction({ ...parsed.data, type: parsed.data.type as FinanceTransactionType, amountEuro: BigInt(parsed.data.amountEuro), actorUserId: actor.id });
    revalidateFinance();
    return successState("Finanzbuchung wurde erstellt und auditiert.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

function pairedRows(formData: FormData, first: string, second: string): Array<Record<string, FormDataEntryValue>> {
  const left = formData.getAll(first);
  const right = formData.getAll(second);
  return left.flatMap((value, index) => {
    const other = right[index] ?? "";
    if (String(value).trim() === "" && String(other).trim() === "") return [];
    return [{ [first]: value, [second]: other }];
  });
}

export async function saveFinanceRulesAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = financeRuleSchema.safeParse({
    ...Object.fromEntries(formData),
    positionRewards: formData.getAll("positionRewards").filter((value) => String(value).trim() !== ""),
    teamChampionshipRewards: formData.getAll("teamChampionshipRewards").filter((value) => String(value).trim() !== ""),
    penaltyPointThresholds: pairedRows(formData, "ppPoints", "ppAmountEuro").map((row) => ({ points: row.ppPoints, amountEuro: row.ppAmountEuro })),
    ruleViolationFines: pairedRows(formData, "fineLabel", "fineAmountEuro").map((row) => ({ label: row.fineLabel, amountEuro: row.fineAmountEuro })),
  });
  if (!parsed.success) {
    const known = new Set<string>(Object.values(FINANCE_RULE_MESSAGES));
    const message = parsed.error.issues.map((issue) => issue.message).find((text) => known.has(text));
    return errorState(message ?? "Die Finanzregeln enthalten ungültige Werte.");
  }
  try {
    const created = await createFinanceRuleVersion({
      leagueId: parsed.data.leagueId,
      seasonId: parsed.data.seasonId,
      applyToAllLeagues: parsed.data.applyToAllLeagues,
      actorUserId: actor.id,
      defaultStartBalanceEuro: BigInt(parsed.data.defaultStartBalanceEuro),
      participationFeeBps: parsed.data.participationFeeBps,
      superLicensePerPointEuro: BigInt(parsed.data.superLicensePerPointEuro),
      poleRewardEuro: BigInt(parsed.data.poleRewardEuro),
      fastestLapRewardEuro: BigInt(parsed.data.fastestLapRewardEuro),
      fastestLapMaxPosition: parsed.data.fastestLapMaxPosition,
      dnfFeeEuro: BigInt(parsed.data.dnfFeeEuro),
      dsqFeeEuro: BigInt(parsed.data.dsqFeeEuro),
      pitRetirementFeeEuro: BigInt(parsed.data.pitRetirementFeeEuro),
      frontWingDamageFeeEuro: BigInt(parsed.data.frontWingDamageFeeEuro),
      underfloorDamageFeeEuro: BigInt(parsed.data.underfloorDamageFeeEuro),
      sidepodDamageFeeEuro: BigInt(parsed.data.sidepodDamageFeeEuro),
      rearWingDamageFeeEuro: BigInt(parsed.data.rearWingDamageFeeEuro),
      positionRewards: parsed.data.positionRewards.map((value) => BigInt(value)),
      penaltyPointThresholds: parsed.data.penaltyPointThresholds.map((row) => ({ points: row.points, amountEuro: BigInt(row.amountEuro) })),
      teamChampionshipRewards: parsed.data.teamChampionshipRewards.map((value) => BigInt(value)),
      ruleViolationFines: parsed.data.ruleViolationFines.map((row) => ({ label: row.label, amountEuro: BigInt(row.amountEuro) })),
    });
    revalidateFinance();
    const scope = created.length > 1 ? `für ${created.length} Ligen` : "für diese Liga";
    return successState(`Neues Regelwerk ${scope} aktiviert. Bereits abgerechnete Rennen behalten ihre alten Regeln, bis du sie bewusst neu abgleichst.`);
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function bookTeamTransferAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = teamTransferSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const known = new Set<string>(TRANSFER_MESSAGES);
    return errorState(parsed.error.issues.map((issue) => issue.message).find((message) => known.has(message)) ?? "Bitte Teams, Art und Betrag prüfen.");
  }
  try {
    const result = await bookTeamTransfer({
      kind: parsed.data.kind,
      leagueId: parsed.data.leagueId,
      seasonId: parsed.data.seasonId,
      payerOrganizationId: parsed.data.payerOrganizationId,
      receiverOrganizationId: parsed.data.receiverOrganizationId,
      driverId: parsed.data.driverId,
      amountEuro: BigInt(parsed.data.amountEuro),
      note: parsed.data.note,
      actorUserId: actor.id,
    });
    revalidateFinance();
    const amount = new Intl.NumberFormat("de-DE").format(result.amountEuro);
    return successState(result.receiver
      ? `${result.label} gebucht: ${result.payer} zahlt ${amount} € an ${result.receiver}.`
      : `${result.label} gebucht: ${result.payer} zahlt ${amount} €.`);
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function reconcileRaceFinanceAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = raceFinanceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Rennen oder Liga sind ungültig.");
  try {
    const result = await reconcileRaceFinances({ ...parsed.data, actorUserId: actor.id });
    await queueAutomaticFinancePublication(parsed.data.raceId, parsed.data.leagueId, result.changed);
    revalidateFinance();
    return successState(result.changed ? `Rennfinanzen wurden als Revision ${result.revision} abgeglichen.` : "Rennfinanzen sind bereits aktuell; keine Doppelbuchung erstellt.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function reconcileSeasonFinanceAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = seasonFinanceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Saison oder Liga sind ungültig.");
  try {
    const result = await reconcileSeasonFinances({ ...parsed.data, actorUserId: actor.id });
    revalidateFinance();
    return successState(result.changed ? `Team-WM-Endauszahlung wurde als Revision ${result.revision} gebucht.` : "Die Team-WM-Endauszahlung ist bereits aktuell.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function saveFinanceDamageAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = financeDamageSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Schadensdaten sind ungültig.");
  try {
    await saveResultFinanceDamage({ ...parsed.data, actorUserId: actor.id });
    revalidateFinance();
    return successState("Finanzrelevante Schäden wurden gespeichert.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function saveFinancePublishSettingAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = financePublishSettingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Discord-Konfiguration ist unvollständig oder ungültig.");
  try {
    await saveFinancePublishSetting({ ...parsed.data, actorUserId: actor.id });
    revalidateFinance();
    return successState("Finance-Publishing wurde gespeichert.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function publishFinanceDiscordAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  await requirePermission(Permission.ManageFinance);
  const parsed = raceFinanceSchema.pick({ raceId: true, leagueId: true }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Rennen oder Liga sind ungültig.");
  try {
    const result = await queueFinanceDiscordPublication(parsed.data.raceId, parsed.data.leagueId, { force: true });
    revalidateFinance();
    return successState(result.queued ? "Discord-Veröffentlichung wurde sicher in die Outbox gelegt." : "Diese Revision ist bereits eingeplant.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function triggerAutomaticRaceFinanceAction(raceId: number, leagueId: number): Promise<void> {
  await requirePermission(Permission.ManageResults);
  const result = await reconcilePublishedResultFinance(raceId, leagueId);
  if (result.processed) revalidateFinance();
}

/** Rennwochenende abrechnen: every league of the weekend with a published race result, in one go. */
export async function reconcileWeekendFinanceAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const raceId = Number(formData.get("raceId"));
  const only = formData.getAll("leagueId").map(Number).filter((id) => Number.isInteger(id) && id > 0);
  if (!Number.isInteger(raceId) || raceId <= 0) return errorState("Rennwochenende nicht gefunden.");
  const prisma = getPrismaClient();
  const sessions = await prisma.raceResultSession.findMany({
    where: { raceId, session: ResultSession.RACE, publicationStatus: ResultPublicationStatus.PUBLISHED, ...(only.length ? { leagueId: { in: only } } : {}) },
    select: { leagueId: true, league: { select: { code: true, displayOrder: true } } },
    orderBy: { league: { displayOrder: "asc" } },
  });
  if (sessions.length === 0) return errorState("Für dieses Wochenende ist noch kein Rennergebnis veröffentlicht.");
  const done: string[] = [];
  const failed: string[] = [];
  for (const session of sessions) {
    try {
      const result = await reconcileRaceFinances({ raceId, leagueId: session.leagueId, actorUserId: actor.id, useCurrentRules: false });
      await queueAutomaticFinancePublication(raceId, session.leagueId, result.changed);
      done.push(session.league.code);
    } catch (error: unknown) {
      failed.push(`${session.league.code}: ${errorMessage(error)}`);
    }
  }
  revalidateFinance();
  if (failed.length) return errorState(`${done.length ? `Abgerechnet: ${done.join(", ")}. ` : ""}Nicht möglich – ${failed.join(" · ")}`);
  return successState(`Abgerechnet: ${done.join(", ")}.`);
}
