"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { parseMillions } from "./market-values";
import { assignSponsor, bookSponsorPayouts, removeSponsor, saveSponsor, setSponsorTargetManual } from "./sponsor-server";
import { SPONSOR_DEAL_MESSAGES, sponsorAssignSchema, sponsorPayoutSchema, sponsorSchema, sponsorTargetSchema } from "./schemas";
import type { SponsorTarget } from "./sponsor-targets";
import { sponsorConditionInfo, type SponsorCondition } from "./sponsors";
import type { FinanceActionState } from "./types";

function errorState(message: string): FinanceActionState {
  return { status: "error", message };
}

function successState(message: string): FinanceActionState {
  return { status: "success", message };
}

const errorMessages: Record<string, string> = {
  SPONSOR_EXISTS: "Einen Sponsor mit diesem Namen gibt es schon.",
  SPONSOR_CONTEXT_NOT_FOUND: "Sponsor, Team oder Saison wurden nicht gefunden.",
  SPONSOR_TARGET_NOT_FOUND: "Dieser Sponsor hat kein Saisonziel.",
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && errorMessages[error.message]) return errorMessages[error.message];
  return "Die Sponsor-Aktion konnte nicht abgeschlossen werden.";
}

function revalidateSponsors(): void {
  revalidatePath("/admin/sponsoren");
  revalidatePath("/admin/finance");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/finance/[organizationId]", "page");
  revalidatePath("/teams/[id]", "page");
  revalidatePath("/teamchef/[id]", "page");
}

export type SponsorTargetInput = { kind: string; count: string; position: string; leagues: string; rival: string; text: string; budgetMillions: string; penaltyMillions: string };

function targetFields(formData: FormData): SponsorTargetInput {
  const value = (name: string) => String(formData.get(name) ?? "");
  return { kind: value("targetKind"), count: value("targetCount"), position: value("targetPosition"), leagues: value("targetLeagues"), rival: value("targetRival"), text: value("targetText"), budgetMillions: value("targetBudget"), penaltyMillions: value("targetPenalty") };
}

/** Form values → target; null = no target, string = error message. */
function parseTarget(input: SponsorTargetInput, keepManual: SponsorTarget["manual"] = null): SponsorTarget | null | string {
  const parsed = sponsorTargetSchema.safeParse(input);
  if (!parsed.success) return SPONSOR_DEAL_MESSAGES.target;
  const data = parsed.data;
  if (data.kind === "") return null;
  const budget = parseMillions(data.budgetMillions);
  const penalty = parseMillions(data.penaltyMillions);
  if (budget === "invalid" || penalty === "invalid") return SPONSOR_DEAL_MESSAGES.amount;
  if (data.kind === "TCWM_AHEAD_OF" && !data.rival) return "Bitte den Sponsor des Vergleichsteams eintragen.";
  return {
    kind: data.kind,
    count: data.count,
    position: data.position,
    leagues: data.leagues,
    rival: data.rival || null,
    text: data.text,
    budgetEuro: budget ?? BigInt(0),
    penaltyEuro: penalty ?? BigInt(0),
    manual: keepManual,
  };
}

function goalRows(formData: FormData) {
  const ids = formData.getAll("goalId");
  const kinds = formData.getAll("goalKind");
  const amounts = formData.getAll("goalAmountMillions");
  const positions = formData.getAll("goalMaxPosition");
  const leagues = formData.getAll("goalLeagueId");
  return ids.map((id, index) => ({ id, kind: kinds[index], amountMillions: amounts[index], maxPosition: positions[index], leagueId: leagues[index] }));
}

/** Sponsor hinzufügen / bearbeiten (ohne Team) – nur Inhaber, Co-Inhaber und Race-Control Staff. */
export async function saveSponsorAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageSponsors);
  const parsed = sponsorSchema.safeParse({ ...Object.fromEntries(formData), goals: goalRows(formData) });
  if (!parsed.success) {
    const known = new Set<string>(Object.values(SPONSOR_DEAL_MESSAGES));
    return errorState(parsed.error.issues.map((issue) => issue.message).find((message) => known.has(message)) ?? "Bitte Name, Art und Ziele prüfen.");
  }
  const conditions: SponsorCondition[] = [];
  for (const goal of parsed.data.goals) {
    const amountEuro = parseMillions(goal.amountMillions);
    if (amountEuro === null || amountEuro === "invalid") return errorState(SPONSOR_DEAL_MESSAGES.amount);
    const info = sponsorConditionInfo[goal.kind];
    conditions.push({ id: goal.id, kind: goal.kind, amountEuro, maxPosition: info.needsPosition ? goal.maxPosition ?? 1 : null, leagueId: info.perLeague ? goal.leagueId : null });
  }
  const manual = formData.get("targetManual");
  const target = parseTarget(targetFields(formData), manual === "reached" || manual === "missed" ? manual : null);
  if (typeof target === "string") return errorState(target);
  if (!target && conditions.length === 0) return errorState(SPONSOR_DEAL_MESSAGES.goals);
  try {
    await saveSponsor({ sponsorId: parsed.data.sponsorId, name: parsed.data.name, tier: parsed.data.tier, notes: parsed.data.notes, conditions, target, actorUserId: actor.id });
    revalidateSponsors();
    return successState(parsed.data.sponsorId ? `${parsed.data.name} wurde gespeichert.` : `${parsed.data.name} wurde angelegt.`);
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

/** Team zuweisen, wechseln oder Sponsor wieder freigeben. */
export async function assignSponsorAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageSponsors);
  const parsed = sponsorAssignSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Bitte ein Team wählen.");
  try {
    const result = await assignSponsor({ ...parsed.data, actorUserId: actor.id });
    revalidateSponsors();
    return successState(result.teamName ? `Zugewiesen an ${result.teamName}.` : "Sponsor ist wieder frei.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function removeSponsorAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageSponsors);
  const sponsorId = Number(formData.get("sponsorId"));
  if (!Number.isInteger(sponsorId) || sponsorId <= 0) return errorState("Sponsor nicht gefunden.");
  try {
    const result = await removeSponsor(sponsorId, actor.id);
    revalidateSponsors();
    return successState(result === "deleted" ? "Sponsor wurde gelöscht." : "Es wurde schon Geld ausgezahlt – der Sponsor ist ausgeblendet, die Buchungen bleiben erhalten.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function bookSponsorPayoutsAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = sponsorPayoutSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState("Saison ist ungültig.");
  try {
    const result = await bookSponsorPayouts({ ...parsed.data, actorUserId: actor.id });
    revalidateSponsors();
    if (result.booked === 0 && result.skipped === 0) return successState("Es sind keine neuen Sponsorgelder fällig.");
    const skipped = result.skipped > 0 ? ` ${result.skipped} Zahlung(en) übersprungen, weil das Team in dieser Saison keinen Ligaplatz hat.` : "";
    return successState(`${result.booked} Sponsorzahlung(en) über ${new Intl.NumberFormat("de-DE").format(result.totalEuro)} € gebucht.${skipped}`);
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export type SponsorBulkRow = {
  name: string;
  tier: "MAIN" | "SECONDARY";
  notes: string;
  organizationId: number | null;
  target: SponsorTargetInput;
  goals: Array<{ id: string; kind: string; amountMillions: string; maxPosition: string; leagueId: string }>;
};

export type SponsorBulkResult = {
  status: "success" | "error";
  message: string;
  rows: Array<{ index: number; sponsorId: number | null; error: string | null }>;
};

/**
 * Creates several sponsors in one go (the big "Sponsoren hinzufügen" page).
 * Every row is saved on its own, so one broken row does not stop the others.
 * Pictures are uploaded afterwards by the page with the returned sponsor ids.
 */
export async function saveSponsorsBulkAction(seasonId: number | null, rows: SponsorBulkRow[]): Promise<SponsorBulkResult> {
  const actor = await requirePermission(Permission.ManageSponsors);
  if (!Array.isArray(rows) || rows.length === 0) return { status: "error", message: "Bitte mindestens einen Sponsor eintragen.", rows: [] };
  if (rows.length > 60) return { status: "error", message: "Höchstens 60 Sponsoren auf einmal.", rows: [] };
  const results: SponsorBulkResult["rows"] = [];
  for (const [index, row] of rows.entries()) {
    const parsed = sponsorSchema.safeParse({ name: row.name, tier: row.tier, notes: row.notes, goals: row.goals });
    if (!parsed.success) {
      const known = new Set<string>(Object.values(SPONSOR_DEAL_MESSAGES));
      results.push({ index, sponsorId: null, error: parsed.error.issues.map((issue) => issue.message).find((message) => known.has(message)) ?? "Bitte Name, Art und Ziele prüfen." });
      continue;
    }
    const conditions: SponsorCondition[] = [];
    let amountError = false;
    for (const goal of parsed.data.goals) {
      const amountEuro = parseMillions(goal.amountMillions);
      if (amountEuro === null || amountEuro === "invalid") { amountError = true; break; }
      const info = sponsorConditionInfo[goal.kind];
      conditions.push({ id: goal.id, kind: goal.kind, amountEuro, maxPosition: info.needsPosition ? goal.maxPosition ?? 1 : null, leagueId: info.perLeague ? goal.leagueId : null });
    }
    if (amountError) {
      results.push({ index, sponsorId: null, error: SPONSOR_DEAL_MESSAGES.amount });
      continue;
    }
    const target = parseTarget(row.target);
    if (typeof target === "string" || (!target && conditions.length === 0)) {
      results.push({ index, sponsorId: null, error: typeof target === "string" ? target : SPONSOR_DEAL_MESSAGES.goals });
      continue;
    }
    try {
      const sponsor = await saveSponsor({ sponsorId: null, name: parsed.data.name, tier: parsed.data.tier, notes: parsed.data.notes, conditions, target, actorUserId: actor.id });
      if (row.organizationId && seasonId) {
        await assignSponsor({ sponsorId: sponsor.id, seasonId, organizationId: row.organizationId, actorUserId: actor.id });
      }
      results.push({ index, sponsorId: sponsor.id, error: null });
    } catch (error: unknown) {
      results.push({ index, sponsorId: null, error: errorMessage(error) });
    }
  }
  revalidateSponsors();
  const saved = results.filter((row) => row.sponsorId !== null).length;
  const failed = results.length - saved;
  return {
    status: failed === 0 ? "success" : "error",
    message: failed === 0 ? `${saved} Sponsor${saved === 1 ? "" : "en"} angelegt.` : `${saved} angelegt, ${failed} mit Fehler – bitte die markierten Zeilen prüfen.`,
    rows: results,
  };
}

/** Tick a season target as reached / missed by hand, or back to automatic. */
export async function setSponsorTargetManualAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageSponsors);
  const sponsorId = Number(formData.get("sponsorId"));
  const value = formData.get("manual");
  if (!Number.isInteger(sponsorId) || sponsorId <= 0) return errorState("Sponsor nicht gefunden.");
  const manual = value === "reached" || value === "missed" ? value : null;
  try {
    await setSponsorTargetManual(sponsorId, manual, actor.id);
    revalidateSponsors();
    return successState(manual === "reached" ? "Als erreicht markiert." : manual === "missed" ? "Als verfehlt markiert." : "Status wird wieder automatisch berechnet.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}
