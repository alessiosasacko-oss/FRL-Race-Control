"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { bookSponsorPayouts, removeSponsorContract, saveSponsor, saveSponsorContract } from "./sponsor-server";
import { sponsorContractSchema, sponsorPayoutSchema, sponsorSchema } from "./schemas";
import type { FinanceActionState } from "./types";

function errorState(message: string): FinanceActionState {
  return { status: "error", message };
}

function successState(message: string): FinanceActionState {
  return { status: "success", message };
}

const errorMessages: Record<string, string> = {
  SPONSOR_EXISTS: "Einen Sponsor mit diesem Namen gibt es schon.",
  SPONSOR_CONTRACT_EXISTS: "Dieser Sponsor ist dem Team in dieser Saison schon zugewiesen – bearbeite den bestehenden Vertrag.",
  SPONSOR_CONTEXT_NOT_FOUND: "Sponsor, Team oder Saison wurden nicht gefunden.",
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && errorMessages[error.message]) return errorMessages[error.message];
  return "Die Sponsor-Aktion konnte nicht abgeschlossen werden.";
}

function revalidateSponsors(): void {
  revalidatePath("/admin/finance/sponsoren");
  revalidatePath("/admin/finance");
  revalidatePath("/finance");
  revalidatePath("/dashboard");
}

const knownMessages = new Set([
  "Der Sponsorname braucht mindestens 2 Zeichen.",
  "Platz muss mindestens 1 sein.",
  "Der Betrag darf nicht negativ sein.",
]);

function firstKnownMessage(messages: string[], fallback: string): string {
  return messages.find((message) => knownMessages.has(message)) ?? fallback;
}

export async function saveSponsorAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = sponsorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return errorState(firstKnownMessage(parsed.error.issues.map((issue) => issue.message), "Bitte den Sponsor prüfen."));
  try {
    const sponsor = await saveSponsor({ ...parsed.data, actorUserId: actor.id });
    revalidateSponsors();
    return successState(parsed.data.sponsorId ? `${sponsor.name} wurde gespeichert.` : `${sponsor.name} wurde angelegt. Jetzt kannst du ihn einem Team zuweisen.`);
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

function conditionRows(formData: FormData) {
  const ids = formData.getAll("conditionId");
  const kinds = formData.getAll("conditionKind");
  const amounts = formData.getAll("conditionAmountEuro");
  const positions = formData.getAll("conditionMaxPosition");
  const leagues = formData.getAll("conditionLeagueId");
  return ids.map((id, index) => ({
    id,
    kind: kinds[index],
    amountEuro: amounts[index],
    maxPosition: positions[index],
    leagueId: leagues[index],
  }));
}

export async function saveSponsorContractAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const parsed = sponsorContractSchema.safeParse({ ...Object.fromEntries(formData), conditions: conditionRows(formData) });
  if (!parsed.success) return errorState(firstKnownMessage(parsed.error.issues.map((issue) => issue.message), "Bitte Sponsor, Team und Bedingungen prüfen."));
  try {
    await saveSponsorContract({
      ...parsed.data,
      conditions: parsed.data.conditions.map((condition) => ({
        id: condition.id,
        kind: condition.kind,
        amountEuro: BigInt(condition.amountEuro),
        maxPosition: condition.maxPosition,
        leagueId: condition.leagueId,
      })),
      actorUserId: actor.id,
    });
    revalidateSponsors();
    return successState(parsed.data.contractId ? "Sponsorvertrag wurde gespeichert." : "Sponsor wurde dem Team zugewiesen.");
  } catch (error: unknown) {
    return errorState(errorMessage(error));
  }
}

export async function removeSponsorContractAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const contractId = Number(formData.get("contractId"));
  if (!Number.isInteger(contractId) || contractId <= 0) return errorState("Vertrag nicht gefunden.");
  try {
    const result = await removeSponsorContract(contractId, actor.id);
    revalidateSponsors();
    return successState(result === "deleted" ? "Sponsorvertrag wurde entfernt." : "Es wurde schon Geld ausgezahlt – der Vertrag ist jetzt inaktiv, die Buchungen bleiben erhalten.");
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
