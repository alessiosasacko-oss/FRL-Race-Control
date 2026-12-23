"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { logger } from "@/lib/observability/logger";
import {
  applyEinteilungDiscord,
  applyEinteilungMarketValues,
  EinteilungError,
  getEinteilungPreview,
  saveEinteilungSettings,
  type EinteilungDiscordResult,
  type EinteilungPreview,
} from "./einteilung-server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

function failure(error: unknown, context: string): { ok: false; error: string } {
  if (error instanceof EinteilungError) return { ok: false, error: error.message };
  logger.warn(context, { reason: error instanceof Error ? error.message : "unknown" });
  return { ok: false, error: "Das hat nicht geklappt. Bitte gleich noch einmal versuchen." };
}

function cleanKeys(keys: unknown): string[] {
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string").slice(0, 1000) : [];
}

export async function previewEinteilungAction(link: string): Promise<Result<EinteilungPreview>> {
  await requirePermission(Permission.ManageFinance);
  try {
    return { ok: true, data: await getEinteilungPreview(String(link ?? "")) };
  } catch (error: unknown) {
    return failure(error, "Einteilung preview failed");
  }
}

export async function applyEinteilungMarketValuesAction(link: string, keys: string[]): Promise<Result<{ changed: number }>> {
  const actor = await requirePermission(Permission.ManageFinance);
  try {
    const data = await applyEinteilungMarketValues(String(link ?? ""), cleanKeys(keys), actor.id);
    revalidatePath("/admin/transfers");
    revalidatePath("/admin/finance/marktwerte");
    return { ok: true, data };
  } catch (error: unknown) {
    return failure(error, "Einteilung market values failed");
  }
}

/** One batch of Discord changes (the page sends ~10 members per call). */
export async function applyEinteilungDiscordAction(link: string, keys: string[]): Promise<Result<EinteilungDiscordResult[]>> {
  const actor = await requirePermission(Permission.ManageAdministration);
  try {
    return { ok: true, data: await applyEinteilungDiscord(String(link ?? ""), cleanKeys(keys).slice(0, 15), actor.id) };
  } catch (error: unknown) {
    return failure(error, "Einteilung discord failed");
  }
}

export async function saveEinteilungSettingsAction(settings: unknown): Promise<Result<null>> {
  const actor = await requirePermission(Permission.ManageAdministration);
  try {
    await saveEinteilungSettings(settings, actor.id);
    revalidatePath("/admin/transfers");
    return { ok: true, data: null };
  } catch (error: unknown) {
    return failure(error, "Einteilung settings failed");
  }
}
