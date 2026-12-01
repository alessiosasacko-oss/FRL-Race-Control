"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { saveLeagueMarketValues } from "./market-value-server";
import { checkLeagueMarketValues } from "./market-values";
import type { FinanceActionState } from "./types";

export async function saveLeagueMarketValuesAction(_previous: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const actor = await requirePermission(Permission.ManageFinance);
  const leagueId = Number(formData.get("leagueId"));
  if (!Number.isInteger(leagueId) || leagueId <= 0) return { status: "error", message: "Liga nicht gefunden." };
  const driverIds = formData.getAll("driverId").map(Number);
  const names = formData.getAll("driverName").map(String);
  const values = formData.getAll("marketValue").map(String);
  if (driverIds.some((id) => !Number.isInteger(id) || id <= 0) || names.length !== driverIds.length || values.length !== driverIds.length) {
    return { status: "error", message: "Die Fahrerliste ist ungültig – Seite neu laden." };
  }
  const check = checkLeagueMarketValues(String(formData.get("minMillions") ?? ""), String(formData.get("maxMillions") ?? ""), driverIds.map((driverId, index) => ({ driverId, name: names[index] ?? "", value: values[index] ?? "" })));
  if (!check.ok) return { status: "error", message: check.message };
  try {
    const result = await saveLeagueMarketValues({ leagueId, minEuro: check.minEuro, maxEuro: check.maxEuro, values: check.values, actorUserId: actor.id });
    revalidatePath("/admin/finance/marktwerte");
    revalidatePath("/admin/finance");
    return { status: "success", message: `FRL ${result.leagueCode} gespeichert · ${result.changed} Marktwert(e) geändert.` };
  } catch {
    return { status: "error", message: "Die Marktwerte konnten nicht gespeichert werden." };
  }
}
