import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { countryCodeFromLegacyFlag } from "@/lib/countries";
import { getRaceResults } from "@/lib/championship/queries";
import { leagueAccentColor } from "@/lib/championship/league-colors";
import { safeGraphicAssetDataUrl } from "@/lib/graphics/result-graphic-storage";
import { renderRltLayout } from "../render";
import { findLayout, loadRltTheme } from "../theme";
import { frlRaceSessionData } from "./race-session";

/** The RLT theme the league uses (Dark373 "F1 2024 Theme", GPL-3.0, see NOTICE.md in the folder). */
export const FRL_RLT_THEME_DIR = path.join(process.cwd(), "assets", "rlt-themes", "dark373-f1-2024");
const FALLBACK_FONT = path.join(process.cwd(), "assets", "graphics", "fonts", "NotoSans-Regular.ttf");

function dataUrlBuffer(value: string | null) {
  if (!value?.startsWith("data:")) return null;
  const comma = value.indexOf(",");
  return comma < 0 ? null : Buffer.from(value.slice(comma + 1), "base64");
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

/** Race (or sprint) classification of one league, drawn with the league's RLT theme. */
export async function renderFrlRaceClassification(input: { raceId: number; leagueId: number; sprint?: boolean }): Promise<RltRenderedGraphic> {
  const view = await getRaceResults(input.raceId, input.leagueId, false);
  if (!view) throw new Error("RLT_RACE_NOT_FOUND");
  const wanted = input.sprint ? "SPRINT" : "RACE";
  const session = view.sessions.find((value) => value.session === wanted && value.publicationStatus === "PUBLISHED");
  if (!session) throw new Error("RLT_SESSION_NOT_PUBLISHED");
  if (!session.results.length) throw new Error("RLT_NO_RESULTS");

  const assets = new Map<string, Buffer>();
  const teams = new Map(session.results.map((row) => [row.representedTeam.id, row.representedTeam.logoUrl]));
  await Promise.all([...teams].map(async ([teamId, url]) => {
    const buffer = dataUrlBuffer(await safeGraphicAssetDataUrl(url).catch(() => null));
    if (buffer) assets.set(`team:${teamId}`, buffer);
  }));
  const flags = new Set(session.results.map((row) => countryCodeFromLegacyFlag(row.driver.flag)).filter((code): code is string => Boolean(code)));
  await Promise.all([...flags].map(async (code) => {
    const png = await flagPng(code);
    if (png) assets.set(`flag:${code}`, png);
  }));
  const frlLogo = await readFile(path.join(process.cwd(), "public", "images", "frl-logo.png")).catch(() => null);
  if (frlLogo) assets.set("frl", frlLogo);

  const league = view.race.season.league;
  const data = frlRaceSessionData(view, session, {
    teamLogo: (teamId) => assets.has(`team:${teamId}`) ? `asset:team:${teamId}` : null,
    flag: (value) => {
      const code = countryCodeFromLegacyFlag(value);
      return code && assets.has(`flag:${code}`) ? `asset:flag:${code}` : null;
    },
    driverImage: () => null,
    frlLogo: frlLogo ? "asset:frl" : null,
  }, leagueAccentColor(league));

  const theme = loadRltTheme(FRL_RLT_THEME_DIR);
  const layout = findLayout(theme, "RaceResults", 1);
  if (!layout) throw new Error("RLT_LAYOUT_MISSING");
  const result = await renderRltLayout({ theme, layout, data, assets, localizationId: "de-DE", fallbackFontFile: FALLBACK_FONT });
  return { png: result.png, width: result.width, height: result.height };
}
