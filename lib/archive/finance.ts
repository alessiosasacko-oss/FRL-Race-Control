import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import type { FinanceArchiveKind, FinanceArchiveRecord } from "./finance-rows";

export type FinanceArchiveSeasonSummary = { season: number; records: number; kinds: Partial<Record<FinanceArchiveKind, number>> };

export type FinanceArchiveEntry = {
  id: number;
  kind: FinanceArchiveKind;
  date: string | null;
  team: string | null;
  league: string | null;
  driver: string | null;
  title: string;
  amount: number | null;
  detail: string | null;
};

function isoDay(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** Replaces everything of the seasons in the paste (re-importing a season never doubles it). */
export async function importFinanceArchive(records: FinanceArchiveRecord[], seasons: number[]): Promise<{ seasons: number[]; records: number }> {
  const prisma = getPrismaClient();
  await prisma.$transaction(
    async (tx) => {
      await tx.archiveFinanceRecord.deleteMany({ where: { seasonNumber: { in: seasons } } });
      for (let start = 0; start < records.length; start += 1000) {
        await tx.archiveFinanceRecord.createMany({
          data: records.slice(start, start + 1000).map((record) => ({
            seasonNumber: record.season,
            kind: record.kind,
            recordDate: record.date ? new Date(`${record.date}T00:00:00.000Z`) : null,
            teamName: record.team,
            leagueCode: record.league,
            driverName: record.driver,
            title: record.title,
            amountEuro: record.amount === null ? null : BigInt(record.amount),
            detail: record.detail,
            sortOrder: record.sortOrder,
          })),
        });
      }
    },
    { timeout: 60_000 },
  );
  return { seasons, records: records.length };
}

export async function deleteFinanceArchiveSeason(season: number): Promise<number> {
  const result = await getPrismaClient().archiveFinanceRecord.deleteMany({ where: { seasonNumber: season } });
  return result.count;
}

export async function listFinanceArchiveSeasons(): Promise<FinanceArchiveSeasonSummary[]> {
  const rows = await getPrismaClient().archiveFinanceRecord.groupBy({ by: ["seasonNumber", "kind"], _count: { _all: true } });
  const map = new Map<number, FinanceArchiveSeasonSummary>();
  for (const row of rows) {
    const entry: FinanceArchiveSeasonSummary = map.get(row.seasonNumber) ?? { season: row.seasonNumber, records: 0, kinds: {} };
    entry.records += row._count._all;
    entry.kinds[row.kind as FinanceArchiveKind] = row._count._all;
    map.set(row.seasonNumber, entry);
  }
  return [...map.values()].sort((a, b) => a.season - b.season);
}

export async function getFinanceArchiveEntries(season: number): Promise<FinanceArchiveEntry[]> {
  const rows = await getPrismaClient().archiveFinanceRecord.findMany({
    where: { seasonNumber: season },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as FinanceArchiveKind,
    date: isoDay(row.recordDate),
    team: row.teamName,
    league: row.leagueCode,
    driver: row.driverName,
    title: row.title,
    amount: row.amountEuro === null ? null : Number(row.amountEuro),
    detail: row.detail,
  }));
}

/** Last balance of the previous season = what the teams carried into this season. */
export async function getFinanceArchiveCarryOver(season: number): Promise<{ season: number; title: string; date: string | null; values: Record<string, number> } | null> {
  if (season <= 1) return null;
  const rows = await getPrismaClient().archiveFinanceRecord.findMany({
    where: { seasonNumber: season - 1, kind: "KONTOSTAND", amountEuro: { not: null }, teamName: { not: null } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  if (!rows.length) return null;
  const lastTitle = rows.at(-1)!.title;
  const values: Record<string, number> = {};
  let date: string | null = null;
  for (const row of rows) {
    if (row.title !== lastTitle || !row.teamName || row.amountEuro === null) continue;
    values[row.teamName] = Number(row.amountEuro);
    date ??= isoDay(row.recordDate);
  }
  return { season: season - 1, title: lastTitle, date, values };
}
