import "server-only";

import {
  FinanceTransactionSource,
  FinanceTransactionType,
  ResultPublicationStatus,
  ResultSession,
  SponsorTier,
} from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import {
  appendLedgerEntry,
  ensureFinanceAccount,
  ensureFinanceRuleSet,
  persistedRules,
  runSerializable,
  toFinanceTeamIdentity,
  type FinanceDatabase,
} from "./ledger";
import { sponsorGoalProgress } from "./sponsor-goals";
import {
  describeSponsorCondition,
  parseSponsorConditions,
  planSponsorPayouts,
  serializeSponsorConditions,
  type SponsorCondition,
  type SponsorPayout,
  type SponsorPlanRaceResult,
} from "./sponsors";

const SPONSOR_KEY_PREFIX = "sponsor:";

export function contractKeyPrefix(contractId: number): string {
  return `${SPONSOR_KEY_PREFIX}c${contractId}:`;
}

function contractIdFromKey(key: string | null): number | null {
  const match = key?.match(/^sponsor:c(\d+):/);
  return match ? Number(match[1]) : null;
}

/** Already booked sponsor money of a season, by logical key. */
async function bookedSponsorKeys(database: FinanceDatabase, seasonId: number) {
  const rows = await database.teamFinanceTransaction.findMany({
    where: { seasonId, type: FinanceTransactionType.SPONSOR_PAYMENT, logicalKey: { startsWith: SPONSOR_KEY_PREFIX } },
    select: { logicalKey: true, amountEuro: true },
  });
  const keys = new Set<string>();
  const amounts = new Map<string, bigint>();
  const totals = new Map<number, bigint>();
  for (const row of rows) {
    if (!row.logicalKey) continue;
    keys.add(row.logicalKey);
    amounts.set(row.logicalKey, (amounts.get(row.logicalKey) ?? BigInt(0)) + row.amountEuro);
    const contractId = contractIdFromKey(row.logicalKey);
    if (contractId) totals.set(contractId, (totals.get(contractId) ?? BigInt(0)) + row.amountEuro);
  }
  return { keys, amounts, totals };
}

/** Goals live on the sponsor; older contracts may still carry their own list. */
function sponsorGoals(sponsorConditions: unknown, contractConditions?: unknown): SponsorCondition[] {
  const goals = parseSponsorConditions(sponsorConditions);
  return goals.length > 0 ? goals : parseSponsorConditions(contractConditions);
}

/** Loads contracts, published results and standings of a season once. */
async function loadSponsorSeason(database: FinanceDatabase, seasonId: number) {
  const [contracts, sessions, championships, globalStandings, leagues, booked] = await Promise.all([
    database.sponsorContract.findMany({
      where: { seasonId, active: true, sponsor: { active: true } },
      select: { id: true, organizationId: true, conditions: true, sponsor: { select: { name: true, conditions: true } } },
    }),
    database.raceResultSession.findMany({
      where: { publicationStatus: ResultPublicationStatus.PUBLISHED, session: { in: [ResultSession.RACE, ResultSession.QUALIFYING] }, race: { seasonId } },
      select: {
        raceId: true,
        leagueId: true,
        session: true,
        race: { select: { round: true } },
        results: { select: { driverId: true, finalPosition: true, fastestLap: true, polePosition: true, representedTeamId: true, driver: { select: { name: true } }, representedTeam: { select: { organizationId: true } } } },
      },
    }),
    database.championship.findMany({
      where: { seasonId },
      select: {
        leagueId: true,
        driverStandings: { select: { driverId: true, position: true, driver: { select: { name: true } } } },
        teamStandings: { select: { teamId: true, position: true, team: { select: { organizationId: true } } } },
      },
    }),
    database.globalTeamStanding.findMany({ where: { seasonId }, select: { organizationId: true, position: true } }),
    database.league.findMany({ select: { id: true, code: true } }),
    bookedSponsorKeys(database, seasonId),
  ]);

  const raceResults: SponsorPlanRaceResult[] = [];
  // Which team did a driver last drive for in a league? Used to credit championship money.
  const lastTeam = new Map<string, { round: number; teamId: number; organizationId: number | null }>();
  for (const session of sessions) {
    for (const result of session.results) {
      raceResults.push({
        raceId: session.raceId,
        raceLabel: `Runde ${session.race.round}`,
        leagueId: session.leagueId,
        session: session.session === ResultSession.QUALIFYING ? "QUALIFYING" : "RACE",
        driverId: result.driverId,
        driverName: result.driver.name,
        organizationId: result.representedTeam.organizationId,
        teamId: result.representedTeamId,
        finalPosition: result.finalPosition,
        fastestLap: result.fastestLap,
        polePosition: result.polePosition,
      });
      if (session.session !== ResultSession.RACE) continue;
      const key = `${session.leagueId}:${result.driverId}`;
      const previous = lastTeam.get(key);
      if (!previous || previous.round <= session.race.round) lastTeam.set(key, { round: session.race.round, teamId: result.representedTeamId, organizationId: result.representedTeam.organizationId });
    }
  }

  const driverStandings = championships.flatMap((championship) => championship.driverStandings.map((standing) => {
    const team = lastTeam.get(`${championship.leagueId}:${standing.driverId}`);
    return { leagueId: championship.leagueId, driverId: standing.driverId, driverName: standing.driver.name, position: standing.position, organizationId: team?.organizationId ?? null, teamId: team?.teamId ?? null };
  }));
  const teamStandings = championships.flatMap((championship) => championship.teamStandings.map((standing) => ({ leagueId: championship.leagueId, organizationId: standing.team.organizationId, teamId: standing.teamId, position: standing.position })));
  const leagueCodes = new Map<number, string>(leagues.map((league): [number, string] => [league.id, league.code]));
  const planContracts = contracts.map((contract) => ({ id: contract.id, sponsorName: contract.sponsor.name, organizationId: contract.organizationId, conditions: sponsorGoals(contract.sponsor.conditions, contract.conditions) }));
  return { planContracts, raceResults, driverStandings, teamStandings, globalStandings, leagueCodes, booked };
}

function dueFrom(loaded: Awaited<ReturnType<typeof loadSponsorSeason>>, includeSeasonEnd: boolean): SponsorPayout[] {
  if (loaded.planContracts.length === 0) return [];
  return planSponsorPayouts({
    contracts: loaded.planContracts,
    raceResults: loaded.raceResults,
    driverStandings: loaded.driverStandings,
    teamStandings: loaded.teamStandings,
    globalStandings: loaded.globalStandings,
    leagueCodes: loaded.leagueCodes,
    includeSeasonEnd,
  }).filter((payout) => !loaded.booked.keys.has(payout.key));
}

/** Every sponsor payment that is due but not yet booked. */
export async function buildSponsorPayoutPlan(database: FinanceDatabase, seasonId: number, includeSeasonEnd: boolean): Promise<SponsorPayout[]> {
  return dueFrom(await loadSponsorSeason(database, seasonId), includeSeasonEnd);
}

/** Current table position for a season-end goal, e.g. "aktuell P3 · F2". */
function currentStanding(condition: SponsorCondition, organizationId: number, loaded: Awaited<ReturnType<typeof loadSponsorSeason>>): string | null {
  const code = (leagueId: number) => loaded.leagueCodes.get(leagueId) ?? String(leagueId);
  if (condition.kind === "GLOBAL_TEAM_CHAMPIONSHIP") {
    const standing = loaded.globalStandings.find((entry) => entry.organizationId === organizationId);
    return standing ? `aktuell P${standing.position}` : null;
  }
  if (condition.kind === "TEAM_CHAMPIONSHIP" || condition.kind === "DRIVER_CHAMPIONSHIP") {
    const source: Array<{ leagueId: number; organizationId: number | null; position: number }> = condition.kind === "TEAM_CHAMPIONSHIP" ? loaded.teamStandings : loaded.driverStandings;
    const rows = source
      .filter((entry) => entry.organizationId === organizationId && (condition.leagueId === null || entry.leagueId === condition.leagueId))
      .sort((left, right) => left.position - right.position);
    const best = rows[0];
    if (!best) return null;
    return condition.leagueId === null ? `aktuell P${best.position} · ${code(best.leagueId)}` : `aktuell P${best.position}`;
  }
  return null;
}

export type SponsorGoalView = {
  id: string;
  kind: SponsorCondition["kind"];
  amountEuro: string;
  maxPosition: number | null;
  leagueId: number | null;
  paidCount: number;
  paidEuro: string;
  dueCount: number;
  dueEuro: string;
  current: string | null;
};

export async function getSponsorAdminData(requestedSeasonId?: number) {
  const prisma = getPrismaClient();
  const [seasons, leagues] = await Promise.all([
    prisma.season.findMany({ orderBy: [{ startsOn: "desc" }, { name: "asc" }], select: { id: true, name: true, isCurrent: true } }),
    prisma.league.findMany({ where: { active: true }, orderBy: [{ displayOrder: "asc" }, { code: "asc" }], select: { id: true, code: true } }),
  ]);
  const season = seasons.find((entry) => entry.id === requestedSeasonId) ?? seasons.find((entry) => entry.isCurrent) ?? seasons[0] ?? null;
  const [sponsors, organizations, contracts, loaded] = await Promise.all([
    prisma.sponsor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, tier: true, conditions: true, notes: true } }),
    prisma.teamOrganization.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, shortName: true, color: true, logoUrl: true } }),
    season
      ? prisma.sponsorContract.findMany({ where: { seasonId: season.id, active: true }, select: { id: true, sponsorId: true, organizationId: true, conditions: true } })
      : Promise.resolve([]),
    season ? loadSponsorSeason(prisma, season.id) : Promise.resolve(null),
  ]);
  const due = loaded ? dueFrom(loaded, true) : [];
  const dueByGoal = new Map<string, { count: number; euro: bigint }>();
  for (const payout of due) {
    const key = `${payout.contractId}:${payout.conditionId}`;
    const entry = dueByGoal.get(key) ?? { count: 0, euro: BigInt(0) };
    dueByGoal.set(key, { count: entry.count + 1, euro: entry.euro + payout.amountEuro });
  }
  type SeasonContract = { id: number; sponsorId: number; organizationId: number; conditions: unknown };
  const contractBySponsor = new Map<number, SeasonContract>((contracts as SeasonContract[]).map((contract): [number, SeasonContract] => [contract.sponsorId, contract]));

  const sponsorViews = sponsors.map((sponsor) => {
    const contract = contractBySponsor.get(sponsor.id) ?? null;
    const goals: SponsorGoalView[] = sponsorGoals(sponsor.conditions, contract?.conditions).map((condition) => {
      let paidCount = 0;
      let paidEuro = BigInt(0);
      if (contract) {
        const prefix = `${contractKeyPrefix(contract.id)}k${condition.id}:`;
        for (const [key, amount] of loaded?.booked.amounts ?? []) {
          if (!key.startsWith(prefix)) continue;
          paidCount += 1;
          paidEuro += amount;
        }
      }
      const pending = contract ? dueByGoal.get(`${contract.id}:${condition.id}`) : undefined;
      return {
        id: condition.id,
        kind: condition.kind,
        amountEuro: condition.amountEuro.toString(),
        maxPosition: condition.maxPosition,
        leagueId: condition.leagueId,
        paidCount,
        paidEuro: paidEuro.toString(),
        dueCount: pending?.count ?? 0,
        dueEuro: (pending?.euro ?? BigInt(0)).toString(),
        current: contract && loaded ? currentStanding(condition, contract.organizationId, loaded) : null,
      };
    });
    return {
      id: sponsor.id,
      name: sponsor.name,
      tier: sponsor.tier === SponsorTier.MAIN ? "MAIN" as const : "SECONDARY" as const,
      notes: sponsor.notes,
      goals,
      organizationId: contract?.organizationId ?? null,
      paidEuro: (contract ? loaded?.booked.totals.get(contract.id) ?? BigInt(0) : BigInt(0)).toString(),
    };
  });
  const toView = (payout: SponsorPayout) => ({ key: payout.key, organizationId: payout.organizationId, amountEuro: payout.amountEuro.toString(), description: payout.description, seasonEnd: payout.seasonEnd });
  const sum = (values: bigint[]) => values.reduce((total, value) => total + value, BigInt(0)).toString();
  return {
    seasons,
    season,
    leagues,
    organizations,
    sponsors: sponsorViews,
    summary: {
      main: sponsorViews.filter((sponsor) => sponsor.tier === "MAIN").length,
      secondary: sponsorViews.filter((sponsor) => sponsor.tier === "SECONDARY").length,
      assigned: sponsorViews.filter((sponsor) => sponsor.organizationId !== null).length,
      paidEuro: sum(sponsorViews.map((sponsor) => BigInt(sponsor.paidEuro))),
      dueEuro: sum(due.filter((payout) => !payout.seasonEnd).map((payout) => payout.amountEuro)),
    },
    due: due.filter((payout) => !payout.seasonEnd).map(toView),
    dueSeasonEnd: due.filter((payout) => payout.seasonEnd).map(toView),
  };
}

/** Current best table position for a season-end goal (number form of currentStanding). */
function currentPosition(condition: SponsorCondition, organizationId: number, loaded: Awaited<ReturnType<typeof loadSponsorSeason>>): number | null {
  if (condition.kind === "GLOBAL_TEAM_CHAMPIONSHIP") {
    return loaded.globalStandings.find((entry) => entry.organizationId === organizationId)?.position ?? null;
  }
  if (condition.kind === "TEAM_CHAMPIONSHIP" || condition.kind === "DRIVER_CHAMPIONSHIP") {
    const source: Array<{ leagueId: number; organizationId: number | null; position: number }> = condition.kind === "TEAM_CHAMPIONSHIP" ? loaded.teamStandings : loaded.driverStandings;
    const positions = source
      .filter((entry) => entry.organizationId === organizationId && (condition.leagueId === null || entry.leagueId === condition.leagueId))
      .map((entry) => entry.position);
    return positions.length ? Math.min(...positions) : null;
  }
  return null;
}

export type TeamSponsorGoals = {
  id: number;
  sponsorName: string;
  seasonName: string;
  tier: "MAIN" | "SECONDARY";
  paidEuro: bigint;
  goals: Array<{ condition: SponsorCondition; label: string; progress: ReturnType<typeof sponsorGoalProgress> }>;
};

/** A team's sponsors with how far each goal is (Teamchef channel). */
export async function getTeamSponsorGoals(organizationId: number): Promise<TeamSponsorGoals[]> {
  const prisma = getPrismaClient();
  const contracts = await prisma.sponsorContract.findMany({
    where: { organizationId, active: true, sponsor: { active: true }, season: { isCurrent: true } },
    orderBy: [{ sponsor: { tier: "asc" } }, { sponsor: { name: "asc" } }],
    select: { id: true, conditions: true, seasonId: true, season: { select: { name: true } }, sponsor: { select: { name: true, tier: true, conditions: true } } },
  });
  if (contracts.length === 0) return [];
  const seasons = new Map<number, Awaited<ReturnType<typeof loadSponsorSeason>>>();
  for (const seasonId of new Set<number>(contracts.map((contract) => contract.seasonId))) seasons.set(seasonId, await loadSponsorSeason(prisma, seasonId));

  return contracts.map((contract) => {
    const loaded = seasons.get(contract.seasonId)!;
    const due = dueFrom(loaded, true).filter((payout) => payout.contractId === contract.id);
    return {
      id: contract.id,
      sponsorName: contract.sponsor.name,
      seasonName: contract.season.name,
      tier: contract.sponsor.tier === SponsorTier.MAIN ? "MAIN" as const : "SECONDARY" as const,
      paidEuro: loaded.booked.totals.get(contract.id) ?? BigInt(0),
      goals: sponsorGoals(contract.sponsor.conditions, contract.conditions).map((condition) => {
        const prefix = `${contractKeyPrefix(contract.id)}k${condition.id}:`;
        let paidCount = 0;
        let paidEuro = BigInt(0);
        for (const [key, amount] of loaded.booked.amounts) {
          if (!key.startsWith(prefix)) continue;
          paidCount += 1;
          paidEuro += amount;
        }
        const pending = due.filter((payout) => payout.conditionId === condition.id);
        return {
          condition,
          label: describeSponsorCondition(condition, loaded.leagueCodes),
          progress: sponsorGoalProgress({
            condition,
            paidCount,
            paidEuro,
            dueCount: pending.length,
            dueEuro: pending.reduce((sum, payout) => sum + payout.amountEuro, BigInt(0)),
            currentPosition: currentPosition(condition, organizationId, loaded),
          }),
        };
      }),
    };
  });
}

/** Sponsors of one team for the team finance page. */
export async function getTeamSponsorContracts(organizationId: number) {
  const prisma = getPrismaClient();
  const contracts = await prisma.sponsorContract.findMany({
    where: { organizationId, active: true, sponsor: { active: true }, season: { isCurrent: true } },
    orderBy: [{ sponsor: { tier: "asc" } }, { sponsor: { name: "asc" } }],
    select: { id: true, conditions: true, seasonId: true, season: { select: { name: true } }, sponsor: { select: { name: true, tier: true, conditions: true } } },
  });
  if (contracts.length === 0) return [];
  const seasonIds = [...new Set<number>(contracts.map((contract) => contract.seasonId))];
  const totals = new Map<number, bigint>();
  for (const seasonId of seasonIds) {
    for (const [contractId, amount] of (await bookedSponsorKeys(prisma, seasonId)).totals) totals.set(contractId, amount);
  }
  return contracts.map((contract) => ({
    id: contract.id,
    sponsorName: contract.sponsor.name,
    seasonName: contract.season.name,
    tier: contract.sponsor.tier === SponsorTier.MAIN ? "MAIN" as const : "SECONDARY" as const,
    conditions: sponsorGoals(contract.sponsor.conditions, contract.conditions),
    paidEuro: totals.get(contract.id) ?? BigInt(0),
  }));
}

/** Creates or edits a sponsor with its tier and goals – no team yet. */
export async function saveSponsor(input: {
  sponsorId: number | null;
  name: string;
  tier: "MAIN" | "SECONDARY";
  notes: string | null;
  conditions: SponsorCondition[];
  actorUserId: number;
}) {
  const prisma = getPrismaClient();
  const duplicate = await prisma.sponsor.findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, ...(input.sponsorId ? { id: { not: input.sponsorId } } : {}) }, select: { id: true, active: true } });
  if (duplicate && (duplicate.active || input.sponsorId)) throw new Error("SPONSOR_EXISTS");
  const data = {
    name: input.name,
    tier: input.tier === "MAIN" ? SponsorTier.MAIN : SponsorTier.SECONDARY,
    notes: input.notes,
    conditions: serializeSponsorConditions(input.conditions),
    active: true,
  };
  // A removed sponsor with the same name is brought back instead of failing on the unique name.
  const targetId = input.sponsorId ?? duplicate?.id ?? null;
  const sponsor = targetId
    ? await prisma.sponsor.update({ where: { id: targetId }, data })
    : await prisma.sponsor.create({ data });
  await prisma.systemAuditLog.create({ data: { actorId: input.actorUserId, action: targetId ? "SPONSOR_UPDATED" : "SPONSOR_CREATED", entityType: "Sponsor", entityId: sponsor.id, metadata: { ...data, conditions: data.conditions } } });
  return sponsor;
}

async function contractHasPayments(contractId: number): Promise<boolean> {
  const prisma = getPrismaClient();
  return (await prisma.teamFinanceTransaction.count({ where: { type: FinanceTransactionType.SPONSOR_PAYMENT, logicalKey: { startsWith: contractKeyPrefix(contractId) } } })) > 0;
}

/**
 * Gives the sponsor to a team for a season (one team per sponsor and season), or frees it again (organizationId null).
 * Contracts that already paid money are only deactivated so the ledger stays traceable.
 */
export async function assignSponsor(input: { sponsorId: number; seasonId: number; organizationId: number | null; actorUserId: number }) {
  const prisma = getPrismaClient();
  const [sponsor, season, organization, contracts] = await Promise.all([
    prisma.sponsor.findUnique({ where: { id: input.sponsorId }, select: { id: true, tier: true, conditions: true } }),
    prisma.season.findUnique({ where: { id: input.seasonId }, select: { id: true } }),
    input.organizationId ? prisma.teamOrganization.findUnique({ where: { id: input.organizationId }, select: { id: true, name: true } }) : Promise.resolve(null),
    prisma.sponsorContract.findMany({ where: { sponsorId: input.sponsorId, seasonId: input.seasonId }, select: { id: true, organizationId: true, active: true } }),
  ]);
  if (!sponsor || !season || (input.organizationId && !organization)) throw new Error("SPONSOR_CONTEXT_NOT_FOUND");
  for (const contract of contracts) {
    if (contract.organizationId === input.organizationId) continue;
    if (await contractHasPayments(contract.id)) {
      if (contract.active) await prisma.sponsorContract.update({ where: { id: contract.id }, data: { active: false } });
    } else {
      await prisma.sponsorContract.delete({ where: { id: contract.id } });
    }
  }
  let contractId: number | null = null;
  if (input.organizationId) {
    const existing = contracts.find((contract) => contract.organizationId === input.organizationId);
    const data = { active: true, tier: sponsor.tier };
    const contract = existing
      ? await prisma.sponsorContract.update({ where: { id: existing.id }, data })
      : await prisma.sponsorContract.create({ data: { ...data, sponsorId: sponsor.id, organizationId: input.organizationId, seasonId: input.seasonId, createdByUserId: input.actorUserId } });
    contractId = contract.id;
  }
  await prisma.systemAuditLog.create({ data: { actorId: input.actorUserId, action: input.organizationId ? "SPONSOR_ASSIGNED" : "SPONSOR_UNASSIGNED", entityType: "Sponsor", entityId: sponsor.id, metadata: { seasonId: input.seasonId, organizationId: input.organizationId, contractId } } });
  return { teamName: organization?.name ?? null };
}

/** Removes a sponsor entirely. With paid money it is only hidden so the ledger stays traceable. */
export async function removeSponsor(sponsorId: number, actorUserId: number): Promise<"deleted" | "hidden"> {
  const prisma = getPrismaClient();
  const contracts = await prisma.sponsorContract.findMany({ where: { sponsorId }, select: { id: true } });
  let paid = false;
  for (const contract of contracts) if (await contractHasPayments(contract.id)) paid = true;
  if (paid) {
    await prisma.sponsor.update({ where: { id: sponsorId }, data: { active: false } });
    await prisma.sponsorContract.updateMany({ where: { sponsorId }, data: { active: false } });
  } else {
    await prisma.sponsorContract.deleteMany({ where: { sponsorId } });
    await prisma.sponsor.delete({ where: { id: sponsorId } });
  }
  await prisma.systemAuditLog.create({ data: { actorId: actorUserId, action: paid ? "SPONSOR_HIDDEN" : "SPONSOR_DELETED", entityType: "Sponsor", entityId: sponsorId, metadata: { contracts: contracts.length } } });
  return paid ? "hidden" : "deleted";
}

/** Books every due sponsor payment of the season exactly once (idempotent via the logical key). */
export async function bookSponsorPayouts(input: { seasonId: number; includeSeasonEnd: boolean; actorUserId: number }) {
  return runSerializable(async (transaction) => {
    const due = await buildSponsorPayoutPlan(transaction, input.seasonId, input.includeSeasonEnd);
    if (due.length === 0) return { booked: 0, totalEuro: BigInt(0), skipped: 0 };
    const organizationIds = [...new Set(due.map((payout) => payout.organizationId))];
    const teamRows = await transaction.team.findMany({
      where: { seasonId: input.seasonId, organizationId: { in: organizationIds } },
      orderBy: [{ active: "desc" }, { systemManaged: "asc" }, { id: "asc" }],
      select: { id: true, leagueId: true, seasonId: true, organizationId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } },
    });
    const teamById = new Map(teamRows.map((team) => [team.id, team]));
    const fallbackTeam = new Map<number, (typeof teamRows)[number]>();
    for (const team of teamRows) if (team.organizationId && !fallbackTeam.has(team.organizationId)) fallbackTeam.set(team.organizationId, team);
    const missingTeams = due.filter((payout) => payout.teamId && !teamById.has(payout.teamId)).map((payout) => payout.teamId as number);
    if (missingTeams.length > 0) {
      const extra = await transaction.team.findMany({ where: { id: { in: missingTeams } }, select: { id: true, leagueId: true, seasonId: true, organizationId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } } });
      for (const team of extra) teamById.set(team.id, team);
    }
    const accounts = new Map<string, { accountId: number; ruleSetId: number }>();
    let booked = 0;
    let skipped = 0;
    let totalEuro = BigInt(0);
    for (const payout of due) {
      const teamRow = (payout.teamId ? teamById.get(payout.teamId) : undefined) ?? fallbackTeam.get(payout.organizationId);
      if (!teamRow || teamRow.organizationId !== payout.organizationId) {
        skipped += 1;
        continue;
      }
      const team = toFinanceTeamIdentity(teamRow);
      const cacheKey = `${team.leagueId}:${team.organization.id}`;
      let target = accounts.get(cacheKey);
      if (!target) {
        const ruleSet = await ensureFinanceRuleSet(transaction, team.leagueId, input.seasonId, input.actorUserId);
        const account = await ensureFinanceAccount(transaction, team, ruleSet.id, persistedRules(ruleSet).defaultStartBalanceEuro);
        target = { accountId: account.id, ruleSetId: ruleSet.id };
        accounts.set(cacheKey, target);
      }
      await appendLedgerEntry(transaction, {
        accountId: target.accountId,
        teamId: team.id,
        leagueId: team.leagueId,
        seasonId: input.seasonId,
        raceId: payout.raceId,
        driverId: payout.driverId,
        ruleSetId: target.ruleSetId,
        actorUserId: input.actorUserId,
        amountEuro: payout.amountEuro,
        type: FinanceTransactionType.SPONSOR_PAYMENT,
        source: FinanceTransactionSource.AUTOMATIC,
        description: payout.description.slice(0, 500),
        logicalKey: payout.key,
        sourceKey: payout.key,
        metadata: { contractId: payout.contractId, conditionId: payout.conditionId, seasonEnd: payout.seasonEnd },
      });
      booked += 1;
      totalEuro += payout.amountEuro;
    }
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "SPONSOR_PAYOUTS_BOOKED", entityType: "Season", entityId: input.seasonId, metadata: { booked, skipped, totalEuro: totalEuro.toString(), includeSeasonEnd: input.includeSeasonEnd } },
    });
    return { booked, totalEuro, skipped };
  });
}
