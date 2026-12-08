import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { getRemakeLeagues, getRemakeRaces, nextRemakeRace, type RemakeLeague, type RemakeRace } from "./races";

/** League (from ?leagueId, else the user's own, else the first) and its current season's races. */
export async function getRemakeCalendarData(userId: number, leagueParam: string | string[] | undefined) {
  const [leagues, own] = await Promise.all([
    getRemakeLeagues(),
    getPrismaClient().driver.findUnique({ where: { userId }, select: { leagueId: true } }),
  ]);
  const wanted = Number(Array.isArray(leagueParam) ? leagueParam[0] : leagueParam);
  const league: RemakeLeague | null =
    leagues.find((item) => item.id === wanted) ?? leagues.find((item) => item.id === own?.leagueId) ?? leagues[0] ?? null;
  const [season, races] = league?.seasonId
    ? await Promise.all([
        getPrismaClient().season.findUnique({ where: { id: league.seasonId }, select: { name: true } }),
        getRemakeRaces(league.seasonId, league.id),
      ])
    : [null, [] as RemakeRace[]];
  return { leagues, league, seasonName: season?.name ?? null, races, next: nextRemakeRace(races) };
}
