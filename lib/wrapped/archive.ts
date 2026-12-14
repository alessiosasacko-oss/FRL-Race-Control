import "server-only";

import { getArchiveSeasonDetail } from "@/lib/archive/seasons";
import { getPrismaClient } from "@/lib/db/prisma";
import { financeArchiveTeam } from "@/lib/archive/finance-rows";
import type { WrappedRow, WrappedStanding, WrappedStatus } from "./compute";

/**
 * FRL Wrapped for former seasons from the archive (results imported from Discord).
 * Archive seasons are keyed "a<number>" (e.g. "a7" = Saison 7 over all leagues).
 */

const TRACKS: Record<string, [string, string]> = {
  "italian grand prix": ["Italien", "IT"],
  "qatar grand prix": ["Katar", "QA"],
  "dutch grand prix": ["Niederlande", "NL"],
  "mexico city grand prix": ["Mexiko", "MX"],
  "british grand prix": ["Großbritannien", "GB"],
  "australian grand prix": ["Australien", "AU"],
  "são paulo grand prix": ["Brasilien", "BR"],
  "singapore grand prix": ["Singapur", "SG"],
  "spanish grand prix": ["Spanien", "ES"],
  "united states grand prix": ["USA", "US"],
  "belgian grand prix": ["Belgien", "BE"],
  "hungarian grand prix": ["Ungarn", "HU"],
  "japanese grand prix": ["Japan", "JP"],
  "austrian grand prix": ["Österreich", "AT"],
  "monaco grand prix": ["Monaco", "MC"],
  "bahrain grand prix": ["Bahrain", "BH"],
  "saudi arabian grand prix": ["Saudi-Arabien", "SA"],
  "azerbaijan grand prix": ["Aserbaidschan", "AZ"],
  "miami grand prix": ["Miami", "US"],
  "abu dhabi grand prix": ["Abu Dhabi", "AE"],
  "emilia romagna grand prix": ["Imola", "IT"],
  "chinese grand prix": ["China", "CN"],
  "las vegas grand prix": ["Las Vegas", "US"],
  "madrid grand prix": ["Madrid", "ES"],
  "zandvoort reverse grand prix": ["Zandvoort Reverse", "NL"],
  "barcelona-catalunya grand prix": ["Barcelona", "ES"],
  "canadian grand prix": ["Kanada", "CA"],
};

export function archiveTrack(name: string): { name: string; countryCode: string | null } {
  const hit = TRACKS[name.trim().toLowerCase()];
  return hit ? { name: hit[0], countryCode: hit[1] } : { name: name.replace(/\s*Grand Prix$/i, ""), countryCode: null };
}

export function archiveWrappedKey(seasonNumber: number): string {
  return `a${seasonNumber}`;
}

export function parseArchiveWrappedKey(key: string): number | null {
  const match = /^a(\d{1,3})$/.exec(key);
  return match ? Number(match[1]) : null;
}

/** Stable negative id for archived names without an app driver (preview only). */
export function syntheticDriverId(driverKey: string): number {
  let hash = 0;
  for (const char of driverKey) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return -(Math.abs(hash) % 1_000_000_000) - 1;
}

function teamId(name: string): number {
  return -Math.abs(syntheticDriverId(`team:${name}`));
}

function status(value: string): WrappedStatus {
  return value === "DNF" || value === "DNS" || value === "DSQ" ? value : "FIN";
}

export type ArchiveWrappedSeason = { key: string; number: number; name: string; leagues: string[]; publishedAt: Date | null; finished: boolean; seasonIds: number[]; leagueOf: Record<number, string> };

export async function listArchiveWrappedSeasons(): Promise<ArchiveWrappedSeason[]> {
  const seasons = await getPrismaClient().archiveSeason.findMany({
    where: { races: { some: { results: { some: {} } } } },
    orderBy: [{ sortOrder: "desc" }, { leagueCode: "asc" }],
    select: { id: true, name: true, leagueCode: true, sortOrder: true, wrappedPublishedAt: true },
  });
  const newest = seasons[0]?.sortOrder ?? 0;
  const grouped = new Map<number, ArchiveWrappedSeason>();
  for (const season of seasons) {
    const entry: ArchiveWrappedSeason = grouped.get(season.sortOrder) ?? {
      key: archiveWrappedKey(season.sortOrder),
      number: season.sortOrder,
      name: season.name,
      leagues: [],
      publishedAt: null,
      // The newest archived season may still be running – staff decides when it is done.
      finished: season.sortOrder < newest,
      seasonIds: [],
      leagueOf: {},
    };
    entry.leagues.push(season.leagueCode);
    entry.seasonIds.push(season.id);
    entry.leagueOf[season.id] = season.leagueCode;
    if (season.wrappedPublishedAt && (!entry.publishedAt || season.wrappedPublishedAt > entry.publishedAt)) entry.publishedAt = season.wrappedPublishedAt;
    grouped.set(season.sortOrder, entry);
  }
  for (const entry of grouped.values()) entry.leagues.sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  return [...grouped.values()].sort((a, b) => b.number - a.number);
}

export async function getArchiveWrappedSeason(number: number): Promise<ArchiveWrappedSeason | null> {
  return (await listArchiveWrappedSeasons()).find((season) => season.number === number) ?? null;
}

/** Results of all leagues of the season as Wrapped rows + the final standings per league. */
export async function loadArchiveWrappedData(season: ArchiveWrappedSeason): Promise<{ rows: WrappedRow[]; standings: WrappedStanding[]; userIds: Map<number, number | null> }> {
  const prisma = getPrismaClient();
  const results = await prisma.archiveResult.findMany({
    where: { race: { seasonId: { in: season.seasonIds } } },
    select: {
      driverKey: true,
      driverName: true,
      driverId: true,
      teamName: true,
      position: true,
      status: true,
      pole: true,
      fastestLap: true,
      points: true,
      race: { select: { id: true, round: true, name: true, season: { select: { leagueCode: true } } } },
    },
  });
  const idForKey = new Map<string, number>();
  for (const result of results) if (result.driverId) idForKey.set(result.driverKey, result.driverId);
  const driverIdOf = (key: string) => idForKey.get(key) ?? syntheticDriverId(key);

  const linkedIds = [...new Set([...idForKey.values()])];
  const drivers = linkedIds.length
    ? await prisma.driver.findMany({ where: { id: { in: linkedIds } }, select: { id: true, userId: true, name: true, team: { select: { color: true } } } })
    : [];
  const userIds = new Map(drivers.map((driver) => [driver.id, driver.userId]));
  const colors = new Map((await prisma.teamOrganization.findMany({ select: { name: true, color: true } })).map((org) => [org.name, org.color]));

  const rows: WrappedRow[] = results.map((result) => {
    const track = archiveTrack(result.race.name);
    const team = financeArchiveTeam(result.teamName) ?? "Ohne Team";
    return {
      raceId: result.race.id,
      round: result.race.round,
      raceName: track.name,
      countryCode: track.countryCode,
      leagueCode: result.race.season.leagueCode,
      session: "RACE",
      driverId: driverIdOf(result.driverKey),
      driverName: result.driverName,
      teamId: teamId(team),
      teamName: team,
      teamColor: colors.get(team) ?? null,
      position: result.position,
      startingPosition: null,
      status: status(result.status),
      fastestLap: result.fastestLap,
      pole: result.pole,
      points: result.points,
      penaltySeconds: 0,
      licensePoints: 0,
    };
  });

  const standings: WrappedStanding[] = [];
  for (const seasonId of season.seasonIds) {
    const detail = await getArchiveSeasonDetail(seasonId);
    const leagueCode = season.leagueOf[seasonId] ?? "";
    detail.standings.forEach((row, index) => standings.push({ driverId: driverIdOf(row.key), leagueCode, position: index + 1, points: row.points }));
  }
  return { rows, standings, userIds };
}

export type SeasonFinanceHighlights = {
  checkpoint: string;
  richest: { team: string; amount: number };
  poorest: { team: string; amount: number };
  transferSpender: { team: string; amount: number } | null;
  transferEarner: { team: string; amount: number } | null;
};

/** Money side of the season from the finance archive (last balance, transfer phases). */
export async function getArchiveSeasonFinance(seasonNumber: number): Promise<SeasonFinanceHighlights | null> {
  try {
    const rows = await getPrismaClient().archiveFinanceRecord.findMany({
      where: { seasonNumber, kind: { in: ["KONTOSTAND", "BILANZ"] }, teamName: { not: null }, amountEuro: { not: null } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { kind: true, title: true, teamName: true, amountEuro: true },
    });
    const balances = rows.filter((row) => row.kind === "KONTOSTAND");
    if (!balances.length) return null;
    const checkpoint = balances.at(-1)!.title;
    const last = balances.filter((row) => row.title === checkpoint).map((row) => ({ team: row.teamName as string, amount: Number(row.amountEuro) }));
    last.sort((a, b) => b.amount - a.amount);
    const transfers = new Map<string, number>();
    for (const row of rows) if (row.kind === "BILANZ" && /transferphase/i.test(row.title)) transfers.set(row.teamName as string, (transfers.get(row.teamName as string) ?? 0) + Number(row.amountEuro));
    const sorted = [...transfers.entries()].map(([team, amount]) => ({ team, amount })).sort((a, b) => a.amount - b.amount);
    return {
      checkpoint,
      richest: last[0],
      poorest: last.at(-1)!,
      transferSpender: sorted[0] && sorted[0].amount < 0 ? sorted[0] : null,
      transferEarner: sorted.at(-1) && sorted.at(-1)!.amount > 0 ? sorted.at(-1)! : null,
    };
  } catch {
    return null;
  }
}
