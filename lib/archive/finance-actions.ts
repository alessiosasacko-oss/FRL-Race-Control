"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { deleteFinanceArchiveSeason, importFinanceArchive } from "./finance";
import { parseFinanceArchiveTable } from "./finance-rows";

export type FinanceArchiveActionState = { status: "idle" | "success" | "error"; message: string };

function refresh() {
  revalidatePath("/admin/archiv");
  revalidatePath("/finance/archiv");
}

/** Pasted table → replaces the finances of every season contained in it. */
export async function importFinanceArchiveAction(_previous: FinanceArchiveActionState, formData: FormData): Promise<FinanceArchiveActionState> {
  await requirePermission(Permission.ManageFinance);
  const text = formData.get("table");
  if (typeof text !== "string" || !text.trim()) return { status: "error", message: "Bitte zuerst die Tabelle einfügen." };
  if (text.length > 900_000) return { status: "error", message: "Die Tabelle ist zu groß – bitte Saison für Saison einfügen." };
  const { records, errors, seasons } = parseFinanceArchiveTable(text);
  if (errors.length) {
    const first = errors.slice(0, 3).map((error) => (error.row ? `Zeile ${error.row}: ${error.message}` : error.message)).join(" · ");
    return { status: "error", message: `${errors.length} Fehler – es wurde nichts gespeichert. ${first}` };
  }
  if (!records.length) return { status: "error", message: "Die Tabelle ist leer." };
  try {
    const result = await importFinanceArchive(records, seasons);
    refresh();
    return { status: "success", message: `${result.records} Einträge für ${seasons.map((season) => `Saison ${season}`).join(", ")} gespeichert (vorherige Einträge dieser Saisons ersetzt).` };
  } catch (error: unknown) {
    console.error("[finance-archive] Import failed.", { error: error instanceof Error ? error.message : "unknown" });
    return { status: "error", message: "Der Import ist fehlgeschlagen. Es wurde nichts gespeichert." };
  }
}

export async function deleteFinanceArchiveSeasonAction(_previous: FinanceArchiveActionState, formData: FormData): Promise<FinanceArchiveActionState> {
  await requirePermission(Permission.ManageFinance);
  const raw = formData.get("season");
  const season = typeof raw === "string" && /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
  if (!season) return { status: "error", message: "Saison fehlt." };
  try {
    const count = await deleteFinanceArchiveSeason(season);
    refresh();
    return { status: "success", message: `Finanzen von Saison ${season} gelöscht (${count} Einträge).` };
  } catch {
    return { status: "error", message: "Die Saison konnte nicht gelöscht werden." };
  }
}
