import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { countryFlagPath } from "@/lib/countries";
import { publicRacePresentation } from "@/lib/races/visibility";

export type StartIntroData = {
  round: number;
  name: string;
  circuit: string | null;
  /** /flags/xx.svg, null for a hidden mystery track. */
  flagUrl: string | null;
  /** e.g. "So., 27.12. · 19:00 Uhr" in the race's time zone. */
  dateLabel: string;
  /** Photo of the track (mobile and desktop crop), null when none was uploaded. */
  heroMobileUrl: string | null;
  heroDesktopUrl: string | null;
  leagueCode: string | null;
  /** Colour of the user's team for the cockpit, null = neutral carbon. */
  teamColor: string | null;
};

const raceSelect = {
  id: true, name: true, circuit: true, countryCode: true, round: true, scheduledAt: true, timezone: true, mystery: true,
  visual: { select: { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true } },
  track: { select: { visual: { select: { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true } } } },
} as const;

function dateLabel(at: Date, timeZone: string): string {
  try {
    const day = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone }).format(at);
    const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone }).format(at);
    return `${day} · ${time} Uhr`;
  } catch {
    return "";
  }
}

/** The next race of the user's league (or of the current season) for the start animation. Never throws. */
export async function getStartIntroData(userId: number): Promise<StartIntroData | null> {
  try {
    const prisma = getPrismaClient();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        driver: {
          select: {
            league: { select: { id: true, code: true, currentSeasonId: true } },
            team: { select: { color: true, organization: { select: { color: true } } } },
            seasonAssignments: { where: { active: true, season: { active: true, archivedAt: null } }, orderBy: { seasonId: "desc" }, take: 1, select: { organization: { select: { color: true } } } },
          },
        },
      },
    });
    const league = user?.driver?.league ?? null;
    const now = new Date();
    const schedule = league
      ? await prisma.raceLeagueSchedule.findFirst({
          where: { leagueId: league.id, scheduledAt: { gte: now }, race: { status: { not: "CANCELLED" }, seasonId: league.currentSeasonId ?? undefined } },
          orderBy: { scheduledAt: "asc" },
          select: { scheduledAt: true, timezone: true, race: { select: raceSelect } },
        })
      : null;
    const race = schedule?.race ?? (await prisma.race.findFirst({
      where: { scheduledAt: { gte: now }, status: { not: "CANCELLED" } },
      orderBy: { scheduledAt: "asc" },
      select: raceSelect,
    }));
    if (!race) return null;
    const shown = publicRacePresentation(race, now);
    const driver = user?.driver;
    const teamColor = driver?.seasonAssignments[0]?.organization?.color ?? driver?.team?.organization?.color ?? driver?.team?.color ?? null;
    return {
      round: race.round,
      name: shown.name,
      circuit: shown.circuit,
      flagUrl: shown.revealed ? countryFlagPath(shown.countryCode) : null,
      dateLabel: dateLabel(schedule?.scheduledAt ?? race.scheduledAt, schedule?.timezone ?? race.timezone),
      heroMobileUrl: shown.hero?.mobileUrl ?? null,
      heroDesktopUrl: shown.hero?.desktopUrl ?? null,
      leagueCode: league?.code ?? null,
      teamColor: teamColor && /^#[0-9a-fA-F]{6}$/.test(teamColor) ? teamColor : null,
    };
  } catch {
    return null;
  }
}
