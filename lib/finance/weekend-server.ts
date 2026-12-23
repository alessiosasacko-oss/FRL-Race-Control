import "server-only";

import { ResultPublicationStatus, ResultSession } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { getCurrentFinanceRules } from "./queries";
import { previewRaceFinance } from "./reconciliation";
import type { RaceFinancePreview } from "./types";

export type WeekendTeam = { id: number; name: string; shortName: string; color: string; logoUrl: string | null };

export type WeekendDriverRow = {
  raceResultId: number;
  driverId: number;
  driverName: string;
  position: number | null;
  status: string;
  organizationId: number | null;
  damage: { frontWingDamage: boolean; underfloorDamage: boolean; sidepodDamage: boolean; rearWingDamage: boolean };
  /** Booking lines of the preview for this driver (+ income, − costs). */
  entries: Array<{ key: string; type: string; amountEuro: string; description: string }>;
  netEuro: string;
};

export type WeekendLeague = {
  id: number;
  code: string;
  ready: boolean;
  message: string;
  state: "missing" | "open" | "dirty" | "done";
  revision: number | null;
  drivers: WeekendDriverRow[];
  /** Team lines without a driver (participation fee …). */
  teamEntries: Array<{ key: string; organizationId: number; type: string; amountEuro: string; description: string }>;
  teamTotals: Array<{ organizationId: number; incomeEuro: string; expensesEuro: string; netEuro: string }>;
};

/** Everything for the "Rennwochenende abrechnen" page: races, leagues, drivers with their +/− lines. */
export async function getWeekendFinanceData(requestedSeasonId?: number, requestedRaceId?: number) {
  const prisma = getPrismaClient();
  const seasons = await prisma.season.findMany({ orderBy: [{ startsOn: "desc" }], select: { id: true, name: true, isCurrent: true } });
  const season = seasons.find((entry) => entry.id === requestedSeasonId) ?? seasons.find((entry) => entry.isCurrent) ?? seasons[0] ?? null;
  const { rules, version } = await getCurrentFinanceRules();
  const damagePrices = {
    frontWingDamage: rules.frontWingDamageFeeEuro.toString(),
    underfloorDamage: rules.underfloorDamageFeeEuro.toString(),
    sidepodDamage: rules.sidepodDamageFeeEuro.toString(),
    rearWingDamage: rules.rearWingDamageFeeEuro.toString(),
  };
  if (!season) return { seasons, season: null, races: [], race: null, leagues: [], teams: [], damagePrices, ruleVersion: version };

  const [leagueRows, races] = await Promise.all([
    prisma.league.findMany({ where: { active: true, calendarSeasons: { some: { id: season.id } } }, orderBy: [{ displayOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } }),
    prisma.race.findMany({
      where: { seasonId: season.id },
      orderBy: { round: "asc" },
      select: {
        id: true,
        round: true,
        name: true,
        resultSessions: { where: { session: ResultSession.RACE, publicationStatus: ResultPublicationStatus.PUBLISHED }, select: { leagueId: true } },
        financeSettlements: { select: { leagueId: true } },
      },
    }),
  ]);
  const raceViews = races.map((race) => ({
    id: race.id,
    round: race.round,
    name: race.name,
    published: race.resultSessions.length,
    settled: race.financeSettlements.length,
  }));
  // Default: first weekend with results that is not fully settled, else the latest with results.
  const race = races.find((entry) => entry.id === requestedRaceId)
    ?? races.find((entry) => entry.resultSessions.length > 0 && entry.financeSettlements.length < entry.resultSessions.length)
    ?? [...races].reverse().find((entry) => entry.resultSessions.length > 0)
    ?? races[0]
    ?? null;
  if (!race) return { seasons, season, races: raceViews, race: null, leagues: [], teams: [], damagePrices, ruleVersion: version };

  const teamsById = new Map<number, WeekendTeam>();
  const leagues: WeekendLeague[] = [];
  for (const league of leagueRows) {
    const [session, preview] = await Promise.all([
      prisma.raceResultSession.findUnique({
        where: { raceId_leagueId_session: { raceId: race.id, leagueId: league.id, session: ResultSession.RACE } },
        select: {
          publicationStatus: true,
          results: {
            orderBy: [{ finalPosition: { sort: "asc", nulls: "last" } }, { position: "asc" }],
            select: {
              id: true,
              driverId: true,
              status: true,
              finalPosition: true,
              driver: { select: { name: true } },
              representedTeam: { select: { organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } } },
              financeDetail: { select: { frontWingDamage: true, underfloorDamage: true, sidepodDamage: true, rearWingDamage: true } },
            },
          },
        },
      }),
      previewRaceFinance(race.id, league.id).catch((): RaceFinancePreview | null => null),
    ]);
    const entriesByDriver = new Map<number, RaceFinancePreview["entries"]>();
    for (const entry of preview?.entries ?? []) {
      if (entry.driverId === null) continue;
      entriesByDriver.set(entry.driverId, [...(entriesByDriver.get(entry.driverId) ?? []), entry]);
    }
    const drivers: WeekendDriverRow[] = (session?.publicationStatus === ResultPublicationStatus.PUBLISHED ? session.results : []).map((result) => {
      const organization = result.representedTeam.organization;
      if (organization) teamsById.set(organization.id, organization);
      const entries = entriesByDriver.get(result.driverId) ?? [];
      return {
        raceResultId: result.id,
        driverId: result.driverId,
        driverName: result.driver.name,
        position: result.finalPosition,
        status: result.status,
        organizationId: organization?.id ?? null,
        damage: result.financeDetail ?? { frontWingDamage: false, underfloorDamage: false, sidepodDamage: false, rearWingDamage: false },
        entries: entries.map((entry) => ({ key: entry.logicalKey, type: entry.type, amountEuro: entry.amountEuro, description: entry.description })),
        netEuro: entries.reduce((sum, entry) => sum + BigInt(entry.amountEuro), BigInt(0)).toString(),
      };
    });
    const published = session?.publicationStatus === ResultPublicationStatus.PUBLISHED;
    leagues.push({
      id: league.id,
      code: league.code,
      ready: Boolean(preview?.ready),
      message: preview?.message ?? (published ? "Vorschau konnte nicht berechnet werden." : "Noch kein Rennergebnis veröffentlicht."),
      state: !published ? "missing" : !preview?.settlement ? "open" : preview.needsReconciliation ? "dirty" : "done",
      revision: preview?.settlement?.revision ?? null,
      drivers,
      teamEntries: (preview?.entries ?? []).filter((entry) => entry.driverId === null).map((entry) => ({ key: entry.logicalKey, organizationId: entry.organizationId, type: entry.type, amountEuro: entry.amountEuro, description: entry.description })),
      teamTotals: (preview?.teamTotals ?? []).map((total) => ({ organizationId: total.organizationId, incomeEuro: total.incomeEuro, expensesEuro: total.expensesEuro, netEuro: total.netEuro })),
    });
  }

  return {
    seasons,
    season,
    races: raceViews,
    race: { id: race.id, round: race.round, name: race.name },
    leagues,
    teams: [...teamsById.values()].sort((left, right) => left.name.localeCompare(right.name, "de")),
    damagePrices,
    ruleVersion: version,
  };
}
