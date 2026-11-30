import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  GraphicRenderStatus,
  Prisma,
  ResultGraphicType as PrismaResultGraphicType,
} from "@/generated/prisma/client";
import {
  ResultGraphicType,
  ResultSession,
} from "@/domain";
import { getChampionshipPageData, getRaceResults } from "@/lib/championship/queries";

import { getPrismaClient } from "@/lib/db/prisma";
import { enqueueResultGraphicDiscord } from "@/lib/discord/result-graphics";
import { logger } from "@/lib/observability/logger";
import {
  renderResultGraphicPng,
  resultGraphicDimensions,
  RESULT_GRAPHIC_RENDERING_VERSION,
  type ResultGraphicRenderData,
} from "./result-graphic-renderer";
import { hydrateGraphicAssets, uploadResultGraphic } from "./result-graphic-storage";
import { type GraphicTemplate } from "./templates/catalog";
import { composeSessionGraphic, prepareSessionGraphic, selectGraphicSession } from "./result-graphic-data";
import { resolveResultSeat, seasonDriverSeat, teamSeatImage, teamSeatImages, type SeasonSeatAssignment } from "./team-render-slots";

export function graphicTypesForSession(session: ResultSession): ResultGraphicType[] {
  if (session === ResultSession.Qualifying) return [ResultGraphicType.QualifyingClassification];
  if (session === ResultSession.Race) return [
    ResultGraphicType.RaceClassification,
    ResultGraphicType.DriverChampionship,
    ResultGraphicType.ConstructorChampionship,
  ];
  return [];
}

export async function enqueuePublishedResultGraphics(
  transaction: Prisma.TransactionClient,
  input: { raceId: number; leagueId: number; resultSessionId: number; session: ResultSession; version: number },
) {
  const ids: number[] = [];
  for (const type of graphicTypesForSession(input.session)) {
    const graphic = await transaction.resultGraphic.upsert({
      where: { type_leagueId_raceId_version: { type: type as PrismaResultGraphicType, leagueId: input.leagueId, raceId: input.raceId, version: input.version } },
      update: { resultSessionId: input.resultSessionId, renderStatus: GraphicRenderStatus.PENDING, errorMessage: null },
      create: { renderingVersion: RESULT_GRAPHIC_RENDERING_VERSION, type: type as PrismaResultGraphicType, leagueId: input.leagueId, raceId: input.raceId, resultSessionId: input.resultSessionId, version: input.version },
      select: { id: true },
    });
    ids.push(graphic.id);
  }
  return ids;
}

async function frlLogoDataUrl() {
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "images", "frl-logo.png"));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function getResultGraphicRenderData(input: {
  raceId: number;
  leagueId: number;
  type: GraphicTemplate;
  resultSessionId?: number | null;
  expectedRevision?: number;
  draft?: boolean;
}): Promise<ResultGraphicRenderData> {
  const raceResults = await getRaceResults(input.raceId, input.leagueId, false);
  if (!raceResults) throw new Error("RESULT_GRAPHIC_RACE_NOT_FOUND");
  const targetSession = selectGraphicSession(raceResults, input.type, input.resultSessionId);
  if (input.expectedRevision !== undefined && targetSession.revision !== input.expectedRevision) throw new Error("RESULT_GRAPHIC_STALE_REVISION");
  const prisma = getPrismaClient();
  const seasonId = raceResults.race.season.id;
  const frlLogo = await frlLogoDataUrl();
  if (input.type !== ResultGraphicType.DriverChampionship && input.type !== ResultGraphicType.ConstructorChampionship) {
    const prepared = prepareSessionGraphic(targetSession, input.type);
    const highlightedIds = new Set(prepared.highlights.map((row) => row.driverId));
    // Only drivers that actually get a picture are resolved (all for GRID, highlights otherwise).
    const driverIds = prepared.rows.filter((row) => input.type === "GRID" || highlightedIds.has(row.driverId)).map((row) => row.driverId);
    const seatDriverIds = [...new Set(targetSession.results
      .filter((row) => driverIds.includes(row.driverId))
      .flatMap((row) => row.substitute && row.expectedDriverId ? [row.expectedDriverId] : [row.driverId]))];
    // Two batched queries (no per-driver queries): the published rows with their seat
    // snapshot, and the seat assignments of exactly this season and league.
    const [results, seasonSeats] = await Promise.all([
      prisma.raceResult.findMany({
        where: { resultSessionId: targetSession.id, driverId: { in: driverIds } },
        select: {
          driverId: true, substitute: true, expectedDriverId: true, graphicSlot: true, graphicOrganizationId: true,
          representedTeam: { select: { organizationId: true } },
          driver: { select: { resultGraphicImageUrl: true } },
        },
      }),
      seatDriverIds.length ? prisma.driverSeasonAssignment.findMany({
        where: { seasonId, leagueId: input.leagueId, driverId: { in: seatDriverIds }, active: true, lineupStatus: "PRIMARY", graphicSlot: { not: null } },
        select: { driverId: true, organizationId: true, graphicSlot: true },
      }) : Promise.resolve([] as SeasonSeatAssignment[]),
    ]);
    const seatByDriver = new Map(results.map((row) => [row.driverId, resolveResultSeat({
      driverId: row.driverId, substitute: row.substitute, expectedDriverId: row.expectedDriverId,
      representedOrganizationId: row.representedTeam.organizationId,
      graphicSlot: row.graphicSlot, graphicOrganizationId: row.graphicOrganizationId,
    }, seasonSeats)]));
    const renderByDriver = new Map(results.map((row) => [row.driverId, row.driver.resultGraphicImageUrl]));
    const organizationIds = [...new Set([...seatByDriver.values()].flatMap((seat) => seat ? [seat.organizationId] : []))];
    const organizations = organizationIds.length ? await prisma.teamOrganization.findMany({
      where: { id: { in: organizationIds } },
      select: { id: true, driverOneGraphicImageUrl: true, driverTwoGraphicImageUrl: true },
    }) : [];
    const hydrated = await hydrateGraphicAssets(prepared.rows.map((row) => ({ ...row,
      imageUrl: driverIds.includes(row.driverId) ? row.imageUrl : null,
      teamRenderImageUrl: teamSeatImage(seatByDriver.get(row.driverId) ?? null, organizations),
      renderImageUrl: renderByDriver.get(row.driverId) ?? null,
    })));
    return composeSessionGraphic(raceResults, targetSession, input.type, prepared, hydrated, frlLogo);
  }

  const [championship, seasonSeats] = await Promise.all([
    getChampionshipPageData({ q: "", leagueId: input.leagueId, seasonId, table: "drivers" }),
    // Season-specific line-ups: the team a driver raced for in THIS season, not Driver.teamId.
    prisma.driverSeasonAssignment.findMany({
      where: { seasonId, leagueId: input.leagueId, active: true, lineupStatus: "PRIMARY" },
      orderBy: [{ graphicSlot: { sort: "asc", nulls: "last" } }, { driverId: "asc" }],
      select: {
        driverId: true, organizationId: true, graphicSlot: true,
        driver: { select: { imageUrl: true, resultGraphicImageUrl: true } },
        organization: { select: { id: true, name: true, color: true, logoUrl: true, driverOneGraphicImageUrl: true, driverTwoGraphicImageUrl: true } },
      },
    }),
  ]);
  const organizations = [...new Map(seasonSeats.flatMap((seat) => seat.organization ? [[seat.organization.id, seat.organization] as const] : [])).values()];
  const driverGraphic = input.type === ResultGraphicType.DriverChampionship;
  const secondary = (standing: { wins: number; podiums: number }) => `${standing.wins} S · ${standing.podiums} P`;
  type StandingRow = { position: number; name: string; teamName: string; teamColor: string; teamLogoUrl: string | null; primary: string; secondary: string };
  type ArtworkSource = { number: number; badge?: string; imageUrl: string | null; renderImageUrl: string | null; teamRenderImageUrl: string | null; secondaryImageUrl: string | null };
  let leaderSource: (StandingRow & ArtworkSource) | null = null;
  let rows: StandingRow[];
  if (driverGraphic) {
    rows = championship.drivers.map((standing) => {
      const team = seasonSeats.find((seat) => seat.driverId === standing.driver.id)?.organization ?? standing.driver.team;
      return { position: standing.position, name: standing.driver.name, teamName: team?.name ?? "Ohne Team", teamColor: team?.color ?? "#168BFF", teamLogoUrl: team?.logoUrl ?? null, primary: `${standing.points} PTS`, secondary: secondary(standing) };
    });
    const first = championship.drivers[0];
    if (first) {
      const seat = seasonSeats.find((candidate) => candidate.driverId === first.driver.id);
      leaderSource = { ...rows[0], number: first.driver.number,
        imageUrl: first.driver.imageUrl, renderImageUrl: seat?.driver.resultGraphicImageUrl ?? null,
        teamRenderImageUrl: teamSeatImage(seasonDriverSeat(first.driver.id, seasonSeats), organizations), secondaryImageUrl: null };
    }
  } else {
    rows = championship.teams.map((standing) => ({ position: standing.position, name: standing.team.name, teamName: standing.team.shortName, teamColor: standing.team.color, teamLogoUrl: standing.team.logoUrl, primary: `${standing.points} PTS`, secondary: secondary(standing) }));
    const first = championship.teams[0];
    if (first) {
      // Standings expose the organization (or, for legacy teams without one, the season
      // team). Matching id AND name rules out an accidental id collision between the two.
      const organization = organizations.find((candidate) => candidate.id === first.team.id && candidate.name === first.team.name);
      const [seatOne, seatTwo] = teamSeatImages(organization?.id, organizations);
      // Fallback without team artwork: the team's own season drivers (render, then profile photo).
      const lineup = organization ? seasonSeats.filter((seat) => seat.organizationId === organization.id) : [];
      leaderSource = { ...rows[0], number: 0, badge: first.team.shortName,
        teamRenderImageUrl: seatOne ?? null, secondaryImageUrl: seatTwo ?? null,
        renderImageUrl: lineup.find((seat) => seat.driver.resultGraphicImageUrl)?.driver.resultGraphicImageUrl ?? null,
        imageUrl: lineup.find((seat) => seat.driver.imageUrl)?.driver.imageUrl ?? null };
    }
  }
  // Only the leader portrait shows artwork; the table rows only need their team logos.
  // One hydration pass so every logo/image is downloaded at most once.
  const hydratedAll = await hydrateGraphicAssets([
    ...rows.map((row): StandingRow & ArtworkSource => ({ ...row, number: 0, imageUrl: null, renderImageUrl: null, teamRenderImageUrl: null, secondaryImageUrl: null })),
    ...(leaderSource ? [leaderSource] : []),
  ]);
  const hydratedRows = hydratedAll.slice(0, rows.length);
  const hydratedLeader = leaderSource ? hydratedAll[rows.length] : null;
  return {
    template: input.type,
    columnLabels: ["POINTS", "WINS / PODIUMS"],
    title: driverGraphic ? "DRIVERS’ CHAMPIONSHIP" : "TCWM / TEAM-WM",
    subtitle: "",
    leagueCode: raceResults.race.season.league.code,
    seasonName: raceResults.race.season.name,
    raceName: "AKTUELLER SAISONSTAND",
    draft: input.draft,
    frlLogoDataUrl: frlLogo,
    leaderLabel: driverGraphic ? "LEADER" : "LEADERS",
    leader: hydratedLeader ? { name: hydratedLeader.name, number: hydratedLeader.number, badge: hydratedLeader.badge, teamName: hydratedLeader.teamName, teamColor: hydratedLeader.teamColor, teamLogoDataUrl: hydratedLeader.teamLogoDataUrl, imageDataUrl: hydratedLeader.imageDataUrl, secondaryImageDataUrl: hydratedLeader.secondaryImageDataUrl, imageKind: hydratedLeader.imageKind, primary: hydratedLeader.primary } : null,
    rows: hydratedRows.map((row) => ({ position: row.position, name: row.name, teamName: row.teamName, teamColor: row.teamColor, teamLogoDataUrl: row.teamLogoDataUrl, primary: row.primary, secondary: row.secondary })),
  };
}

export async function processResultGraphic(graphicId: number) {
  const prisma = getPrismaClient();
  const graphic = await prisma.resultGraphic.update({ where: { id: graphicId }, data: { renderStatus: GraphicRenderStatus.RENDERING, renderingVersion: { increment: 1 }, errorMessage: null } });
  try {
    const type = graphic.type as ResultGraphicType;
    const data = await getResultGraphicRenderData({ raceId: graphic.raceId, leagueId: graphic.leagueId, type, resultSessionId: graphic.resultSessionId, expectedRevision: graphic.version });
    const png = await renderResultGraphicPng(data);
    const dimensions = resultGraphicDimensions(data);
    const slug = type === ResultGraphicType.QualifyingClassification ? "qualifying" : type === ResultGraphicType.RaceClassification ? "race" : type === ResultGraphicType.DriverChampionship ? "drivers" : "teams";
    const race = await prisma.race.findUniqueOrThrow({ where: { id: graphic.raceId }, select: { seasonId: true } });
    const storagePath = `season-${race.seasonId}/race-${graphic.raceId}/league-${graphic.leagueId}/${slug}-v${graphic.version}-r${graphic.renderingVersion}.png`;
    const publicUrl = await uploadResultGraphic(storagePath, png);
    const completed = await prisma.resultGraphic.update({ where: { id: graphic.id }, data: { renderStatus: GraphicRenderStatus.COMPLETED, storagePath, publicUrl, checksum: createHash("sha256").update(png).digest("hex"), width: dimensions.width, height: dimensions.height, generatedAt: new Date(), errorMessage: null } });
    await prisma.systemAuditLog.create({
      data: { action: "RESULT_GRAPHIC_RENDERED", entityType: "ResultGraphic", entityId: completed.id, metadata: { type: completed.type, leagueId: completed.leagueId, raceId: completed.raceId, version: completed.version, renderingVersion: completed.renderingVersion } },
    });
    await enqueueResultGraphicDiscord(prisma, completed).catch((error: unknown) => {
      logger.error("Result graphic Discord delivery could not be queued", error, { graphicId: completed.id });
    });
    return completed;
  } catch (error: unknown) {
    await prisma.resultGraphic.update({ where: { id: graphic.id }, data: { renderStatus: GraphicRenderStatus.FAILED, errorMessage: error instanceof Error ? error.name.slice(0, 1000) : "UnknownError" } });
    await prisma.systemAuditLog.create({
      data: { action: "RESULT_GRAPHIC_RENDER_FAILED", entityType: "ResultGraphic", entityId: graphic.id, metadata: { type: graphic.type, leagueId: graphic.leagueId, raceId: graphic.raceId, version: graphic.version } },
    }).catch(() => undefined);
    throw error;
  }
}

export async function processResultGraphics(graphicIds: readonly number[]) {
  const outcomes: PromiseSettledResult<Awaited<ReturnType<typeof processResultGraphic>>>[] = [];
  for (const id of graphicIds) {
    try {
      outcomes.push({ status: "fulfilled", value: await processResultGraphic(id) });
    } catch (reason: unknown) {
      outcomes.push({ status: "rejected", reason });
    }
  }
  return outcomes;
}

export async function processPendingResultGraphics(limit = 4) {
  const graphics = await getPrismaClient().resultGraphic.findMany({
    where: { renderStatus: GraphicRenderStatus.PENDING },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: Math.min(Math.max(limit, 1), 10),
    select: { id: true },
  });
  const outcomes = await processResultGraphics(graphics.map(({ id }) => id));
  return {
    rendered: outcomes.filter(({ status }) => status === "fulfilled").length,
    failed: outcomes.filter(({ status }) => status === "rejected").length,
  };
}
