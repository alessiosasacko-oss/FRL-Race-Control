import "server-only";

import { existsSync } from "node:fs";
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
import { frlRaceSessionData, frlSeasonObject, rltTeamUniqueId } from "./race-session";
import { frlQualifyingSessionData, frlStandingsData, type SeasonEvent, type SeasonRow } from "./season-data";
import { getPrismaClient } from "@/lib/db/prisma";
import { activeUploadedThemeDir, type ActiveRltTheme } from "./theme-store";

/** The RLT theme the league uses (Dark373 "F1 2024 Theme", GPL-3.0, see NOTICE.md in the folder). */
export const FRL_RLT_THEME_DIR = path.join(process.cwd(), "assets", "rlt-themes", "dark373-f1-2024");
const FALLBACK_FONT = path.join(process.cwd(), "assets", "graphics", "fonts", "NotoSans-Regular.ttf");
const FONT_MAPS = path.join(process.cwd(), "assets", "rlt-fonts");

/** Per theme: which layout draws the race classification, the language and the options FRL uses. */
export type FrlGraphicKind = "race" | "qualifying" | "pole" | "frontrow" | "top3" | "drivers" | "teams";
type QualifyingKind = "qualifying" | "pole" | "frontrow" | "top3";
const LAYOUTS: Record<FrlGraphicKind, { renderType: string; versions: number[]; properties?: Record<string, unknown> }> = {
  race: { renderType: "RaceResults", versions: [1] },
  qualifying: { renderType: "QualResults", versions: [1] },
  // Pole in the pole-sitter's team colour, as FRL sets it in RLT.
  pole: { renderType: "QualResults", versions: [3, 2], properties: { BackgroundColour: "Custom Colour" } },
  frontrow: { renderType: "QualResults", versions: [4] },
  top3: { renderType: "QualResults", versions: [5] },
  drivers: { renderType: "DriverStandings", versions: [1, 2] },
  teams: { renderType: "TeamStandings", versions: [1, 2] },
};

/** Per theme: language and the options FRL uses (same columns as in RLT). */
const THEME_PRESETS: Record<string, { localizationId: string; properties: Record<string, unknown> }> = {
  "dark373.f1_2026_theme": {
    localizationId: "en-GB",
    properties: {
      // Columns as in FRL's own RLT exports (Season 7): only what the app records.
      RaceStops: false, RaceKPH: false, RaceOvertakes: false, RacePosLoss: false, RaceLeadLaps: false,
      RaceLeadDistance: false, RaceDistancePct: false, RaceStints: false, RaceDOTD: false, RaceMostLapsLed: false, RaceBestMoment: false,
      TeamNameColour: true,
      // FRL and F-logos keep their own colours.
      LeagueLogoColorised: false,
      QualSector: false, QualKPH: false, QualPoints: false,
      StandingsGain: false, StandingsWorstR: false, StandingsWorstQ: false, StandingsAvgQ: false, StandingsAvgGain: false,
      StandingsDOTD: false, StandingsTopSpeed: false, StandingsOvertakes: false, StandingsAvgOvt: false, StandingsPosLost: false,
      StandingsAvgLost: false, StandingsFinPct: false, StandingsLeadLaps: false, StandingsLeadDist: false, StandingsRdsLed: false,
      StandingsPen: false, StandingsPP: false, StandingsAvgPts: false,
    },
  },
};
const DEFAULT_PRESET = { localizationId: "de-DE", properties: {} as Record<string, unknown> };

/** The uploaded licensed theme when one is active, otherwise the bundled F1 2024 theme. */
export async function activeRltTheme(): Promise<{ theme: ReturnType<typeof loadRltTheme>; uploaded: ActiveRltTheme | null }> {
  const uploaded = await activeUploadedThemeDir().catch((error: unknown) => {
    console.error("[rlt-graphics] Uploaded theme unavailable, using the bundled theme.", { code: error instanceof Error ? error.message : "UnknownError" });
    return null;
  });
  if (uploaded) return { theme: loadRltTheme(uploaded.dir, { fontMapsDir: FONT_MAPS, useOriginalFonts: true }), uploaded: uploaded.meta };
  return { theme: loadRltTheme(FRL_RLT_THEME_DIR, { fontMapsDir: FONT_MAPS }), uploaded: null };
}

function dataUrlBuffer(value: string | null) {
  if (!value?.startsWith("data:")) return null;
  const comma = value.indexOf(",");
  return comma < 0 ? null : Buffer.from(value.slice(comma + 1), "base64");
}

/** Average colour of a logo's visible pixels, and whether it has a transparent background at all. */
async function logoColour(buffer: Buffer) {
  const { data } = await sharp(buffer).ensureAlpha().resize(64, 64, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  let transparent = 0, visible = 0, r = 0, g = 0, b = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 16) { transparent++; continue; }
    if (alpha < 128) continue;
    visible++; r += data[index]; g += data[index + 1]; b += data[index + 2];
  }
  if (!visible) return null;
  return { transparent: transparent / (data.length / 4), r: r / visible, g: g / visible, b: b / visible };
}

async function silhouette(buffer: Buffer) {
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

const LEAGUE_LOGOS = path.join(process.cwd(), "assets", "rlt-league-logos");

async function loadAssets(rows: AssetRow[], leagueCode?: string) {
  const assets = new Map<string, Buffer>();
  const teams = new Map(rows.map((row) => [row.teamId, row.logoUrl]));
  await Promise.all([...teams].map(async ([teamId, url]) => {
    const buffer = dataUrlBuffer(await safeGraphicAssetDataUrl(url).catch(() => null));
    if (!buffer) return;
    assets.set(`team:${teamId}`, buffer);
  }));
  const flags = new Set(rows.map((row) => countryCodeFromLegacyFlag(row.flag)).filter((code): code is string => Boolean(code)));
  await Promise.all([...flags].map(async (code) => {
    const png = await flagPng(code);
    if (png) assets.set(`flag:${code}`, png);
  }));
  const frlLogo = await readFile(path.join(LEAGUE_LOGOS, "frl.png")).catch(() => null);
  if (frlLogo) assets.set("frl", frlLogo);
  if (leagueCode && /^[a-z0-9]+$/i.test(leagueCode)) {
    const leagueLogo = await readFile(path.join(LEAGUE_LOGOS, `${leagueCode.toLowerCase()}.png`)).catch(() => null);
    if (leagueLogo) assets.set("league", leagueLogo);
  }
  return assets;
}

type ActiveTheme = Awaited<ReturnType<typeof activeRltTheme>>["theme"];

/**
 * Team logo files shipped with the theme ("logotypes/teams/mclaren.2026__light.png"): the plain file is
 * the coloured logo, `__light` the white one for dark backgrounds, `__dark` the black one for P1–P3 rows.
 */
function themeTeamLogo(theme: ActiveTheme, teamName: string | undefined, year: number, variant: "plain" | "light" | "dark") {
  if (!teamName) return null;
  const relative = `logotypes/teams/${rltTeamUniqueId(teamName)}${variant === "plain" ? "" : `__${variant}`}.png`;
  return existsSync(path.join(theme.dir, "images", relative)) ? relative : null;
}

/**
 * Dark logo for the highlighted P1–P3 rows. RLT uses the theme's `__dark` file and otherwise the
 * normal logo – which disappears when it has the row's colour (McLaren orange on F2 orange) or is
 * white. Only then a black silhouette is drawn instead.
 */
async function addDarkLogos(assets: Map<string, Buffer>, theme: ActiveTheme, teamNames: Map<number, string>, year: number, accent: string) {
  const row = parseHex(accent);
  await Promise.all([...teamNames].map(async ([teamId, name]) => {
    if (themeTeamLogo(theme, name, year, "dark")) return;
    const plain = themeTeamLogo(theme, name, year, "plain");
    const buffer = plain ? await readFile(path.join(theme.dir, "images", plain)).catch(() => null) : assets.get(`team:${teamId}`) ?? null;
    if (!buffer) return;
    const colour = await logoColour(buffer).catch(() => null);
    if (!colour || colour.transparent < 0.05) return;
    const white = Math.min(colour.r, colour.g, colour.b) > 200;
    const likeRow = row ? Math.hypot(colour.r - row.r, colour.g - row.g, colour.b - row.b) < 90 : false;
    if (!white && !likeRow) return;
    const dark = await silhouette(buffer);
    if (dark) assets.set(`team-dark:${teamId}`, dark);
  }));
}

function parseHex(value: string) {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const number = parseInt(match[1], 16);
  return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 };
}

/**
 * Image references for the data adapters: the theme's own team logos where it has them,
 * otherwise the app's logos; FRL and league logos from assets/rlt-league-logos.
 */
function assetRefs(assets: Map<string, Buffer>, theme: ActiveTheme, teamNames: Map<number, string>, year: number) {
  const appLogo = (teamId: number) => assets.has(`team:${teamId}`) ? `asset:team:${teamId}` : null;
  return {
    teamLogo: (teamId: number) => themeTeamLogo(theme, teamNames.get(teamId), year, "plain") ?? appLogo(teamId),
    teamLightLogo: (teamId: number) => themeTeamLogo(theme, teamNames.get(teamId), year, "light") ?? themeTeamLogo(theme, teamNames.get(teamId), year, "plain") ?? appLogo(teamId),
    teamDarkLogo: (teamId: number) => themeTeamLogo(theme, teamNames.get(teamId), year, "dark")
      ?? (assets.has(`team-dark:${teamId}`) ? `asset:team-dark:${teamId}` : null)
      ?? themeTeamLogo(theme, teamNames.get(teamId), year, "plain") ?? (assets.has(`team:${teamId}`) ? `asset:team:${teamId}` : null),
    flag: (value: string) => {
      const code = countryCodeFromLegacyFlag(value) ?? (/^[a-z]{2}$/i.test(value) ? value.toLowerCase() : null);
      return code && assets.has(`flag:${code}`) ? `asset:flag:${code}` : null;
    },
    driverImage: () => null,
    frlLogo: assets.has("frl") ? "asset:frl" : null,
    leagueLogo: assets.has("league") ? "asset:league" : null,
  };
}

async function drawWithTheme(theme: ActiveTheme, kind: FrlGraphicKind, data: Record<string, unknown>, assets: Map<string, Buffer>): Promise<RltRenderedGraphic> {
  const preset = THEME_PRESETS[theme.id] ?? DEFAULT_PRESET;
  const spec = LAYOUTS[kind];
  const layout = spec.versions.map((version) => findLayout(theme, spec.renderType, version)).find(Boolean) ?? null;
  if (!layout) throw new Error("RLT_LAYOUT_MISSING");
  const result = await renderRltLayout({ theme, layout, data, assets, localizationId: preset.localizationId, properties: { ...preset.properties, ...spec.properties }, fallbackFontFile: FALLBACK_FONT });
  return { png: result.png, width: result.width, height: result.height };
}

async function drawRace(view: RaceResultsView, session: ResultSessionView, seasonLabel?: string): Promise<RltRenderedGraphic> {
  const { theme } = await activeRltTheme();
  const assets = await loadAssets(session.results.map((row) => ({ teamId: row.representedTeam.id, logoUrl: row.representedTeam.logoUrl, flag: row.driver.flag })), view.race.season.league.code);
  const teamNames = new Map(session.results.map((row) => [row.representedTeam.id, row.representedTeam.name]));
  await addDarkLogos(assets, theme, teamNames, new Date(view.race.scheduledAt).getUTCFullYear(), leagueAccentColor(view.race.season.league));
  const refs = assetRefs(assets, theme, teamNames, new Date(view.race.scheduledAt).getUTCFullYear());
  const data = frlRaceSessionData(view, session, refs, leagueAccentColor(view.race.season.league));
  if (seasonLabel) data.Season.Name = seasonLabel;
  return drawWithTheme(theme, "race", data, assets);
}

/** Qualifying classification, pole card or fastest three of one league. */
export async function renderFrlQualifying(input: { raceId: number; leagueId: number; kind: QualifyingKind }): Promise<RltRenderedGraphic> {
  const view = await getRaceResults(input.raceId, input.leagueId, false);
  if (!view) throw new Error("RLT_RACE_NOT_FOUND");
  const session = view.sessions.find((value) => value.session === "QUALIFYING" && value.publicationStatus === "PUBLISHED");
  if (!session) throw new Error("RLT_SESSION_NOT_PUBLISHED");
  if (!session.results.length) throw new Error("RLT_NO_RESULTS");
  return drawQualifying(view, session, input.kind);
}

async function drawQualifying(view: RaceResultsView, session: ResultSessionView, kind: QualifyingKind, seasonLabel?: string) {
  const { theme } = await activeRltTheme();
  const assets = await loadAssets(session.results.map((row) => ({ teamId: row.representedTeam.id, logoUrl: row.representedTeam.logoUrl, flag: row.driver.flag })), view.race.season.league.code);
  const teamNames = new Map(session.results.map((row) => [row.representedTeam.id, row.representedTeam.name]));
  await addDarkLogos(assets, theme, teamNames, new Date(view.race.scheduledAt).getUTCFullYear(), leagueAccentColor(view.race.season.league));
  const refs = assetRefs(assets, theme, teamNames, new Date(view.race.scheduledAt).getUTCFullYear());
  const race = frlRaceSessionData(view, { ...session, results: [] }, refs, leagueAccentColor(view.race.season.league));
  if (seasonLabel) race.Season.Name = seasonLabel;
  const Session = frlQualifyingSessionData(view, session, refs, false);
  const Event = { ...race.Event, Position: view.race.round, IsChampionshipStatus: true };
  return drawWithTheme(theme, kind, { Session, Season: race.Season, Event }, assets);
}

/** Drivers' or constructors' championship of a league's current season (or the given one). */
/** Latest season of the league with a published race result (for test graphics before the first race). */
export async function latestSeasonWithResults(leagueId: number) {
  const session = await getPrismaClient().raceResultSession.findFirst({
    where: { leagueId, session: "RACE", publicationStatus: "PUBLISHED" },
    orderBy: { race: { scheduledAt: "desc" } },
    select: { race: { select: { seasonId: true } } },
  });
  return session?.race.seasonId ?? undefined;
}

export async function renderFrlStandings(input: { leagueId: number; kind: "drivers" | "teams"; seasonId?: number }): Promise<RltRenderedGraphic> {
  const page = await getChampionshipPageData({ q: "", leagueId: input.leagueId, seasonId: input.seasonId, table: input.kind });
  const season = page.selectedSeason;
  if (!season) throw new Error("RLT_NO_SEASON");
  if (!page.drivers.length && !page.teams.length) throw new Error("RLT_NO_STANDINGS");
  const events = await loadSeasonEvents(season.id, input.leagueId);
  const { theme } = await activeRltTheme();
  const assets = await loadAssets([
    ...page.drivers.map((standing) => ({ teamId: standing.driver.team?.id ?? 0, logoUrl: standing.driver.team?.logoUrl ?? null, flag: standing.driver.flag })),
    ...page.teams.map((standing) => ({ teamId: standing.team.id, logoUrl: standing.team.logoUrl, flag: "" })),
    ...events.map((event) => ({ teamId: 0, logoUrl: null, flag: (event.countryCode ?? "").toLowerCase() })),
  ].filter((row) => row.teamId || row.flag), season.league.code);
  const last = [...events].reverse().find((event) => event.race?.length) ?? events[0];
  const year = new Date(last?.scheduledAt ?? Date.now()).getUTCFullYear();
  const teamNames = new Map<number, string>([
    ...page.drivers.flatMap((standing) => standing.driver.team ? [[standing.driver.team.id, standing.driver.team.name] as [number, string]] : []),
    ...page.teams.map((standing) => [standing.team.id, standing.team.name] as [number, string]),
  ]);
  await addDarkLogos(assets, theme, teamNames, year, leagueAccentColor(season.league));
  const refs = assetRefs(assets, theme, teamNames, year);
  const Standings = frlStandingsData({ drivers: page.drivers, teams: page.teams, events, year, assets: refs });
  const Season = frlSeasonObject({ leagueCode: season.league.code, seasonName: season.name, year, round: last?.round ?? 0 }, leagueAccentColor(season.league), refs.frlLogo, refs.leagueLogo);
  return drawWithTheme(theme, input.kind, { Standings, Season }, assets);
}

/** Every race of the season scheduled for the league, with its published sessions. */
async function loadSeasonEvents(seasonId: number, leagueId: number): Promise<SeasonEvent[]> {
  const prisma = getPrismaClient();
  const races = await prisma.race.findMany({
    where: { seasonId, OR: [{ leagueSchedules: { some: { leagueId } } }, { resultSessions: { some: { leagueId } } }] },
    orderBy: { round: "asc" },
    select: {
      id: true, round: true, name: true, circuit: true, countryCode: true, scheduledAt: true,
      resultSessions: {
        where: { leagueId, publicationStatus: "PUBLISHED" },
        select: {
          session: true,
          results: { select: {
            driverId: true, representedTeamId: true, position: true, finalPosition: true, status: true, startingPosition: true,
            fastestLap: true, polePosition: true, racePoints: true, bonusPoints: true, lapsCompleted: true, effectivePenaltyMs: true, licensePoints: true,
          } },
        },
      },
    },
  });
  const rows = (session: (typeof races)[number]["resultSessions"][number] | undefined): SeasonRow[] | null => session ? session.results.map((row) => ({
    driverId: row.driverId, teamId: row.representedTeamId, position: row.finalPosition ?? row.position, status: row.status,
    startingPosition: row.startingPosition, fastestLap: row.fastestLap, polePosition: row.polePosition,
    points: row.racePoints + row.bonusPoints, lapsCompleted: row.lapsCompleted, penaltyMs: row.effectivePenaltyMs, licensePoints: row.licensePoints,
  })) : null;
  return races.map((race) => ({
    raceId: race.id, round: race.round, name: race.name, circuit: race.circuit, countryCode: race.countryCode, scheduledAt: race.scheduledAt.toISOString(),
    race: rows(race.resultSessions.find((session) => session.session === "RACE")),
    sprint: rows(race.resultSessions.find((session) => session.session === "SPRINT")),
    qualifying: rows(race.resultSessions.find((session) => session.session === "QUALIFYING")),
  }));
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
export type FrlDemoKind = "race" | QualifyingKind;

/**
 * Test graphic with the league's current drivers and an invented result, so every layout can be
 * checked before a real session exists. Nothing is stored.
 */
export async function renderFrlDemoClassification(input: { leagueId: number; kind?: FrlDemoKind }): Promise<RltRenderedGraphic> {
  const kind = input.kind ?? "race";
  const page = await getChampionshipPageData({ q: "", leagueId: input.leagueId, table: "drivers" });
  const season = page.selectedSeason;
  if (!season) throw new Error("RLT_NO_SEASON");
  const drivers = page.drivers.filter((standing) => standing.driver.team).slice(0, 20);
  if (!drivers.length) throw new Error("RLT_NO_DRIVERS");
  const qualifying = kind !== "race";
  const order = demoOrder(drivers.length, qualifying ? 11 : 7);
  const grid = demoOrder(drivers.length, 11).map((value) => value + 1);
  const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const fastestIndex = Math.min(3, drivers.length - 1);
  const results = order.map((driverIndex, index) => {
    const standing = drivers[driverIndex];
    const team = standing.driver.team!;
    const position = index + 1;
    const dnf = !qualifying && drivers.length > 12 && position === drivers.length - 1;
    const qualifyingTimeMs = 101_874 + index * 163 + (index % 4) * 37;
    return {
      id: -position, driverId: standing.driver.id, representedTeamId: team.id, expectedDriverId: null,
      position, finalPosition: position, startingPosition: qualifying ? position : grid[index],
      baseStatus: "FINISHED", status: dnf ? "DNF" : "FINISHED",
      gapToWinnerMs: !qualifying && index ? index * 2_843 + (index % 3) * 417 : null, gapToPreviousMs: null,
      lapsBehind: !qualifying && drivers.length > 12 && position === drivers.length - 2 ? 1 : 0,
      totalTimeMs: qualifying || index ? null : 3_412_587, adjustedTimeMs: qualifying || index ? null : 3_412_587,
      // The fastest-lap holder really has the quickest lap, so the purple time and the FASTEST line agree.
      fastestLapMs: qualifying ? qualifyingTimeMs : index === fastestIndex ? 103_187 : 103_412 + ((index * 389) % 2_100), fastestLap: !qualifying && index === fastestIndex,
      qualifyingTimeMs: qualifying ? qualifyingTimeMs : null, qualifyingLaps: qualifying ? 8 + (index % 5) : null,
      q1TimeMs: null, q1Laps: null, q2TimeMs: null, q2Laps: null, q3TimeMs: null, q3Laps: null,
      tireCompound: qualifying ? "SOFT" : null, polePosition: qualifying && index === 0, lapsCompleted: qualifying ? 8 + (index % 5) : dnf ? 18 : 33, classifiedPercentage: null,
      penaltySeconds: 0, licensePoints: 0, gridPenalty: 0, effectivePenaltyMs: 0, notes: null, substitute: false,
      racePoints: qualifying ? 0 : points[index] ?? 0, bonusPoints: !qualifying && index === fastestIndex && index < 10 ? 1 : 0, teamPoints: 0,
      driver: { id: standing.driver.id, name: standing.driver.name, number: standing.driver.number, flag: standing.driver.flag, imageUrl: standing.driver.imageUrl },
      representedTeam: { id: team.id, name: team.name, shortName: team.shortName, color: team.color, logoUrl: team.logoUrl },
      expectedDriver: null, penaltyApplications: [],
    } as unknown as ResultRowView;
  });
  const view = {
    race: {
      id: 0, name: "Testergebnis", circuit: "Baku City Circuit", countryCode: "AZ", round: 1, leagueScheduleId: 0,
      scheduledAt: new Date().toISOString(), timezone: "Europe/Berlin", sprint: false, doublePoints: false, mystery: false,
      status: "COMPLETED", revealMystery: true,
      season: { id: season.id, name: season.name, archived: false, league: season.league },
    },
    sessions: [],
  } as unknown as RaceResultsView;
  const label = "TESTERGEBNIS";
  if (kind === "race") {
    const session = { id: 0, session: "RACE", publicationStatus: "PUBLISHED", results } as unknown as ResultSessionView;
    return drawRace(view, session, label);
  }
  const session = { id: 0, session: "QUALIFYING", publicationStatus: "PUBLISHED", results } as unknown as ResultSessionView;
  return drawQualifying(view, session, kind, label);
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
