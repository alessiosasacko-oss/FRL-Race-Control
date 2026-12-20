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
import { leagueAccentColor } from "@/lib/championship/league-colors";
import {
  computeStandingStats, driverStatValues, emptyStats, positionChanges, standingStatColumns,
  teamStatColumns, teamStatValues, type StatResult, type StatSession,
} from "./standings-stats";

import { getPrismaClient } from "@/lib/db/prisma";
import {
  renderResultGraphicPng,
  resultGraphicDimensions,
  RESULT_GRAPHIC_RENDERING_VERSION,
  type ResultGraphicRenderData,
} from "./result-graphic-renderer";
import { hydrateGraphicAssets, uploadResultGraphic } from "./result-graphic-storage";
import { renderRltResultGraphic } from "@/lib/rlt/frl/result-media";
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

export async function frlLogoDataUrl() {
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
    // Teams without a configured seat assignment: the better-placed driver of a team
    // gets team picture 1, the other one picture 2, so the graphic still shows the
    // team's artwork (seat assignment in Admin → Teams makes this exact).
    const orderedRows = [...results].sort((left, right) => prepared.rows.findIndex((row) => row.driverId === left.driverId) - prepared.rows.findIndex((row) => row.driverId === right.driverId));
    const usedSlots = new Map<number, Set<number>>();
    for (const seat of seatByDriver.values()) if (seat) usedSlots.set(seat.organizationId, (usedSlots.get(seat.organizationId) ?? new Set()).add(seat.slot));
    for (const row of orderedRows) {
      const organizationId = row.representedTeam.organizationId;
      if (seatByDriver.get(row.driverId) || organizationId === null) continue;
      const used = usedSlots.get(organizationId) ?? new Set<number>();
      const slot = !used.has(1) ? 1 : !used.has(2) ? 2 : null;
      if (slot === null) continue;
      used.add(slot);
      usedSlots.set(organizationId, used);
      seatByDriver.set(row.driverId, { organizationId, slot });
    }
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

  const [championship, seasonSeats, statRows] = await Promise.all([
    getChampionshipPageData({ q: "", leagueId: input.leagueId, seasonId, table: "drivers" }),
    // Season-specific line-ups: the team a driver raced for in THIS season, not Driver.teamId.
    prisma.driverSeasonAssignment.findMany({
      where: { seasonId, leagueId: input.leagueId, active: true, lineupStatus: "PRIMARY" },
      orderBy: [{ graphicSlot: { sort: "asc", nulls: "last" } }, { driverId: "asc" }],
      select: {
        driverId: true, organizationId: true, graphicSlot: true,
        driver: { select: { name: true, imageUrl: true, resultGraphicImageUrl: true } },
        organization: { select: { id: true, name: true, color: true, logoUrl: true, driverOneGraphicImageUrl: true, driverTwoGraphicImageUrl: true } },
      },
    }),
    // Every published session of this league and season, for the statistic columns.
    prisma.raceResult.findMany({
      where: { resultSession: { leagueId: input.leagueId, publicationStatus: "PUBLISHED", race: { seasonId } } },
      select: {
        driverId: true, position: true, finalPosition: true, status: true, fastestLap: true, polePosition: true,
        racePoints: true, bonusPoints: true, licensePoints: true,
        representedTeam: { select: { name: true, organization: { select: { name: true } } } },
        resultSession: { select: { session: true, race: { select: { id: true, round: true } } } },
      },
    }),
  ]);
  const organizations = [...new Map(seasonSeats.flatMap((seat) => seat.organization ? [[seat.organization.id, seat.organization] as const] : [])).values()];
  const driverGraphic = input.type === ResultGraphicType.DriverChampionship;
  const statSource = (key: (row: (typeof statRows)[number]) => string): StatResult[] => statRows.map((row) => ({
    raceId: row.resultSession.race.id, round: row.resultSession.race.round,
    session: row.resultSession.session as StatSession, key: key(row),
    position: row.finalPosition ?? row.position, status: row.status,
    fastestLap: row.fastestLap, polePosition: row.polePosition,
    points: row.racePoints + row.bonusPoints, licensePoints: row.licensePoints,
  }));
  const formatPoints = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");
  type StandingRow = { position: number; name: string; teamName: string; teamColor: string; teamLogoUrl: string | null; primary: string; secondary: string; interval: string; gap: string; stats: string[]; change: number };
  type ArtworkSource = { number: number; badge?: string; imageUrl: string | null; renderImageUrl: string | null; teamRenderImageUrl: string | null; secondaryImageUrl: string | null };
  let leaderSource: (StandingRow & ArtworkSource) | null = null;
  let leaderDetail = "";
  let lineupNames: string[] | undefined;
  let rows: StandingRow[];
  const spacing = (points: number[], index: number) => ({
    interval: index === 0 ? "" : `+${formatPoints(points[index - 1] - points[index])}`,
    gap: index === 0 ? "" : `+${formatPoints(points[0] - points[index])}`,
  });
  if (driverGraphic) {
    const source = statSource((row) => String(row.driverId));
    const stats = computeStandingStats(source);
    const order = championship.drivers.map((standing) => String(standing.driver.id));
    const changes = positionChanges(source, order);
    const points = championship.drivers.map((standing) => standing.points);
    rows = championship.drivers.map((standing, index) => {
      const team = seasonSeats.find((seat) => seat.driverId === standing.driver.id)?.organization ?? standing.driver.team;
      const key = String(standing.driver.id);
      return { position: standing.position, name: standing.driver.name, teamName: team?.name ?? "Ohne Team", teamColor: team?.color ?? "#9AA0B4", teamLogoUrl: team?.logoUrl ?? null,
        primary: formatPoints(standing.points), secondary: `${standing.wins} S · ${standing.podiums} P`, ...spacing(points, index),
        stats: driverStatValues(stats.get(key) ?? emptyStats()), change: changes.get(key) ?? 0 };
    });
    const first = championship.drivers[0];
    if (first) {
      const seat = seasonSeats.find((candidate) => candidate.driverId === first.driver.id);
      const teamSeat = seasonDriverSeat(first.driver.id, seasonSeats)
        ?? (seat?.organizationId ? { organizationId: seat.organizationId, slot: 1 as const } : null);
      leaderSource = { ...rows[0], number: first.driver.number,
        imageUrl: first.driver.imageUrl, renderImageUrl: seat?.driver.resultGraphicImageUrl ?? null,
        teamRenderImageUrl: teamSeatImage(teamSeat, organizations), secondaryImageUrl: null };
      leaderDetail = `${formatPoints(first.points)} PUNKTE  ·  ${first.wins} ${first.wins === 1 ? "SIEG" : "SIEGE"}`;
    }
  } else {
    const teamKey = (row: (typeof statRows)[number]) => row.representedTeam.organization?.name ?? row.representedTeam.name;
    const source = statSource(teamKey);
    const stats = computeStandingStats(source);
    const order = championship.teams.map((standing) => standing.team.name);
    const changes = positionChanges(source, order);
    const points = championship.teams.map((standing) => standing.points);
    rows = championship.teams.map((standing, index) => ({ position: standing.position, name: standing.team.name, teamName: standing.team.shortName, teamColor: standing.team.color, teamLogoUrl: standing.team.logoUrl,
      primary: formatPoints(standing.points), secondary: `${standing.wins} S · ${standing.podiums} P`, ...spacing(points, index),
      stats: teamStatValues(stats.get(standing.team.name) ?? emptyStats()), change: changes.get(standing.team.name) ?? 0 }));
    const first = championship.teams[0];
    if (first) {
      // Standings expose the organization (or, for legacy teams without one, the season
      // team). Matching id AND name rules out an accidental id collision between the two.
      const organization = organizations.find((candidate) => candidate.id === first.team.id && candidate.name === first.team.name);
      const [seatOne, seatTwo] = teamSeatImages(organization?.id, organizations);
      // Fallback without team artwork: the team's own season drivers (render, then profile photo).
      const lineup = organization ? seasonSeats.filter((seat) => seat.organizationId === organization.id) : [];
      leaderSource = { ...rows[0], number: 0, badge: "",
        teamRenderImageUrl: seatOne ?? null, secondaryImageUrl: seatTwo ?? null,
        renderImageUrl: lineup.find((seat) => seat.driver.resultGraphicImageUrl)?.driver.resultGraphicImageUrl ?? null,
        imageUrl: lineup.find((seat) => seat.driver.imageUrl)?.driver.imageUrl ?? null };
      lineupNames = seatOne && seatTwo ? lineup.slice(0, 2).map((seat) => seat.driver.name) : undefined;
      leaderDetail = `${formatPoints(first.points)} PUNKTE  ·  ${first.wins} ${first.wins === 1 ? "SIEG" : "SIEGE"}`;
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
    accentColor: leagueAccentColor(raceResults.race.season.league),
    columnLabels: ["POINTS", "WINS / PODIUMS"],
    statColumns: driverGraphic ? standingStatColumns : teamStatColumns,
    title: driverGraphic ? "DRIVERS' CHAMPIONSHIP" : "CONSTRUCTORS' CHAMPIONSHIP",
    subtitle: "",
    leagueCode: raceResults.race.season.league.code,
    seasonName: raceResults.race.season.name,
    raceName: raceResults.race.name,
    round: raceResults.race.round,
    circuit: raceResults.race.circuit,
    draft: input.draft,
    frlLogoDataUrl: frlLogo,
    leaderLabel: driverGraphic ? "LEADER" : "LEADERS",
    leader: hydratedLeader ? { name: hydratedLeader.name, number: hydratedLeader.number, badge: hydratedLeader.badge, teamName: hydratedLeader.teamName, teamColor: hydratedLeader.teamColor, teamLogoDataUrl: hydratedLeader.teamLogoDataUrl, imageDataUrl: hydratedLeader.imageDataUrl, secondaryImageDataUrl: hydratedLeader.secondaryImageDataUrl, imageKind: hydratedLeader.imageKind, primary: hydratedLeader.primary, detail: leaderDetail, lineupNames } : null,
    rows: hydratedRows.map((row) => ({ position: row.position, name: row.name, teamName: row.teamName, teamColor: row.teamColor, teamLogoDataUrl: row.teamLogoDataUrl, primary: row.primary, secondary: row.secondary, interval: row.interval, gap: row.gap, stats: row.stats, change: row.change })),
  };
}

export async function processResultGraphic(graphicId: number) {
  const prisma = getPrismaClient();
  const graphic = await prisma.resultGraphic.update({ where: { id: graphicId }, data: { renderStatus: GraphicRenderStatus.RENDERING, renderingVersion: { increment: 1 }, errorMessage: null } });
  try {
    const type = graphic.type as ResultGraphicType;
    const data = await getResultGraphicRenderData({ raceId: graphic.raceId, leagueId: graphic.leagueId, type, resultSessionId: graphic.resultSessionId, expectedRevision: graphic.version });
    const themed = await renderRltResultGraphic({ raceId: graphic.raceId, leagueId: graphic.leagueId, type });
    const png = themed ? themed.png : await renderResultGraphicPng(data);
    const dimensions = themed ? { width: themed.width, height: themed.height } : resultGraphicDimensions(data);
    const slug = type === ResultGraphicType.QualifyingClassification ? "qualifying" : type === ResultGraphicType.RaceClassification ? "race" : type === ResultGraphicType.DriverChampionship ? "drivers" : "teams";
    const race = await prisma.race.findUniqueOrThrow({ where: { id: graphic.raceId }, select: { seasonId: true } });
    const storagePath = `season-${race.seasonId}/race-${graphic.raceId}/league-${graphic.leagueId}/${slug}-v${graphic.version}-r${graphic.renderingVersion}.png`;
    const publicUrl = await uploadResultGraphic(storagePath, png);
    const completed = await prisma.resultGraphic.update({ where: { id: graphic.id }, data: { renderStatus: GraphicRenderStatus.COMPLETED, storagePath, publicUrl, checksum: createHash("sha256").update(png).digest("hex"), width: dimensions.width, height: dimensions.height, generatedAt: new Date(), errorMessage: null } });
    await prisma.systemAuditLog.create({
      data: { action: "RESULT_GRAPHIC_RENDERED", entityType: "ResultGraphic", entityId: completed.id, metadata: { type: completed.type, leagueId: completed.leagueId, raceId: completed.raceId, version: completed.version, renderingVersion: completed.renderingVersion } },
    });
    // Discord posting is manual: Ergebnis → "Medien & Discord" sends a complete league package.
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
