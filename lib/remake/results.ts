import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { isMysteryTrackRevealed, resolveRaceHero, type PublicRaceHero } from "@/lib/races/visibility";

export type RemakeResultEvent = {
  raceId: number;
  round: number;
  seasonName: string;
  name: string;
  circuit: string | null;
  countryCode: string | null;
  scheduledAt: string;
  timezone: string;
  hero: PublicRaceHero | null;
  layoutUrl: string | null;
  leagues: Array<{ id: number; code: string; name: string; winner: { name: string; imageUrl: string | null; teamColor: string | null } | null }>;
};

const visualSelect = { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true } as const;

/** Published classifications, one entry per race weekend, newest first, with picture and the winner of every league. */
export async function getRemakeResultEvents(limit = 24): Promise<RemakeResultEvent[]> {
  const sessions = await getPrismaClient().raceResultSession.findMany({
    where: { publicationStatus: "PUBLISHED" },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    take: 120,
    select: {
      leagueId: true,
      session: true,
      league: { select: { code: true, name: true } },
      race: {
        select: {
          id: true, name: true, circuit: true, countryCode: true, round: true, scheduledAt: true, timezone: true, mystery: true,
          season: { select: { name: true } },
          visual: { select: visualSelect },
          track: { select: { visual: { select: { ...visualSelect, layoutAsset: true } } } },
        },
      },
      results: {
        orderBy: [{ finalPosition: { sort: "asc", nulls: "last" } }, { position: "asc" }],
        take: 1,
        select: { driver: { select: { name: true, imageUrl: true } }, representedTeam: { select: { color: true } } },
      },
    },
  });

  const events = new Map<number, RemakeResultEvent>();
  const now = new Date();
  for (const session of sessions) {
    const race = session.race;
    let event = events.get(race.id);
    if (!event) {
      if (events.size >= limit) continue;
      const revealed = isMysteryTrackRevealed({ mystery: race.mystery, scheduledAt: race.scheduledAt }, now);
      event = {
        raceId: race.id,
        round: race.round,
        seasonName: race.season.name,
        name: revealed ? race.name : "Mystery Track",
        circuit: revealed ? race.circuit : null,
        countryCode: revealed ? race.countryCode : null,
        scheduledAt: race.scheduledAt.toISOString(),
        timezone: race.timezone,
        hero: revealed ? resolveRaceHero(race) : null,
        layoutUrl: revealed ? race.track?.visual?.layoutAsset ?? null : null,
        leagues: [],
      };
      events.set(race.id, event);
    }
    let league = event.leagues.find((item) => item.id === session.leagueId);
    if (!league) {
      league = { id: session.leagueId, code: session.league.code, name: session.league.name, winner: null };
      event.leagues.push(league);
    }
    const first = session.results[0];
    if (session.session === "RACE" && first) {
      league.winner = { name: first.driver.name, imageUrl: first.driver.imageUrl, teamColor: first.representedTeam.color };
    }
  }
  for (const event of events.values()) event.leagues.sort((a, b) => a.code.localeCompare(b.code, "de-DE", { numeric: true }));
  return [...events.values()];
}
