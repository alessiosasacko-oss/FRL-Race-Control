import "server-only";

import { FinanceTransactionType } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";

const transferKindLabels: Record<string, string> = {
  PURCHASE: "Fahrerkauf / Verkauf",
  RELEASE_FEE: "Ablöse",
  TERMINATION: "Vertragsauflösung",
  OTHER: "Transfergebühr",
};

/** Everything the transfer market page needs for one season (all leagues). */
export async function getTransferMarketData(requested: { seasonId?: number }) {
  const prisma = getPrismaClient();
  const [seasons, leagues] = await Promise.all([
    prisma.season.findMany({ orderBy: [{ startsOn: "desc" }, { name: "asc" }], select: { id: true, name: true, isCurrent: true, participatingLeagues: { select: { id: true } } } }),
    prisma.league.findMany({ where: { active: true }, orderBy: [{ displayOrder: "asc" }, { code: "asc" }], select: { id: true, code: true, name: true, color: true } }),
  ]);
  const season = seasons.find((entry) => entry.id === requested.seasonId) ?? seasons.find((entry) => entry.isCurrent) ?? seasons[0] ?? null;
  const participating = season ? leagues.filter((league) => season.participatingLeagues.some((entry) => entry.id === league.id)) : [];
  const seasonLeagues = participating.length > 0 ? participating : leagues;
  const seasonList = seasons.map(({ id, name, isCurrent }) => ({ id, name, isCurrent }));
  if (!season) return { seasons: seasonList, season: null, leagues: seasonLeagues, teams: [], drivers: [], history: [] };

  const [organizations, drivers, rows] = await Promise.all([
    // Every team that has a place in any league of this season.
    prisma.teamOrganization.findMany({
      where: { active: true, teams: { some: { seasonId: season.id } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.driver.findMany({
      where: { active: true, leagueId: { in: seasonLeagues.map((league) => league.id) } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, leagueId: true, marketValueEuro: true, team: { select: { name: true, organization: { select: { name: true } } } } },
    }),
    prisma.teamFinanceTransaction.findMany({
      where: { seasonId: season.id, type: { in: [FinanceTransactionType.DRIVER_TRANSFER, FinanceTransactionType.CONTRACT_TERMINATION] }, logicalKey: { startsWith: "transfer:" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      select: {
        id: true,
        logicalKey: true,
        amountEuro: true,
        metadata: true,
        createdAt: true,
        leagueId: true,
        driver: { select: { name: true } },
        account: { select: { organization: { select: { name: true } } } },
        actor: { select: { displayName: true } },
      },
    }),
  ]);

  // One transfer = payer row (negative) + optional receiver row (positive), joined by the logical key.
  const groups = new Map<string, {
    key: string;
    kind: string;
    payer: string | null;
    receiver: string | null;
    driver: string | null;
    amountEuro: string;
    note: string | null;
    createdAt: string;
    actor: string | null;
    leagueId: number;
  }>();
  for (const row of rows) {
    if (!row.logicalKey) continue;
    const metadata = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
    const group = groups.get(row.logicalKey) ?? {
      key: row.logicalKey,
      kind: transferKindLabels[String(metadata.kind ?? "")] ?? "Transfer",
      payer: null,
      receiver: null,
      driver: row.driver?.name ?? null,
      amountEuro: (row.amountEuro < BigInt(0) ? -row.amountEuro : row.amountEuro).toString(),
      note: typeof metadata.note === "string" && metadata.note ? metadata.note : null,
      createdAt: row.createdAt.toISOString(),
      actor: row.actor?.displayName ?? null,
      leagueId: row.leagueId,
    };
    if (row.amountEuro < BigInt(0)) group.payer = row.account.organization.name;
    else group.receiver = row.account.organization.name;
    groups.set(row.logicalKey, group);
  }

  const codeById = new Map(seasonLeagues.map((league) => [league.id, league.code]));
  return {
    seasons: seasonList,
    season: { id: season.id, name: season.name },
    leagues: seasonLeagues,
    teams: organizations,
    drivers: drivers.map((driver) => ({
      id: driver.id,
      name: driver.name,
      leagueId: driver.leagueId,
      leagueCode: driver.leagueId ? codeById.get(driver.leagueId) ?? null : null,
      teamName: driver.team?.organization?.name ?? driver.team?.name ?? null,
      marketValueEuro: driver.marketValueEuro?.toString() ?? null,
    })),
    history: [...groups.values()].slice(0, 50),
  };
}
