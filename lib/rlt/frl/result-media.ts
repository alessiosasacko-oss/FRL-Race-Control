import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { renderFrlQualifying, renderFrlRaceClassification, renderFrlStandings, type RltRenderedGraphic } from "./service";

/** App graphic types that the RLT theme draws; the others (winner, fastest lap, podium, grid) keep the app's own design. */
const RLT_TYPES = new Set([
  "QUALIFYING_CLASSIFICATION",
  "POLE",
  "FRONT_ROW",
  "RACE_CLASSIFICATION",
  "DRIVER_CHAMPIONSHIP",
  "CONSTRUCTOR_CHAMPIONSHIP",
]);

export function rltDrawsGraphic(type: string): boolean {
  return RLT_TYPES.has(type);
}

async function draw(input: { raceId: number; leagueId: number; type: string }): Promise<RltRenderedGraphic> {
  switch (input.type) {
    case "QUALIFYING_CLASSIFICATION": return renderFrlQualifying({ raceId: input.raceId, leagueId: input.leagueId, kind: "qualifying" });
    case "POLE": return renderFrlQualifying({ raceId: input.raceId, leagueId: input.leagueId, kind: "pole" });
    case "FRONT_ROW": return renderFrlQualifying({ raceId: input.raceId, leagueId: input.leagueId, kind: "frontrow" });
    case "RACE_CLASSIFICATION": return renderFrlRaceClassification({ raceId: input.raceId, leagueId: input.leagueId });
    default: {
      // Championship as it stands in this race's season.
      const race = await getPrismaClient().race.findUnique({ where: { id: input.raceId }, select: { seasonId: true } });
      return renderFrlStandings({ leagueId: input.leagueId, kind: input.type === "DRIVER_CHAMPIONSHIP" ? "drivers" : "teams", seasonId: race?.seasonId });
    }
  }
}

/**
 * The result graphic drawn with the league's RLT theme (Dark373). Null when the theme has no
 * layout for this type or drawing fails – the caller then uses the app's own design.
 */
export async function renderRltResultGraphic(input: { raceId: number; leagueId: number; type: string }): Promise<RltRenderedGraphic | null> {
  if (!rltDrawsGraphic(input.type)) return null;
  try {
    return await draw(input);
  } catch (error: unknown) {
    console.error("[rlt-graphics] Theme graphic failed, using the app design.", { ...input, code: error instanceof Error ? error.message : "UnknownError" });
    return null;
  }
}
