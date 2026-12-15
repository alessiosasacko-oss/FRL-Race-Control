import "server-only";

import { getFinanceArchiveEntries, listFinanceArchiveSeasons } from "@/lib/archive/finance";
import { buildFinanceSeasonView, type SponsorView } from "@/lib/archive/finance-view";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import { getTeamSponsorContracts } from "./sponsor-server";
import type { TeamBooking } from "./team-view";

export type StandAfter = {
  /** "nach Monaco (R5)" or "Übertrag aus Saison 7 · nach dem Mystery GP" */
  label: string;
  date: string | null;
  raceId: number | null;
};

export type TeamStanding = {
  organizationId: number;
  name: string;
  color: string;
  logoUrl: string | null;
  balance: number;
  /** Change from the latest race (null when the team had no booking there). */
  lastRaceDelta: number | null;
  mine: boolean;
};

/** Teams the user leads (principal / co-principal). */
async function myOrganizationIds(userId: number): Promise<Set<number>> {
  const rows = await getPrismaClient().teamOrganization.findMany({
    where: {
      OR: [
        { seasons: { some: { principalUserId: userId } } },
        { seasons: { some: { coPrincipalUserId: userId } } },
        { teams: { some: { principalUserId: userId } } },
      ],
    },
    select: { id: true },
  });
  return new Set(rows.map((row) => row.id));
}

/** Last finance season in the archive and its final balance title (the carry-over). */
async function archiveCarry(): Promise<{ season: number; title: string; date: string | null } | null> {
  const seasons = await listFinanceArchiveSeasons().catch(() => []);
  const last = seasons.at(-1);
  if (!last) return null;
  const view = buildFinanceSeasonView(await getFinanceArchiveEntries(last.season));
  const checkpoint = view.checkpoints.at(-1);
  return checkpoint ? { season: last.season, title: checkpoint.title, date: checkpoint.date } : null;
}

function cleanCheckpointTitle(title: string): string {
  return /^nach\b/i.test(title) ? title : `Stand ${title}`;
}

/** All team accounts at a glance, plus after which race the balances are. */
export async function getFinanceOverview(userId: number) {
  const prisma = getPrismaClient();
  const [accounts, mine, latestRaceBooking] = await Promise.all([
    prisma.teamFinanceAccount.findMany({
      orderBy: [{ balanceEuro: "desc" }, { organization: { name: "asc" } }],
      select: { organizationId: true, balanceEuro: true, organization: { select: { name: true, color: true, logoUrl: true } } },
    }),
    myOrganizationIds(userId),
    prisma.teamFinanceTransaction.findFirst({
      where: { raceId: { not: null }, type: { not: "START_BALANCE" } },
      orderBy: [{ race: { scheduledAt: "desc" } }, { createdAt: "desc" }],
      select: { race: { select: { id: true, name: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true, round: true } } },
    }),
  ]);

  let standAfter: StandAfter;
  const deltas = new Map<number, number>();
  if (latestRaceBooking?.race) {
    const race = latestRaceBooking.race;
    standAfter = { label: `nach ${publicRaceTrack(race).name}`, date: race.scheduledAt.toISOString(), raceId: race.id };
    const sums = await prisma.teamFinanceTransaction.groupBy({
      by: ["accountId"],
      where: { raceId: race.id },
      _sum: { amountEuro: true },
    });
    const accountIds = await prisma.teamFinanceAccount.findMany({ select: { id: true, organizationId: true } });
    const orgByAccount = new Map(accountIds.map((account) => [account.id, account.organizationId]));
    for (const sum of sums) {
      const organizationId = orgByAccount.get(sum.accountId);
      if (organizationId !== undefined) deltas.set(organizationId, Number(sum._sum.amountEuro ?? 0));
    }
  } else {
    const carry = await archiveCarry();
    standAfter = carry
      ? { label: `Übertrag aus Saison ${carry.season} · ${cleanCheckpointTitle(carry.title)}`, date: carry.date ? `${carry.date}T12:00:00.000Z` : null, raceId: null }
      : { label: "Startkontostand", date: null, raceId: null };
  }

  const teams: TeamStanding[] = accounts.map((account) => ({
    organizationId: account.organizationId,
    name: account.organization.name,
    color: account.organization.color,
    logoUrl: account.organization.logoUrl,
    balance: Number(account.balanceEuro),
    lastRaceDelta: deltas.has(account.organizationId) ? deltas.get(account.organizationId)! : null,
    mine: mine.has(account.organizationId),
  }));
  return { teams, standAfter };
}

export type ArchiveTeamSeason = {
  season: number;
  checkpoints: Array<{ title: string; date: string | null; value: number }>;
  events: Array<{ title: string; date: string | null; value: number }>;
  total: number;
  sponsors: { main: SponsorView[]; secondary: SponsorView[] } | null;
};

/** The team in the latest archived season (balance curve, P/L per race, sponsors). */
async function archiveTeamSeason(teamName: string): Promise<ArchiveTeamSeason | null> {
  const seasons = await listFinanceArchiveSeasons().catch(() => []);
  const last = seasons.at(-1);
  if (!last) return null;
  const view = buildFinanceSeasonView(await getFinanceArchiveEntries(last.season));
  // Archive names are short ("Ferrari"); app names can be longer ("Scuderia Ferrari").
  const team =
    view.teams.find((name) => name.toLowerCase() === teamName.toLowerCase()) ??
    view.teams.find((name) => teamName.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(teamName.toLowerCase()));
  if (!team) return null;
  const sponsor = view.sponsors.find((entry) => entry.team === team);
  return {
    season: last.season,
    checkpoints: view.checkpoints.filter((checkpoint) => team in checkpoint.values).map((checkpoint) => ({ title: checkpoint.title, date: checkpoint.date, value: checkpoint.values[team] })),
    events: view.events.filter((event) => team in event.totals).map((event) => ({ title: event.title, date: event.date, value: event.totals[team] })),
    total: view.seasonTotals[team] ?? 0,
    sponsors: sponsor ? { main: sponsor.main, secondary: sponsor.secondary } : null,
  };
}

/** Everything about one team: bookings, rank, sponsors and last season from the archive. */
export async function getTeamFinanceDetail(organizationId: number, userId: number) {
  const prisma = getPrismaClient();
  const organization = await prisma.teamOrganization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true, color: true, logoUrl: true, financeAccount: { select: { id: true, balanceEuro: true } } },
  });
  if (!organization?.financeAccount) return null;
  const account = organization.financeAccount;

  const [transactions, overview, liveSponsors, archive] = await Promise.all([
    prisma.teamFinanceTransaction.findMany({
      where: { accountId: account.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        amountEuro: true,
        type: true,
        description: true,
        createdAt: true,
        race: { select: { id: true, name: true, circuit: true, countryCode: true, mystery: true, scheduledAt: true, round: true } },
        driver: { select: { name: true } },
      },
    }),
    getFinanceOverview(userId),
    getTeamSponsorContracts(organizationId).catch(() => []),
    archiveTeamSeason(organization.name),
  ]);

  const bookings: TeamBooking[] = transactions.map((transaction) => ({
    id: transaction.id,
    amount: Number(transaction.amountEuro),
    type: transaction.type,
    description: transaction.description,
    createdAt: transaction.createdAt.toISOString(),
    race: transaction.race
      ? { id: transaction.race.id, name: publicRaceTrack(transaction.race).name, round: transaction.race.round, scheduledAt: transaction.race.scheduledAt.toISOString() }
      : null,
    driver: transaction.driver?.name ?? null,
  }));

  const rank = overview.teams.findIndex((team) => team.organizationId === organizationId) + 1;
  return {
    team: { id: organization.id, name: organization.name, color: organization.color, logoUrl: organization.logoUrl },
    balance: Number(account.balanceEuro),
    rank,
    teamCount: overview.teams.length,
    mine: overview.teams.find((team) => team.organizationId === organizationId)?.mine ?? false,
    standAfter: overview.standAfter,
    bookings,
    liveSponsors,
    archive,
  };
}
