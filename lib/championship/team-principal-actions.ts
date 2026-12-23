"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { rebuildGlobalTeamPrincipalStandings, resyncSeasonTeamPrincipalChampionship } from "./team-principal-championship";

export type TeamWmResyncState = { status: "idle" | "success" | "error"; message: string };

/** Recounts the Gesamt-Team-WM of one season from its published results (no notifications). */
async function refreshTeamWm(): Promise<void> {
  revalidatePath("/championship/team-principals");
  revalidatePath("/championship");
  revalidatePath("/dashboard");
  revalidatePath("/admin/sponsoren");
  revalidatePath("/teams/[id]", "page");
  revalidatePath("/teamchef/[id]", "page");
  await touchAppDataRevisionSafely(getPrismaClient(), ["championship", "teams"]);
}

/** Joker eintragen: the team's points of this weekend count twice in the Gesamt-Team-WM only. */
export async function addGlobalJokerAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const raceId = Number(formData.get("raceId"));
  const organizationId = Number(formData.get("organizationId"));
  if (!Number.isInteger(raceId) || raceId <= 0 || !Number.isInteger(organizationId) || organizationId <= 0) {
    return { status: "error", message: "Bitte Rennwochenende und Team wählen." };
  }
  const database = getPrismaClient();
  try {
    const [race, organization] = await Promise.all([
      database.race.findUnique({ where: { id: raceId }, select: { seasonId: true, round: true } }),
      database.teamOrganization.findUnique({ where: { id: organizationId }, select: { name: true } }),
    ]);
    if (!race || !organization) return { status: "error", message: "Rennwochenende oder Team nicht gefunden." };
    const earlier = await database.globalTeamJoker.findMany({
      where: { organizationId, race: { seasonId: race.seasonId }, NOT: { raceId } },
      select: { race: { select: { round: true } } },
    });
    await database.$transaction(async (transaction) => {
      await transaction.globalTeamJoker.upsert({
        where: { raceId_organizationId: { raceId, organizationId } },
        update: {},
        create: { raceId, organizationId, createdByUserId: actor.id },
      });
      await rebuildGlobalTeamPrincipalStandings(transaction, race.seasonId, actor.id);
      await transaction.systemAuditLog.create({ data: { actorId: actor.id, action: "GLOBAL_JOKER_SET", entityType: "Race", entityId: raceId, metadata: { organizationId } } });
    }, { timeout: 60_000 });
    await refreshTeamWm();
    const note = earlier.length ? ` Hinweis: ${organization.name} hat in dieser Saison schon einen Joker (R${earlier.map((entry) => entry.race.round).join(", R")}).` : "";
    return { status: "success", message: `Joker für ${organization.name} in R${race.round} eingetragen – Punkte zählen in der Gesamt-Team-WM doppelt.${note}` };
  } catch {
    return { status: "error", message: "Der Joker konnte nicht eingetragen werden." };
  }
}

/** Joker wieder entfernen. */
export async function removeGlobalJokerAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const jokerId = Number(formData.get("jokerId"));
  if (!Number.isInteger(jokerId) || jokerId <= 0) return { status: "error", message: "Joker nicht gefunden." };
  const database = getPrismaClient();
  try {
    const joker = await database.globalTeamJoker.findUnique({ where: { id: jokerId }, select: { raceId: true, organizationId: true, race: { select: { seasonId: true } } } });
    if (!joker) return { status: "error", message: "Joker nicht gefunden." };
    await database.$transaction(async (transaction) => {
      await transaction.globalTeamJoker.delete({ where: { id: jokerId } });
      await rebuildGlobalTeamPrincipalStandings(transaction, joker.race.seasonId, actor.id);
      await transaction.systemAuditLog.create({ data: { actorId: actor.id, action: "GLOBAL_JOKER_REMOVED", entityType: "Race", entityId: joker.raceId, metadata: { organizationId: joker.organizationId } } });
    }, { timeout: 60_000 });
    await refreshTeamWm();
    return { status: "success", message: "Joker entfernt." };
  } catch {
    return { status: "error", message: "Der Joker konnte nicht entfernt werden." };
  }
}

export async function resyncTeamPrincipalChampionshipAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const seasonId = Number(formData.get("seasonId"));
  if (!Number.isInteger(seasonId) || seasonId <= 0) return { status: "error", message: "Saison nicht gefunden." };
  try {
    const result = await resyncSeasonTeamPrincipalChampionship(seasonId, actor.id);
    await refreshTeamWm();
    return { status: "success", message: `Neu berechnet: ${result.finalized} von ${result.races} Rennwochenenden zählen.` };
  } catch {
    return { status: "error", message: "Die Gesamt-Team-WM konnte nicht neu berechnet werden." };
  }
}

/** Punktabzug / Korrektur in der Gesamt-Team-WM (z. B. −30 wegen Team-Strafpunkten). */
export async function addGlobalAdjustmentAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const seasonId = Number(formData.get("seasonId"));
  const organizationId = Number(formData.get("organizationId"));
  const points = Number(String(formData.get("points") ?? "").trim().replace(",", "."));
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  if (!Number.isInteger(seasonId) || seasonId <= 0 || !Number.isInteger(organizationId) || organizationId <= 0) return { status: "error", message: "Bitte ein Team wählen." };
  if (!Number.isFinite(points) || points === 0 || Math.abs(points) > 10_000) return { status: "error", message: "Bitte Punkte eingeben, z. B. -30 für einen Abzug." };
  if (reason.length < 3) return { status: "error", message: "Bitte einen Grund angeben, z. B. „Team-Strafpunkte“." };
  const database = getPrismaClient();
  try {
    const organization = await database.teamOrganization.findUnique({ where: { id: organizationId }, select: { name: true } });
    if (!organization) return { status: "error", message: "Team nicht gefunden." };
    await database.$transaction(async (transaction) => {
      const adjustment = await transaction.globalTeamAdjustment.create({ data: { seasonId, organizationId, points, reason, createdByUserId: actor.id }, select: { id: true } });
      await rebuildGlobalTeamPrincipalStandings(transaction, seasonId, actor.id);
      await transaction.systemAuditLog.create({ data: { actorId: actor.id, action: "GLOBAL_ADJUSTMENT_ADDED", entityType: "GlobalTeamAdjustment", entityId: adjustment.id, metadata: { seasonId, organizationId, points, reason } } });
    }, { timeout: 60_000 });
    await refreshTeamWm();
    return { status: "success", message: `${points > 0 ? "+" : ""}${points} Punkte für ${organization.name} in der Gesamt-Team-WM eingetragen.` };
  } catch {
    return { status: "error", message: "Die Korrektur konnte nicht gespeichert werden." };
  }
}

export async function removeGlobalAdjustmentAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const adjustmentId = Number(formData.get("adjustmentId"));
  if (!Number.isInteger(adjustmentId) || adjustmentId <= 0) return { status: "error", message: "Korrektur nicht gefunden." };
  const database = getPrismaClient();
  try {
    const adjustment = await database.globalTeamAdjustment.findUnique({ where: { id: adjustmentId }, select: { seasonId: true, organizationId: true, points: true } });
    if (!adjustment) return { status: "error", message: "Korrektur nicht gefunden." };
    await database.$transaction(async (transaction) => {
      await transaction.globalTeamAdjustment.delete({ where: { id: adjustmentId } });
      await rebuildGlobalTeamPrincipalStandings(transaction, adjustment.seasonId, actor.id);
      await transaction.systemAuditLog.create({ data: { actorId: actor.id, action: "GLOBAL_ADJUSTMENT_REMOVED", entityType: "GlobalTeamAdjustment", entityId: adjustmentId, metadata: { organizationId: adjustment.organizationId, points: adjustment.points } } });
    }, { timeout: 60_000 });
    await refreshTeamWm();
    return { status: "success", message: "Korrektur entfernt." };
  } catch {
    return { status: "error", message: "Die Korrektur konnte nicht entfernt werden." };
  }
}
