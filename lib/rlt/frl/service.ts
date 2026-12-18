import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { countryCodeFromLegacyFlag } from "@/lib/countries";
import { getChampionshipPageData, getRaceResults } from "@/lib/championship/queries";
import type { RaceResultsView, ResultRowView, ResultSessionView } from "@/lib/championship/types";
import { leagueAccentColor } from "@/lib/championship/league-colors";
import { safeGraphicAssetDataUrl } from "@/lib/graphics/result-graphic-storage";
import { renderRltLayout } from "../render";
import { findLayout, loadRltTheme } from "../theme";
import { frlRaceSessionData } from "./race-session";
import { activeUploadedThemeDir, type ActiveRltTheme } from "./theme-store";

/** The RLT theme the league uses (Dark373 "F1 2024 Theme", GPL-3.0, see NOTICE.md in the folder). */
export const FRL_RLT_THEME_DIR = path.join(process.cwd(), "assets", "rlt-themes", "dark373-f1-2024");
const FALLBACK_FONT = path.join(process.cwd(), "assets", "graphics", "fonts", "NotoSans-Regular.ttf");
const FONT_MAPS = path.join(process.cwd(), "assets", "rlt-fonts");

/** Per theme: which layout draws the race classification, the language and the options FRL uses. */
const THEME_PRESETS: Record<string, { raceVersion: number; localizationId: string; properties: Record<string, unknown> }> = {
  "dark373.f1_2026_theme": {
    raceVersion: 1,
    localizationId: "en-GB",
    properties: {
      RaceStops: false, RaceKPH: false, RaceOvertakes: false, RacePosLoss: false, RaceLeadLaps: false,
      RaceLeadDistance: false, RaceDistancePct: false, RaceStints: false, RaceDOTD: false, RaceMostLapsLed: false, RaceBestMoment: false,
      TeamNameColour: true, RacePenalty: "Do Not Render",
    },
  },
};
const DEFAULT_PRESET = { raceVersion: 1, localizationId: "de-DE", properties: {} as Record<string, unknown> };

/** The uploaded licensed theme when one is active, otherwise the bundled F1 2024 theme. */
export async function activeRltTheme(): Promise<{ theme: ReturnType<typeof loadRltTheme>; uploaded: ActiveRltTheme | null }> {
  const uploaded = await activeUploadedThemeDir().catch((error: unknown) => {
    console.error("[rlt-graphics] Uploaded theme unavailable, using the bundled theme.", { code: error instanceof Error ? error.message : "UnknownError" });
    return null;
  });
  if (uploaded) return { theme: loadRltTheme(uploaded.dir, { fontMapsDir: FONT_MAPS }), uploaded: uploaded.meta };
  return { theme: loadRltTheme(FRL_RLT_THEME_DIR, { fontMapsDir: FONT_MAPS }), uploaded: null };
}

function dataUrlBuffer(value: string | null) {
  if (!value?.startsWith("data:")) return null;
  const comma = value.indexOf(",");
  return comma < 0 ? null : Buffer.from(value.slice(comma + 1), "base64");
}

/** Themes use a dark logo on light rows (P1/P2); the app keeps one logo, so a black silhouette stands in. */
async function darkLogo(buffer: Buffer) {
  try {
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let index = 0; index < data.length; index += 4) { data[index] = 17; data[index + 1] = 17; data[index + 2] = 17; }
    return await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  } catch {
    return null;
  }
}

async function flagPng(code: string) {
  try {
    const svg = await readFile(path.join(process.cwd(), "public", "flags", `${code.toLowerCase()}.svg`));
    // RLT flags are 4:3 bitmaps; 160×120 is plenty for 40 px rows.
    return await sharp(svg, { density: 144 }).resize(160, 120, { fit: "fill" }).png().toBuffer();
  } catch {
    return null;
  }
}

export type RltRenderedGraphic = { png: Buffer; width: number; height: number };

type AssetRow = { teamId: number; logoUrl: string | null; flag: string };

async function loadAssets(rows: AssetRow[]) {
  const assets = new Map<string, Buffer>();
  const teams = new Map(rows.map((row) => [row.teamId, row.logoUrl]));
  await Promise.all([...teams].map(async ([teamId, url]) => {
    const buffer = dataUrlBuffer(await safeGraphicAssetDataUrl(url).catch(() => null));
    if (!buffer) return;
    assets.set(`team:${teamId}`, buffer);
    const dark = await darkLogo(buffer);
    if (dark) assets.set(`team-dark:${teamId}`, dark);
  }));
  const flags = new Set(rows.map((row) => countryCodeFromLegacyFlag(row.flag)).filter((code): code is string => Boolean(code)));
  await Promise.all([...flags].map(async (code) => {
    const png = await flagPng(code);
    if (png) assets.set(`flag:${code}`, png);
  }));
  const frlLogo = await readFile(path.join(process.cwd(), "public", "images", "frl-logo.png")).catch(() => null);
  if (frlLogo) assets.set("frl", frlLogo);
  return assets;
}

async function drawRace(view: RaceResultsView, session: ResultSessionView, seasonLabel?: string): Promise<RltRenderedGraphic> {
  const assets = await loadAssets(session.results.map((row) => ({ teamId: row.representedTeam.id, logoUrl: row.representedTeam.logoUrl, flag: row.driver.flag })));
  const league = view.race.season.league;
  const data = frlRaceSessionData(view, session, {
    teamLogo: (teamId) => assets.has(`team:${teamId}`) ? `asset:team:${teamId}` : null,
    teamDarkLogo: (teamId) => assets.has(`team-dark:${teamId}`) ? `asset:team-dark:${teamId}` : null,
    flag: (value) => {
      const code = countryCodeFromLegacyFlag(value);
      return code && assets.has(`flag:${code}`) ? `asset:flag:${code}` : null;
    },
    driverImage: () => null,
    frlLogo: assets.has("frl") ? "asset:frl" : null,
  }, leagueAccentColor(league));
  if (seasonLabel) data.Season.Name = seasonLabel;
  const { theme } = await activeRltTheme();
  const preset = THEME_PRESETS[theme.id] ?? DEFAULT_PRESET;
  const layout = findLayout(theme, "RaceResults", preset.raceVersion) ?? findLayout(theme, "RaceResults", 1);
  if (!layout) throw new Error("RLT_LAYOUT_MISSING");
  const result = await renderRltLayout({ theme, layout, data, assets, localizationId: preset.localizationId, properties: preset.properties, fallbackFontFile: FALLBACK_FONT });
  return { png: result.png, width: result.width, height: result.height };
}

/** Race (or sprint) classification of one league, drawn with the league's RLT theme. */
export async function renderFrlRaceClassification(input: { raceId: number; leagueId: number; sprint?: boolean }): Promise<RltRenderedGraphic> {
  const view = await getRaceResults(input.raceId, input.leagueId, false);
  if (!view) throw new Error("RLT_RACE_NOT_FOUND");
  const wanted = input.sprint ? "SPRINT" : "RACE";
  const session = view.sessions.find((value) => value.session === wanted && value.publicationStatus === "PUBLISHED");
  if (!session) throw new Error("RLT_SESSION_NOT_PUBLISHED");
  if (!session.results.length) throw new Error("RLT_NO_RESULTS");
  return drawRace(view, session);
}

/**
 * Invented race with the league's real drivers, teams, logos and flags – only drawn,
 * never stored. The header says "TESTERGEBNIS" so the picture cannot pass as real.
 */
export async function renderFrlDemoClassification(input: { leagueId: number }): Promise<RltRenderedGraphic> {
  const page = await getChampionshipPageData({ q: "", leagueId: input.leagueId, table: "drivers" });
  const season = page.selectedSeason;
  if (!season) throw new Error("RLT_NO_SEASON");
  const drivers = page.drivers.filter((standing) => standing.driver.team).slice(0, 20);
  if (!drivers.length) throw new Error("RLT_NO_DRIVERS");
  const order = demoOrder(drivers.length);
  const grid = demoOrder(drivers.length, 11).map((value) => value + 1);
  const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const fastestIndex = Math.min(3, drivers.length - 1);
  const results = order.map((driverIndex, index) => {
    const standing = drivers[driverIndex];
    const team = standing.driver.team!;
    const position = index + 1;
    const dnf = drivers.length > 12 && position === drivers.length - 1;
    return {
      id: -position, driverId: standing.driver.id, representedTeamId: team.id, expectedDriverId: null,
      position, finalPosition: position, startingPosition: grid[index],
      baseStatus: "FINISHED", status: dnf ? "DNF" : "FINISHED",
      gapToWinnerMs: index ? index * 2_843 + (index % 3) * 417 : null, gapToPreviousMs: null,
      lapsBehind: drivers.length > 12 && position === drivers.length - 2 ? 1 : 0,
      totalTimeMs: index ? null : 3_412_587, adjustedTimeMs: index ? null : 3_412_587,
      fastestLapMs: 103_412 + ((index * 389) % 2_100), fastestLap: index === fastestIndex,
      qualifyingTimeMs: null, qualifyingLaps: null, q1TimeMs: null, q1Laps: null, q2TimeMs: null, q2Laps: null, q3TimeMs: null, q3Laps: null,
      tireCompound: null, polePosition: false, lapsCompleted: dnf ? 18 : 33, classifiedPercentage: null,
      penaltySeconds: 0, licensePoints: 0, gridPenalty: 0, effectivePenaltyMs: 0, notes: null, substitute: false,
      racePoints: points[index] ?? 0, bonusPoints: index === fastestIndex && index < 10 ? 1 : 0, teamPoints: 0,
      driver: { id: standing.driver.id, name: standing.driver.name, number: standing.driver.number, flag: standing.driver.flag, imageUrl: standing.driver.imageUrl },
      representedTeam: { id: team.id, name: team.name, shortName: team.shortName, color: team.color, logoUrl: team.logoUrl },
      expectedDriver: null, penaltyApplications: [],
    } as unknown as ResultRowView;
  });
  const view = {
    race: {
      id: 0, name: "Testergebnis", circuit: "Baku City Circuit", countryCode: "AZ", round: 0, leagueScheduleId: 0,
      scheduledAt: new Date().toISOString(), timezone: "Europe/Berlin", sprint: false, doublePoints: false, mystery: false,
      status: "COMPLETED", revealMystery: true,
      season: { id: season.id, name: season.name, archived: false, league: season.league },
    },
    sessions: [],
  } as unknown as RaceResultsView;
  const session = { id: 0, session: "RACE", publicationStatus: "PUBLISHED", results } as unknown as ResultSessionView;
  return drawRace(view, session, `${season.league.code} TESTERGEBNIS`);
}

/** A fixed shuffle so the test picture is the same every time. */
function demoOrder(count: number, start = 7) {
  const order = Array.from({ length: count }, (_, index) => index);
  let seed = start;
  for (let index = count - 1; index > 0; index--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const other = seed % (index + 1);
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}
