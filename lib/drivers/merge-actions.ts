"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { DriverMergeError, mergeDrivers } from "@/lib/drivers/merge";
import { logger } from "@/lib/observability/logger";

export type DriverMergeState = { status: "idle" | "error"; message: string };

/**
 * The driver on this page (`sourceId`) is a duplicate and is merged into the
 * driver picked in the form; afterwards the duplicate no longer exists.
 */
export async function mergeDriverAction(sourceId: number, _previous: DriverMergeState, formData: FormData): Promise<DriverMergeState> {
  const targetId = Number(formData.get("targetId"));
  const failure = await runMerge(sourceId, targetId, formData);
  if (failure) return failure;
  redirect(`/admin/drivers/${targetId}?notice=merged`);
}

/** Duplicates page: one pair, the admin picks which entry stays. */
export async function mergeDriverPairAction(_previous: DriverMergeState, formData: FormData): Promise<DriverMergeState> {
  const ids = [Number(formData.get("a")), Number(formData.get("b"))];
  const keepId = Number(formData.get("keep"));
  if (!ids.includes(keepId)) return { status: "error", message: "Bitte auswählen, welcher Eintrag bleibt." };
  const removeId = ids.find((id) => id !== keepId) ?? 0;
  const failure = await runMerge(removeId, keepId, formData);
  if (failure) return failure;
  redirect(`/admin/drivers/doppelte?notice=merged`);
}

async function runMerge(sourceId: number, targetId: number, formData: FormData): Promise<DriverMergeState | null> {
  const actor = await requirePermission(Permission.ManageUsers);
  if (!Number.isInteger(sourceId) || sourceId <= 0 || !Number.isInteger(targetId) || targetId <= 0) {
    return { status: "error", message: "Bitte den richtigen Fahrer auswählen." };
  }
  if (formData.get("confirm") !== "on") {
    return { status: "error", message: "Bitte bestätigen, dass der doppelte Eintrag danach gelöscht wird." };
  }
  try {
    await mergeDrivers({ sourceId, targetId, actorId: actor.id });
  } catch (error: unknown) {
    if (error instanceof DriverMergeError) return { status: "error", message: error.message };
    logger.error("Driver merge failed", error, { sourceId, targetId });
    return { status: "error", message: "Zusammenführen hat nicht geklappt – es wurde nichts verändert. Bitte erneut versuchen." };
  }
  for (const path of ["/admin/drivers", "/drivers", "/championship", "/results", "/dashboard", "/teams", "/admin/results", "/saisonarchiv"]) revalidatePath(path);
  revalidatePath("/drivers/[id]", "page");
  revalidatePath("/results/[id]", "page");
  revalidatePath("/admin/drivers/[id]", "page");
  revalidatePath("/admin/drivers/doppelte");
  return null;
}
