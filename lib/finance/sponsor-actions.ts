"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { parseMillions } from "./market-values";
import { assignSponsor, bookSponsorPayouts, removeSponsor, saveSponsor } from "./sponsor-server";
import { SPONSOR_DEAL_MESSAGES, sponsorAssignSchema, sponsorPayoutSchema, sponsorSchema } from "./schemas";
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
  try {
    await saveSponsor({ sponsorId: parsed.data.sponsorId, name: parsed.data.name, tier: parsed.data.tier, notes: parsed.data.notes, conditions, actorUserId: actor.id });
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
