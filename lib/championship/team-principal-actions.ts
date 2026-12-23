"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { touchAppDataRevisionSafely } from "@/lib/live/revisions";
import { resyncSeasonTeamPrincipalChampionship } from "./team-principal-championship";

export type TeamWmResyncState = { status: "idle" | "success" | "error"; message: string };

/** Recounts the Gesamt-Team-WM of one season from its published results (no notifications). */
export async function resyncTeamPrincipalChampionshipAction(_previous: TeamWmResyncState, formData: FormData): Promise<TeamWmResyncState> {
  const actor = await requirePermission(Permission.ManageMasterData);
  const seasonId = Number(formData.get("seasonId"));
  if (!Number.isInteger(seasonId) || seasonId <= 0) return { status: "error", message: "Saison nicht gefunden." };
  try {
    const result = await resyncSeasonTeamPrincipalChampionship(seasonId, actor.id);
    revalidatePath("/championship/team-principals");
    revalidatePath("/championship");
    revalidatePath("/admin/sponsoren");
    revalidatePath("/teams/[id]", "page");
    revalidatePath("/teamchef/[id]", "page");
    await touchAppDataRevisionSafely(getPrismaClient(), ["championship", "teams"]);
    return { status: "success", message: `Neu berechnet: ${result.finalized} von ${result.races} Rennwochenenden zählen.` };
  } catch {
    return { status: "error", message: "Die Gesamt-Team-WM konnte nicht neu berechnet werden." };
  }
}
