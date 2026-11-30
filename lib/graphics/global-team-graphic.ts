import "server-only";

import { ResultGraphicType, ResultSession } from "@/domain/enums";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { isGlobalWeekendComplete } from "@/lib/championship/team-principal-policy";
import { getPrismaClient } from "@/lib/db/prisma";
import { hydrateGraphicAssets } from "./result-graphic-storage";
import { frlLogoDataUrl } from "./result-graphic-service";
import { positionChanges, type StatResult } from "./standings-stats";
import type { ResultGraphicRenderData } from "./templates/types";

export type GlobalWeekendLeague = { id: number; code: string; done: boolean };
export type GlobalWeekendState = { complete: boolean; leagues: GlobalWeekendLeague[] };

const FRL_RED = "#E10600";
const formatPoints = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");

async function loadRace(raceId: number) {
  return getPrismaClient().race.findUnique({
    where: { id: raceId },
    select: {
      id: true, name: true, round: true, circuit: true, seasonId: true, sessions: true,
      season: { select: { name: true } },
      leagueSchedules: { where: { league: { active: true } }, select: { league: { select: { id: true, code: true, displayOrder: true } } } },
      resultSessions: { where: { publicationStatus: "PUBLISHED" }, select: { leagueId: true, session: true } },
    },
  });
}

function weekendState(race: NonNullable<Awaited<ReturnType<typeof loadRace>>>): GlobalWeekendState {
  const leagues = [...new Map(race.leagueSchedules.map(({ league }) => [league.id, league])).values()]
    .sort((left, right) => left.displayOrder - right.displayOrder || left.code.localeCompare(right.code, "de", { numeric: true }));
  // The team championship counts races (and sprints); qualifying is not required.
  const requiredSessions = [ResultSession.Race, ...(race.sessions.includes("SPRINT") ? [ResultSession.Sprint] : [])];
  const published = new Set(race.resultSessions.map(({ leagueId, session }) => `${leagueId}:${session}`));
  return {
    complete: isGlobalWeekendComplete({ activeLeagueIds: leagues.map((league) => league.id), requiredSessions, publishedSessionKeys: published }),
    leagues: leagues.map((league) => ({ id: league.id, code: leagueShortLabel(league.code), done: requiredSessions.every((session) => published.has(`${league.id}:${session}`)) })),
  };
}

/** Which leagues of this race weekend are done – the Gesamt-TCWM may only go out when all are. */
export async function getGlobalWeekendState(raceId: number): Promise<GlobalWeekendState | null> {
  const race = await loadRace(raceId);
  return race ? weekendState(race) : null;
}

/** Render data of the cross-league team championship (Gesamt-TCWM) after this race weekend. */
export async function getGlobalTeamGraphicData(raceId: number): Promise<{ data: ResultGraphicRenderData; state: GlobalWeekendState }> {
  const prisma = getPrismaClient();
  const race = await loadRace(raceId);
  if (!race) throw new Error("RESULT_GRAPHIC_RACE_NOT_FOUND");
  const state = weekendState(race);
  const [standings, contributions, frlLogo] = await Promise.all([
    prisma.globalTeamStanding.findMany({
      where: { seasonId: race.seasonId },
      orderBy: { position: "asc" },
      select: {
        position: true, points: true, leagueCount: true,
        organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true, driverOneGraphicImageUrl: true, driverTwoGraphicImageUrl: true } },
      },
    }),
    prisma.globalTeamContribution.findMany({
      where: { race: { seasonId: race.seasonId, round: { lte: race.round } } },
      select: { organizationId: true, leagueId: true, points: true, raceId: true, race: { select: { round: true } } },
    }),
    frlLogoDataUrl(),
  ]);
  if (!standings.length) throw new Error("RESULT_GRAPHIC_NO_RESULTS");
  const perLeague = new Map<string, number>();
  for (const contribution of contributions) {
    const key = `${contribution.organizationId}:${contribution.leagueId}`;
    perLeague.set(key, (perLeague.get(key) ?? 0) + contribution.points);
  }
  const order = standings.map((standing) => String(standing.organization.id));
  const changes = positionChanges(contributions.map((contribution): StatResult => ({
    raceId: contribution.raceId, round: contribution.race.round, session: "RACE", key: String(contribution.organizationId),
    position: null, status: "FINISHED", fastestLap: false, polePosition: false, points: contribution.points, licensePoints: 0,
  })), order);
  const points = standings.map((standing) => standing.points);
  const rows = standings.map((standing, index) => ({
    position: standing.position,
    name: standing.organization.name,
    teamName: standing.organization.shortName,
    teamColor: standing.organization.color,
    teamLogoUrl: standing.organization.logoUrl,
    imageUrl: null as string | null,
    primary: formatPoints(standing.points),
    secondary: "",
    interval: index === 0 ? "" : `+${formatPoints(points[index - 1] - points[index])}`,
    gap: index === 0 ? "" : `+${formatPoints(points[0] - points[index])}`,
    change: changes.get(String(standing.organization.id)) ?? 0,
    stats: [
      ...state.leagues.map((league) => {
        const value = perLeague.get(`${standing.organization.id}:${league.id}`) ?? 0;
        return value ? formatPoints(value) : "";
      }),
      String(standing.leagueCount),
    ],
  }));
  const top = standings[0].organization;
  const [leader, ...hydratedRows] = await hydrateGraphicAssets([
    { ...rows[0], teamRenderImageUrl: top.driverOneGraphicImageUrl, secondaryImageUrl: top.driverTwoGraphicImageUrl },
    ...rows,
  ]);
  return {
    state,
    data: {
      template: ResultGraphicType.ConstructorChampionship,
      title: "GESAMT-TCWM",
      subtitle: "",
      leagueCode: "GESAMT",
      seasonName: race.season.name,
      raceName: race.name,
      round: race.round,
      circuit: race.circuit ?? undefined,
      draft: !state.complete,
      frlLogoDataUrl: frlLogo,
      accentColor: FRL_RED,
      leaderLabel: "LEADERS",
      statColumns: [...state.leagues.map((league) => league.code), "LIGEN"],
      leader: {
        name: top.name, number: 0, badge: "", teamName: top.shortName, teamColor: top.color,
        teamLogoDataUrl: leader.teamLogoDataUrl, imageDataUrl: leader.imageDataUrl, secondaryImageDataUrl: leader.secondaryImageDataUrl,
        imageKind: leader.imageKind, primary: rows[0].primary,
        detail: `${rows[0].primary} PUNKTE  ·  ${standings[0].leagueCount} LIGEN`,
      },
      rows: hydratedRows.map((row) => ({
        position: row.position, name: row.name, teamName: row.teamName, teamColor: row.teamColor, teamLogoDataUrl: row.teamLogoDataUrl,
        primary: row.primary, secondary: row.secondary, interval: row.interval, gap: row.gap, change: row.change, stats: row.stats,
      })),
    },
  };
}
