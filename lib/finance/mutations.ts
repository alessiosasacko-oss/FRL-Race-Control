import "server-only";

import { randomUUID } from "node:crypto";
import {
  DiscordChannelPurpose,
  FinanceTransactionSource,
  FinanceTransactionType,
  ResultSession,
  type Prisma,
} from "@/generated/prisma/client";
import { getDiscordChannelCatalogState } from "@/lib/discord/channels";
import {
  appendLedgerEntry,
  ensureFinanceAccount,
  ensureFinanceRuleSet,
  persistedRules,
  runSerializable,
  toFinanceTeamIdentity,
} from "./ledger";
import { reconcilePublishedResultFinance } from "./automation";
import { serializePositionRules, serializeThresholdRules, serializeViolationFines } from "./rules";
import { markRaceFinanceDirty } from "./reconciliation";
import type { TeamTransferKind } from "./schemas";

export async function setTeamStartBalance(input: {
  organizationId: number;
  leagueId: number;
  seasonId: number;
  amountEuro: bigint;
  description: string;
  actorUserId: number;
}) {
  return runSerializable(async (transaction) => {
    const teamRow = await transaction.team.findFirst({
      where: { organizationId: input.organizationId, leagueId: input.leagueId, seasonId: input.seasonId },
      orderBy: { id: "asc" },
      select: { id: true, leagueId: true, seasonId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } },
    });
    if (!teamRow) throw new Error("TEAM_NOT_FOUND");
    const team = toFinanceTeamIdentity(teamRow);
    const ruleSet = await ensureFinanceRuleSet(transaction, input.leagueId, input.seasonId, input.actorUserId);
    const account = await ensureFinanceAccount(transaction, team, ruleSet.id, persistedRules(ruleSet).defaultStartBalanceEuro);
    const startEntries = await transaction.teamFinanceTransaction.findMany({
      where: { accountId: account.id, type: FinanceTransactionType.START_BALANCE },
      select: { amountEuro: true },
    });
    const currentStart = startEntries.reduce((total, entry) => total + entry.amountEuro, BigInt(0));
    const delta = input.amountEuro - currentStart;
    if (delta === BigInt(0)) return { changed: false, accountId: account.id };
    const ledgerEntry = await appendLedgerEntry(transaction, {
      accountId: account.id,
      teamId: team.id,
      leagueId: input.leagueId,
      seasonId: input.seasonId,
      ruleSetId: ruleSet.id,
      actorUserId: input.actorUserId,
      amountEuro: delta,
      type: FinanceTransactionType.START_BALANCE,
      source: FinanceTransactionSource.MANUAL,
      description: input.description,
      logicalKey: `start:organization:${team.organization.id}`,
      sourceKey: `manual:start:${randomUUID()}`,
      metadata: { organizationId: team.organization.id, sourceTeamId: team.id, previousStartEuro: currentStart.toString(), configuredStartEuro: input.amountEuro.toString() },
    });
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "FINANCE_START_BALANCE_CHANGED", entityType: "TeamFinanceTransaction", entityId: ledgerEntry.id, metadata: { organizationId: team.organization.id, teamId: team.id, previousStartEuro: currentStart.toString(), configuredStartEuro: input.amountEuro.toString() } },
    });
    return { changed: true, accountId: account.id };
  });
}

export async function createManualFinanceTransaction(input: {
  organizationId: number;
  leagueId: number;
  seasonId: number;
  raceId: number | null;
  driverId: number | null;
  amountEuro: bigint;
  type: FinanceTransactionType;
  description: string;
  actorUserId: number;
}) {
  return runSerializable(async (transaction) => {
    const teamRow = await transaction.team.findFirst({
      where: { organizationId: input.organizationId, leagueId: input.leagueId, seasonId: input.seasonId },
      orderBy: { id: "asc" },
      select: { id: true, leagueId: true, seasonId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } },
    });
    if (!teamRow) throw new Error("TEAM_NOT_FOUND");
    const team = toFinanceTeamIdentity(teamRow);
    if (input.raceId) {
      const race = await transaction.race.findFirst({ where: { id: input.raceId, seasonId: input.seasonId }, select: { id: true } });
      if (!race) throw new Error("RACE_NOT_FOUND");
    }
    if (input.driverId) {
      const driver = await transaction.driver.findFirst({ where: { id: input.driverId, leagueId: input.leagueId }, select: { id: true } });
      if (!driver) throw new Error("DRIVER_NOT_FOUND");
    }
    const ruleSet = await ensureFinanceRuleSet(transaction, input.leagueId, input.seasonId, input.actorUserId);
    const account = await ensureFinanceAccount(transaction, team, ruleSet.id, persistedRules(ruleSet).defaultStartBalanceEuro);
    const forcedExpense = input.type === FinanceTransactionType.RULE_VIOLATION_FINE || input.type === FinanceTransactionType.DRIVER_TRANSFER;
    const amountEuro = forcedExpense ? -abs(input.amountEuro) : input.amountEuro;
    const ledgerEntry = await appendLedgerEntry(transaction, {
      accountId: account.id,
      teamId: team.id,
      leagueId: input.leagueId,
      seasonId: input.seasonId,
      raceId: input.raceId,
      driverId: input.driverId,
      ruleSetId: ruleSet.id,
      actorUserId: input.actorUserId,
      amountEuro,
      type: input.type,
      source: FinanceTransactionSource.MANUAL,
      description: input.description,
      sourceKey: `manual:${randomUUID()}`,
      metadata: { requestedAmountEuro: input.amountEuro.toString() },
    });
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "FINANCE_MANUAL_TRANSACTION_CREATED", entityType: "TeamFinanceTransaction", entityId: ledgerEntry.id, metadata: { organizationId: team.organization.id, teamId: team.id, type: input.type, amountEuro: amountEuro.toString(), raceId: input.raceId, driverId: input.driverId } },
    });
    return { transactionId: ledgerEntry.id, amountEuro };
  });
}

const teamTransferLabels: Record<TeamTransferKind, string> = {
  PURCHASE: "Fahrerkauf",
  RELEASE_FEE: "Ablöse",
  TERMINATION: "Vertragsauflösung",
  OTHER: "Transfergebühr",
};

/**
 * Transfer between teams: the paying team is charged, an optional receiving team gets the same amount.
 * Fahrerkauf (Marktwert), Ablöse, Vertragsauflösung or another transfer fee.
 */
export async function bookTeamTransfer(input: {
  kind: TeamTransferKind;
  /** Preferred league for the booking; defaults to the driver's league. */
  leagueId: number | null;
  seasonId: number;
  payerOrganizationId: number;
  receiverOrganizationId: number | null;
  driverId: number | null;
  amountEuro: bigint;
  note: string;
  actorUserId: number;
}) {
  if (input.receiverOrganizationId === input.payerOrganizationId) throw new Error("TRANSFER_SAME_TEAM");
  if (input.kind === "RELEASE_FEE" && !input.receiverOrganizationId) throw new Error("TRANSFER_RECEIVER_REQUIRED");
  return runSerializable(async (transaction) => {
    const driver = input.driverId ? await transaction.driver.findUnique({ where: { id: input.driverId }, select: { id: true, name: true, leagueId: true } }) : null;
    if (input.driverId && !driver) throw new Error("DRIVER_NOT_FOUND");
    const preferredLeagueId = driver?.leagueId ?? input.leagueId;
    const organizationIds = [input.payerOrganizationId, ...(input.receiverOrganizationId ? [input.receiverOrganizationId] : [])];
    const teams = await transaction.team.findMany({
      where: { seasonId: input.seasonId, organizationId: { in: organizationIds } },
      orderBy: [{ active: "desc" }, { systemManaged: "asc" }, { id: "asc" }],
      select: { id: true, leagueId: true, seasonId: true, organizationId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } },
    });
    // Prefer the team of the selected league, otherwise any team of the organization in this season.
    const teamFor = (organizationId: number) => teams.find((team) => team.organizationId === organizationId && team.leagueId === preferredLeagueId)
      ?? teams.find((team) => team.organizationId === organizationId);
    const payerRow = teamFor(input.payerOrganizationId);
    const receiverRow = input.receiverOrganizationId ? teamFor(input.receiverOrganizationId) : undefined;
    if (!payerRow || (input.receiverOrganizationId && !receiverRow)) throw new Error("TEAM_NOT_FOUND");
    const payer = toFinanceTeamIdentity(payerRow);
    const receiver = receiverRow ? toFinanceTeamIdentity(receiverRow) : null;
    const amount = abs(input.amountEuro);
    const type = input.kind === "TERMINATION" ? FinanceTransactionType.CONTRACT_TERMINATION : FinanceTransactionType.DRIVER_TRANSFER;
    const label = teamTransferLabels[input.kind];
    const transferKey = `transfer:${randomUUID()}`;
    const driverText = driver ? ` · ${driver.name}` : "";
    const noteText = input.note ? ` · ${input.note}` : "";
    const book = async (team: NonNullable<typeof receiver>, amountEuro: bigint, description: string, side: "payer" | "receiver") => {
      const ruleSet = await ensureFinanceRuleSet(transaction, team.leagueId, input.seasonId, input.actorUserId);
      const account = await ensureFinanceAccount(transaction, team, ruleSet.id, persistedRules(ruleSet).defaultStartBalanceEuro);
      return appendLedgerEntry(transaction, {
        accountId: account.id,
        teamId: team.id,
        leagueId: team.leagueId,
        seasonId: input.seasonId,
        driverId: driver?.id ?? null,
        ruleSetId: ruleSet.id,
        actorUserId: input.actorUserId,
        amountEuro,
        type,
        source: FinanceTransactionSource.MANUAL,
        description: description.slice(0, 500),
        logicalKey: transferKey,
        sourceKey: `${transferKey}:${side}`,
        metadata: { kind: input.kind, payerOrganizationId: payer.organization.id, receiverOrganizationId: receiver?.organization.id ?? null, amountEuro: amount.toString(), note: input.note },
      });
    };
    const payerEntry = await book(payer, -amount, `${label}${receiver ? ` an ${receiver.organization.name}` : ""}${driverText}${noteText}`, "payer");
    const receiverEntry = receiver ? await book(receiver, amount, `${label} von ${payer.organization.name}${driverText}${noteText}`, "receiver") : null;
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "FINANCE_TEAM_TRANSFER_BOOKED", entityType: "TeamFinanceTransaction", entityId: payerEntry.id, metadata: { kind: input.kind, transferKey, amountEuro: amount.toString(), payerOrganizationId: payer.organization.id, receiverOrganizationId: receiver?.organization.id ?? null, receiverTransactionId: receiverEntry?.id ?? null, driverId: driver?.id ?? null } },
    });
    return { payer: payer.organization.name, receiver: receiver?.organization.name ?? null, amountEuro: amount, label };
  });
}

export async function bookDriverTransfer(input: {
  teamId: number;
  driverId: number;
  leagueId: number;
  seasonId: number;
  marketValueEuro: bigint;
  transferSourceKey: string;
  description: string;
  actorUserId?: number | null;
}) {
  if (!/^transfer:[a-z0-9:_-]{1,160}$/i.test(input.transferSourceKey)) throw new Error("INVALID_TRANSFER_SOURCE_KEY");
  return runSerializable(async (transaction) => {
    const existing = await transaction.teamFinanceTransaction.findUnique({ where: { sourceKey: input.transferSourceKey } });
    if (existing) return { transactionId: existing.id, changed: false };
    const teamRow = await transaction.team.findFirst({ where: { id: input.teamId, leagueId: input.leagueId, seasonId: input.seasonId }, select: { id: true, leagueId: true, seasonId: true, organization: { select: { id: true, name: true, shortName: true, color: true, logoUrl: true } } } });
    const driver = await transaction.driver.findUnique({ where: { id: input.driverId }, select: { id: true } });
    if (!teamRow || !driver) throw new Error("TRANSFER_CONTEXT_NOT_FOUND");
    const team = toFinanceTeamIdentity(teamRow);
    const ruleSet = await ensureFinanceRuleSet(transaction, input.leagueId, input.seasonId, input.actorUserId);
    const account = await ensureFinanceAccount(transaction, team, ruleSet.id, persistedRules(ruleSet).defaultStartBalanceEuro);
    const entry = await appendLedgerEntry(transaction, {
      accountId: account.id,
      teamId: team.id,
      leagueId: input.leagueId,
      seasonId: input.seasonId,
      driverId: input.driverId,
      ruleSetId: ruleSet.id,
      actorUserId: input.actorUserId,
      amountEuro: -abs(input.marketValueEuro),
      type: FinanceTransactionType.DRIVER_TRANSFER,
      source: input.actorUserId ? FinanceTransactionSource.MANUAL : FinanceTransactionSource.AUTOMATIC,
      description: input.description,
      logicalKey: input.transferSourceKey,
      sourceKey: input.transferSourceKey,
      metadata: { marketValueEuro: abs(input.marketValueEuro).toString() },
    });
    return { transactionId: entry.id, changed: true };
  });
}

export async function createFinanceRuleVersion(input: {
  leagueId: number;
  seasonId: number;
  /** Übernimmt das Regelwerk für alle Ligen, die an dieser Saison teilnehmen. */
  applyToAllLeagues?: boolean;
  actorUserId: number;
  defaultStartBalanceEuro: bigint;
  participationFeeBps: number;
  superLicensePerPointEuro: bigint;
  poleRewardEuro: bigint;
  fastestLapRewardEuro: bigint;
  fastestLapMaxPosition: number;
  dnfFeeEuro: bigint;
  dsqFeeEuro: bigint;
  pitRetirementFeeEuro: bigint;
  frontWingDamageFeeEuro: bigint;
  underfloorDamageFeeEuro: bigint;
  sidepodDamageFeeEuro: bigint;
  rearWingDamageFeeEuro: bigint;
  positionRewards: bigint[];
  penaltyPointThresholds: Array<{ points: number; amountEuro: bigint }>;
  teamChampionshipRewards: bigint[];
  ruleViolationFines: Array<{ label: string; amountEuro: bigint }>;
}) {
  return runSerializable(async (transaction) => {
    const season = await transaction.season.findFirst({
      where: { id: input.seasonId, participatingLeagues: { some: { id: input.leagueId } } },
      select: { id: true, participatingLeagues: { select: { id: true } } },
    });
    if (!season) throw new Error("SEASON_LEAGUE_MISMATCH");
    const leagueIds = input.applyToAllLeagues
      ? [...new Set([input.leagueId, ...season.participatingLeagues.map((league) => league.id)])]
      : [input.leagueId];
    const sortedThresholds = [...input.penaltyPointThresholds].sort((left, right) => left.points - right.points);
    const created = [];
    for (const leagueId of leagueIds) {
      const previous = await transaction.financeRuleSet.findFirst({ where: { leagueId, seasonId: input.seasonId }, orderBy: { version: "desc" }, select: { version: true } });
      await transaction.financeRuleSet.updateMany({ where: { leagueId, seasonId: input.seasonId, active: true }, data: { active: false } });
      const ruleSet = await transaction.financeRuleSet.create({
        data: {
          leagueId,
          seasonId: input.seasonId,
          version: (previous?.version ?? 0) + 1,
          active: true,
          defaultStartBalanceEuro: input.defaultStartBalanceEuro,
          participationFeeBps: input.participationFeeBps,
          superLicensePerPointEuro: input.superLicensePerPointEuro,
          poleRewardEuro: input.poleRewardEuro,
          fastestLapRewardEuro: input.fastestLapRewardEuro,
          fastestLapMaxPosition: input.fastestLapMaxPosition,
          dnfFeeEuro: input.dnfFeeEuro,
          dsqFeeEuro: input.dsqFeeEuro,
          pitRetirementFeeEuro: input.pitRetirementFeeEuro,
          frontWingDamageFeeEuro: input.frontWingDamageFeeEuro,
          underfloorDamageFeeEuro: input.underfloorDamageFeeEuro,
          sidepodDamageFeeEuro: input.sidepodDamageFeeEuro,
          rearWingDamageFeeEuro: input.rearWingDamageFeeEuro,
          positionRewards: serializePositionRules(input.positionRewards.map((amountEuro, index) => ({ position: index + 1, amountEuro }))),
          penaltyPointThresholds: serializeThresholdRules(sortedThresholds),
          teamChampionshipRewards: serializePositionRules(input.teamChampionshipRewards.map((amountEuro, index) => ({ position: index + 1, amountEuro }))),
          ruleViolationFines: serializeViolationFines(input.ruleViolationFines),
          createdByUserId: input.actorUserId,
        },
      });
      await transaction.systemAuditLog.create({
        data: { actorId: input.actorUserId, action: "FINANCE_RULE_VERSION_CREATED", entityType: "FinanceRuleSet", entityId: ruleSet.id, metadata: { leagueId, seasonId: input.seasonId, version: ruleSet.version, appliedToAllLeagues: Boolean(input.applyToAllLeagues) } },
      });
      created.push(ruleSet);
    }
    return created;
  });
}

export async function saveResultFinanceDamage(input: {
  raceResultId: number;
  frontWingDamage: boolean;
  underfloorDamage: boolean;
  sidepodDamage: boolean;
  rearWingDamage: boolean;
  actorUserId: number;
}) {
  const context = await runSerializable(async (transaction) => {
    const result = await transaction.raceResult.findUnique({
      where: { id: input.raceResultId },
      select: { id: true, resultSession: { select: { raceId: true, leagueId: true, session: true } }, financeDetail: true },
    });
    if (!result || result.resultSession.session !== ResultSession.RACE) throw new Error("RACE_RESULT_NOT_FOUND");
    const previous = result.financeDetail;
    const detail = await transaction.raceResultFinanceDetail.upsert({
      where: { raceResultId: result.id },
      update: { ...damageFields(input), updatedByUserId: input.actorUserId },
      create: { raceResultId: result.id, ...damageFields(input), updatedByUserId: input.actorUserId },
    });
    await markRaceFinanceDirty(transaction, result.resultSession.raceId, result.resultSession.leagueId);
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "FINANCE_DAMAGE_UPDATED", entityType: "RaceResultFinanceDetail", entityId: detail.id, metadata: { raceResultId: result.id, previous: previous ? damageFields(previous) : null, current: damageFields(detail) } as Prisma.InputJsonValue },
    });
    return { raceId: result.resultSession.raceId, leagueId: result.resultSession.leagueId };
  });
  await reconcilePublishedResultFinance(context.raceId, context.leagueId);
  return context;
}

export async function saveFinancePublishSetting(input: {
  leagueId: number;
  guildSettingsId: number;
  enabled: boolean;
  autoReconcile: boolean;
  autoPublish: boolean;
  channelId: string;
  pingRoleId: string | null;
  messageTemplate: string;
  showBalances: boolean;
  showDelta: boolean;
  actorUserId: number;
}) {
  const { getPrismaClient } = await import("@/lib/db/prisma");
  const prisma = getPrismaClient();
  const guild = await prisma.discordGuildSettings.findUnique({
    where: { id: input.guildSettingsId },
    select: { id: true, guildId: true, roleMappings: { where: { enabled: true }, select: { discordRoleId: true, discordRoleName: true } } },
  });
  if (!guild) throw new Error("DISCORD_GUILD_NOT_FOUND");
  const channelState = await getDiscordChannelCatalogState(guild.guildId);
  const channel = channelState.catalog?.channels.find((candidate) => candidate.id === input.channelId && candidate.selectable);
  if (!channel) throw new Error("DISCORD_CHANNEL_INVALID");
  const role = input.pingRoleId ? guild.roleMappings.find((candidate) => candidate.discordRoleId === input.pingRoleId) : null;
  if (input.pingRoleId && !role) throw new Error("DISCORD_ROLE_INVALID");
  return runSerializable(async (transaction) => {
    const setting = await transaction.financePublishSetting.upsert({
      where: { leagueId: input.leagueId },
      update: {
        guildSettingsId: guild.id,
        enabled: input.enabled,
        autoReconcile: input.autoReconcile,
        autoPublish: input.autoPublish,
        channelId: channel.id,
        channelName: channel.name,
        pingRoleId: role?.discordRoleId ?? null,
        pingRoleName: role?.discordRoleName ?? null,
        messageTemplate: input.messageTemplate,
        showBalances: input.showBalances,
        showDelta: input.showDelta,
      },
      create: {
        leagueId: input.leagueId,
        guildSettingsId: guild.id,
        enabled: input.enabled,
        autoReconcile: input.autoReconcile,
        autoPublish: input.autoPublish,
        channelId: channel.id,
        channelName: channel.name,
        pingRoleId: role?.discordRoleId ?? null,
        pingRoleName: role?.discordRoleName ?? null,
        messageTemplate: input.messageTemplate,
        showBalances: input.showBalances,
        showDelta: input.showDelta,
      },
    });
    await transaction.discordChannelMapping.upsert({
      where: { guildSettingsId_scopeKey_purpose: { guildSettingsId: guild.id, scopeKey: `LEAGUE:${input.leagueId}`, purpose: DiscordChannelPurpose.FINANCE_STANDINGS } },
      update: { leagueId: input.leagueId, channelId: channel.id, channelName: channel.name, enabled: input.enabled },
      create: { guildSettingsId: guild.id, leagueId: input.leagueId, scopeKey: `LEAGUE:${input.leagueId}`, purpose: DiscordChannelPurpose.FINANCE_STANDINGS, channelId: channel.id, channelName: channel.name, enabled: input.enabled },
    });
    await transaction.systemAuditLog.create({
      data: { actorId: input.actorUserId, action: "FINANCE_DISCORD_SETTINGS_UPDATED", entityType: "FinancePublishSetting", entityId: setting.id, metadata: { leagueId: input.leagueId, enabled: input.enabled, autoReconcile: input.autoReconcile, autoPublish: input.autoPublish, channelId: channel.id, pingRoleId: role?.discordRoleId ?? null } },
    });
    return setting;
  });
}

function damageFields(value: { frontWingDamage: boolean; underfloorDamage: boolean; sidepodDamage: boolean; rearWingDamage: boolean }) {
  return {
    frontWingDamage: value.frontWingDamage,
    underfloorDamage: value.underfloorDamage,
    sidepodDamage: value.sidepodDamage,
    rearWingDamage: value.rearWingDamage,
  };
}

function abs(value: bigint): bigint {
  return value < BigInt(0) ? -value : value;
}
