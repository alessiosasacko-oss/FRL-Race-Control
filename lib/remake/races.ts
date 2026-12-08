import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { isMysteryTrackRevealed, resolveRaceHero, type PublicRaceHero } from "@/lib/races/visibility";

export type RemakeRace = {
  id: number;
  round: number;
  name: string;
  circuit: string | null;
  countryCode: string | null;
  scheduledAt: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  sprint: boolean;
  doublePoints: boolean;
  revealed: boolean;
  hero: PublicRaceHero | null;
  /** Track outline (SVG/PNG with transparency), drawn glowing in the remake. */
  layoutUrl: string | null;
  lengthKm: number | null;
  lapCount: number | null;
  winner: { id: number; name: string; imageUrl: string | null; teamColor: string | null } | null;
};

export type RemakeLeague = { id: number; code: string; name: string; color: string | null; seasonId: number | null };

const visualSelect = { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true } as const;

export async function getRemakeLeagues(): Promise<RemakeLeague[]> {
  const leagues = await getPrismaClient().league.findMany({
    where: { active: true },
    orderBy: { displayOrder: "asc" },
    select: { id: true, code: true, name: true, color: true, currentSeasonId: true },
  });
  return leagues.map((league) => ({ id: league.id, code: league.code, name: league.name, color: league.color, seasonId: league.currentSeasonId }));
}

/** The season's races for one league: league start time, pictures, layout (not for unrevealed mystery tracks) and winner. */
export async function getRemakeRaces(seasonId: number, leagueId: number | null): Promise<RemakeRace[]> {
  const now = new Date();
  const races = await getPrismaClient().race.findMany({
    where: { seasonId },
    orderBy: [{ round: "asc" }, { scheduledAt: "asc" }],
    select: {
      id: true, round: true, name: true, circuit: true, countryCode: true, scheduledAt: true, status: true,
      sprint: true, doublePoints: true, mystery: true,
      visual: { select: visualSelect },
      track: { select: { lengthKm: true, lapCount: true, visual: { select: { ...visualSelect, layoutAsset: true } } } },
      // No league: ids never match, so both lists stay empty.
      leagueSchedules: { where: { leagueId: leagueId ?? -1 }, select: { scheduledAt: true }, take: 1 },
      resultSessions: {
        where: { leagueId: leagueId ?? -1, session: "RACE", publicationStatus: "PUBLISHED" },
        take: 1,
        select: {
          results: {
            orderBy: [{ finalPosition: { sort: "asc", nulls: "last" } }, { position: "asc" }],
            take: 1,
            select: { driver: { select: { id: true, name: true, imageUrl: true } }, representedTeam: { select: { color: true } } },
          },
        },
      },
    },
  });
  return races.map((race) => {
    const scheduledAt = race.leagueSchedules[0]?.scheduledAt ?? race.scheduledAt;
    const revealed = isMysteryTrackRevealed({ mystery: race.mystery, scheduledAt }, now);
    const winnerRow = race.resultSessions[0]?.results[0];
    return {
      id: race.id,
      round: race.round,
      name: revealed ? race.name : "Mystery Track",
      circuit: revealed ? race.circuit : null,
      countryCode: revealed ? race.countryCode : null,
      scheduledAt: scheduledAt.toISOString(),
      status: race.status,
      sprint: race.sprint,
      doublePoints: race.doublePoints,
      revealed,
      hero: revealed ? resolveRaceHero(race) : null,
      layoutUrl: revealed ? race.track?.visual?.layoutAsset ?? null : null,
      lengthKm: revealed ? race.track?.lengthKm ?? null : null,
      lapCount: revealed ? race.track?.lapCount ?? null : null,
      winner: winnerRow
        ? { id: winnerRow.driver.id, name: winnerRow.driver.name, imageUrl: winnerRow.driver.imageUrl, teamColor: winnerRow.representedTeam.color }
        : null,
    };
  });
}

export { nextRemakeRace } from "./next-race";
