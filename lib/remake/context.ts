import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { getRemakeLeagues, getRemakeRaces, nextRemakeRace, type RemakeRace } from "./races";
import { raceWeek, type RaceWeek } from "./race-week";

/** One calendar for every league: the shared season's rounds, the week each round is raced in, the viewer's own start times. */
export async function getRemakeCalendarData(userId: number) {
  const [leagues, own] = await Promise.all([
    getRemakeLeagues(),
    getPrismaClient().driver.findUnique({ where: { userId }, select: { leagueId: true } }),
  ]);
  const ownLeague = leagues.find((item) => item.id === own?.leagueId) ?? null;
  const seasonId = ownLeague?.seasonId ?? leagues.find((item) => item.seasonId)?.seasonId ?? null;
  if (!seasonId) return { seasonName: null, ownLeague, races: [] as RemakeRace[], weeks: {} as Record<number, RaceWeek>, next: null };
  const [season, races, weekRows] = await Promise.all([
    getPrismaClient().season.findUnique({ where: { id: seasonId }, select: { name: true } }),
    getRemakeRaces(seasonId, ownLeague?.id ?? null),
    getPrismaClient().race.findMany({ where: { seasonId }, select: { id: true, scheduledAt: true, leagueSchedules: { select: { scheduledAt: true } } } }),
  ]);
  const weeks = Object.fromEntries(weekRows.map((row) => [row.id, raceWeek(row.scheduledAt, row.leagueSchedules.map((item) => item.scheduledAt))]));
  return { seasonName: season?.name ?? null, ownLeague, races, weeks, next: nextRemakeRace(races) };
}
