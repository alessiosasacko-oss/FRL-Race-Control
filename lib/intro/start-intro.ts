import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { countryFlagPath } from "@/lib/countries";
import { publicRacePresentation } from "@/lib/races/visibility";
import { circuitLocation } from "./circuit-locations";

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
  /** Colour of the user's team, null = FRL red. */
  teamColor: string | null;
  /** Circuit outline from the track management, null when none was uploaded. */
  layoutUrl: string | null;
  /** Where the globe lands; null for a hidden mystery track (globe only spins). */
  location: { lat: number; lng: number } | null;
};

const raceSelect = {
  id: true, name: true, circuit: true, countryCode: true, round: true, scheduledAt: true, timezone: true, mystery: true,
  track: { select: { name: true, visual: { select: { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true, layoutAsset: true } } } },
  visual: { select: { desktopHeroAsset: true, mobileHeroAsset: true, heroAltText: true } },
} as const;

type IntroRace = {
  id: number; name: string; circuit: string | null; countryCode: string | null; round: number; scheduledAt: Date; timezone: string; mystery: boolean;
  track: { name: string; visual: { desktopHeroAsset: string | null; mobileHeroAsset: string | null; heroAltText: string | null; layoutAsset: string | null } | null } | null;
  visual: { desktopHeroAsset: string | null; mobileHeroAsset: string | null; heroAltText: string | null } | null;
};

function dateLabel(at: Date, timeZone: string): string {
  try {
    const day = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone }).format(at);
    const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone }).format(at);
    return `${day} · ${time} Uhr`;
  } catch {
    return "";
  }
}

function toIntro(race: IntroRace, options: { scheduledAt: Date; timezone: string; leagueCode: string | null; teamColor: string | null; now: Date; reveal?: boolean }): StartIntroData {
  const shown = publicRacePresentation(race, options.reveal ? new Date(race.scheduledAt.getTime() + 1) : options.now);
  return {
    round: race.round,
    name: shown.name,
    circuit: shown.circuit,
    flagUrl: shown.revealed ? countryFlagPath(shown.countryCode) : null,
    dateLabel: dateLabel(options.scheduledAt, options.timezone),
    heroMobileUrl: shown.hero?.mobileUrl ?? null,
    heroDesktopUrl: shown.hero?.desktopUrl ?? null,
    leagueCode: options.leagueCode,
    teamColor: options.teamColor && /^#[0-9a-fA-F]{6}$/.test(options.teamColor) ? options.teamColor : null,
    layoutUrl: shown.revealed ? race.track?.visual?.layoutAsset ?? null : null,
    location: shown.revealed ? circuitLocation(`${race.circuit ?? ""} ${race.track?.name ?? ""}`, race.countryCode) : null,
  };
}

async function userContext(userId: number) {
  const user = await getPrismaClient().user.findUnique({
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
  const driver = user?.driver;
  return {
    league: driver?.league ?? null,
    teamColor: driver?.seasonAssignments[0]?.organization?.color ?? driver?.team?.organization?.color ?? driver?.team?.color ?? null,
  };
}

/** The next race of the user's league (or of the current season) for the start animation. Never throws. */
export async function getStartIntroData(userId: number): Promise<StartIntroData | null> {
  try {
    const prisma = getPrismaClient();
    const { league, teamColor } = await userContext(userId);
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
    return toIntro(race, { scheduledAt: schedule?.scheduledAt ?? race.scheduledAt, timezone: schedule?.timezone ?? race.timezone, leagueCode: league?.code ?? null, teamColor, now });
  } catch {
    return null;
  }
}

/** Every race of the current season, for the test page (mystery tracks shown revealed). */
export async function getIntroPreviewRaces(userId: number): Promise<Array<{ raceId: number; data: StartIntroData }>> {
  const prisma = getPrismaClient();
  const { league, teamColor } = await userContext(userId);
  const season = await prisma.season.findFirst({ where: { isCurrent: true }, select: { id: true } });
  const races = await prisma.race.findMany({ where: { seasonId: season?.id ?? league?.currentSeasonId ?? -1 }, orderBy: { round: "asc" }, select: raceSelect });
  const now = new Date();
  return races.map((race) => ({ raceId: race.id, data: toIntro(race, { scheduledAt: race.scheduledAt, timezone: race.timezone, leagueCode: league?.code ?? null, teamColor, now, reveal: true }) }));
}
