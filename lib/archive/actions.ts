"use server";

import { revalidatePath } from "next/cache";
import { normalizeCountryCode } from "@/lib/countries";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { reconcileDriverCareerStatsMany } from "@/lib/drivers/career-stats";
import { refreshStatsCache } from "@/lib/stats/cache";
import { claimArchiveResults, deleteArchiveSeason, ensureArchiveDriverForUser, importArchiveRaces, linkArchiveDriver, replaceArchiveRaceResults } from "./archive";
import { getPrismaClient } from "@/lib/db/prisma";
import { ARCHIVE_LIMITS, archiveDriverKey, validateArchiveRows, type ArchiveRowDraft } from "./rows";

export type ArchiveActionState = { status: "idle" | "success" | "error"; message: string };

function refresh() {
  revalidatePath("/admin/archiv");
  revalidatePath("/saisonarchiv", "layout");
  revalidatePath("/statistiken");
  revalidatePath("/drivers", "layout");
  refreshStatsCache();
}

function draftsFrom(value: FormDataEntryValue | null): ArchiveRowDraft[] | null {
  if (typeof value !== "string" || value.length > 2_000_000) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed) || parsed.length > ARCHIVE_LIMITS.rows) return null;
    const text = (input: unknown) => (typeof input === "string" ? input.slice(0, 200) : typeof input === "number" ? String(input) : "");
    return parsed.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        season: text(row.season),
        league: text(row.league),
        round: text(row.round),
        race: text(row.race),
        position: text(row.position),
        driver: text(row.driver),
        team: text(row.team),
        pole: row.pole === true,
        fastestLap: row.fastestLap === true,
        points: text(row.points),
      };
    });
  } catch {
    return null;
  }
}

/** Optional nation per driver name (from a Racing League Tools file), keyed like the archive. */
function countriesFrom(value: FormDataEntryValue | null): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof value !== "string" || !value || value.length > 200_000) return map;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return map;
    for (const [name, code] of Object.entries(parsed as Record<string, unknown>).slice(0, 2000)) {
      const country = typeof code === "string" ? normalizeCountryCode(code) : null;
      if (country && name.trim()) map.set(archiveDriverKey(name), country);
    }
  } catch {
    // No nations: the import still works.
  }
  return map;
}

/** Imports the checked table. Existing races (same season, league, round) are replaced. */
export async function importArchiveAction(_previous: ArchiveActionState, formData: FormData): Promise<ArchiveActionState> {
  await requirePermission(Permission.ManageResults);
  const drafts = draftsFrom(formData.get("rows"));
  if (!drafts) return { status: "error", message: "Die Tabelle konnte nicht gelesen werden." };
  const { races, errors, rowCount } = validateArchiveRows(drafts);
  if (errors.length) return { status: "error", message: `Bitte zuerst ${errors.length} Fehler in der Tabelle beheben.` };
  if (!rowCount) return { status: "error", message: "Die Tabelle ist leer." };
  try {
    const result = await importArchiveRaces(races, countriesFrom(formData.get("countries")));
    const claimed = await claimArchiveResults();
    await reconcileDriverCareerStatsMany([...result.affectedDriverIds, ...claimed.driverIds]);
    refresh();
    const replaced = result.replacedResults ? ` (${result.replacedResults} alte Einträge ersetzt)` : "";
    const unlinked = result.unlinkedNames ? ` ${result.unlinkedNames} Namen ohne App-Fahrer – unten bei „Fahrer zuordnen“ prüfen.` : "";
    return { status: "success", message: `${result.races} Rennen mit ${result.results} Ergebnissen importiert${replaced}.${unlinked}` };
  } catch (error: unknown) {
    console.error("[archive] Import failed.", { error: error instanceof Error ? error.message : "unknown" });
    return { status: "error", message: "Der Import ist fehlgeschlagen. Es wurde nichts gespeichert." };
  }
}

/** Links every archived name that matches exactly one app driver (also without "F2" etc.). */
export async function autoLinkArchiveAction(_previous: ArchiveActionState, _formData: FormData): Promise<ArchiveActionState> {
  await requirePermission(Permission.ManageResults);
  try {
    const claimed = await claimArchiveResults();
    await reconcileDriverCareerStatsMany(claimed.driverIds);
    refresh();
    return claimed.names
      ? { status: "success", message: `${claimed.names} Namen automatisch mit App-Fahrern verknüpft.` }
      : { status: "success", message: "Keine weiteren eindeutigen Treffer gefunden – die übrigen Namen bitte von Hand zuordnen." };
  } catch {
    return { status: "error", message: "Die automatische Zuordnung ist fehlgeschlagen." };
  }
}

/** Links an archived name to an app driver ("" removes the link). */
export async function linkArchiveDriverAction(_previous: ArchiveActionState, formData: FormData): Promise<ArchiveActionState> {
  await requirePermission(Permission.ManageResults);
  const rawKey = formData.get("driverKey");
  const rawDriver = formData.get("driverId");
  const driverKey = typeof rawKey === "string" ? archiveDriverKey(rawKey) : "";
  let driverId = typeof rawDriver === "string" && /^\d+$/.test(rawDriver) ? Number(rawDriver) : null;
  // "u:12" = registered user without driver profile (no league) → gets a former-driver profile.
  const userId = typeof rawDriver === "string" && /^u:\d+$/.test(rawDriver) ? Number(rawDriver.slice(2)) : null;
  const rawCountry = formData.get("countryCode");
  const countryCode = typeof rawCountry === "string" ? normalizeCountryCode(rawCountry) ?? null : null;
  if (!driverKey) return { status: "error", message: "Name fehlt." };
  try {
    if (userId) driverId = await ensureArchiveDriverForUser(userId, countryCode);
    const result = await linkArchiveDriver(driverKey, driverId, countryCode);
    await reconcileDriverCareerStatsMany(result.affectedDriverIds);
    refresh();
    return { status: "success", message: driverId ? `${result.updated} Ergebnisse zugeordnet.` : "Gespeichert." };
  } catch {
    return { status: "error", message: "Die Zuordnung konnte nicht gespeichert werden." };
  }
}

export async function deleteArchiveSeasonAction(_previous: ArchiveActionState, formData: FormData): Promise<ArchiveActionState> {
  await requirePermission(Permission.ManageResults);
  const raw = formData.get("seasonId");
  const seasonId = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : 0;
  if (!seasonId) return { status: "error", message: "Saison fehlt." };
  try {
    const result = await deleteArchiveSeason(seasonId);
    await reconcileDriverCareerStatsMany(result.affectedDriverIds);
    refresh();
    return { status: "success", message: "Saison aus dem Archiv gelöscht." };
  } catch {
    return { status: "error", message: "Die Saison konnte nicht gelöscht werden." };
  }
}

/**
 * Saves one archived race edited in the season archive (Qualifying = pole, Rennen = classification).
 * The rows are checked like an import; season, league and round of the race do not change.
 */
export async function saveArchiveRaceAction(_previous: ArchiveActionState, formData: FormData): Promise<ArchiveActionState> {
  await requirePermission(Permission.ManageResults);
  const rawRace = formData.get("raceId");
  const raceId = typeof rawRace === "string" && /^\d+$/.test(rawRace) ? Number(rawRace) : 0;
  const drafts = draftsFrom(formData.get("rows"));
  if (!raceId || !drafts) return { status: "error", message: "Das Ergebnis konnte nicht gelesen werden." };
  const race = await getPrismaClient().archiveRace.findUnique({ where: { id: raceId }, select: { round: true, name: true, season: { select: { name: true, leagueCode: true } } } });
  if (!race) return { status: "error", message: "Rennen nicht gefunden." };
  // Season, league and round only serve the checks; the race itself stays where it is.
  const { races, errors } = validateArchiveRows(drafts.map((draft) => ({ ...draft, season: race.season.name, league: race.season.leagueCode, round: String(race.round), race: race.name })));
  if (errors.length) return { status: "error", message: errors.slice(0, 3).map((error) => (error.row ? `Zeile ${error.row}: ${error.message}` : error.message)).join(" · ") };
  const rows = (races[0]?.results ?? []).map((result) => ({
    position: result.position, status: result.status, driverName: result.driverName, driverKey: result.driverKey,
    team: result.team, pole: result.pole, fastestLap: result.fastestLap, points: result.points,
  }));
  try {
    const result = await replaceArchiveRaceResults(raceId, rows);
    await reconcileDriverCareerStatsMany(result.affectedDriverIds);
    refresh();
    return { status: "success", message: `Gespeichert: ${result.results} Ergebnisse.` };
  } catch (error: unknown) {
    console.error("[archive] Saving a race failed.", { raceId, error: error instanceof Error ? error.message : "unknown" });
    return { status: "error", message: "Das Ergebnis konnte nicht gespeichert werden. Es wurde nichts geändert." };
  }
}
