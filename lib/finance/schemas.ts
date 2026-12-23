import { z } from "zod";
import { FinanceTransactionType } from "@/domain";

const entityId = z.coerce.number().int().positive();
const euroAmount = z.preprocess(
  (value) => typeof value === "string" ? value.replace(/[.\s€]/g, "").replace(",", ".") : value,
  z.coerce.number().int().safe(),
);
const nonNegativeEuro = euroAmount.refine((value) => value >= 0, "Der Betrag darf nicht negativ sein.");

export const financeSelectionSchema = z.object({
  leagueId: entityId,
  seasonId: entityId,
});

export const startBalanceSchema = financeSelectionSchema.extend({
  organizationId: entityId,
  amountEuro: euroAmount,
  description: z.string().trim().min(3).max(500),
});

export const manualFinanceTransactionSchema = financeSelectionSchema.extend({
  organizationId: entityId,
  amountEuro: euroAmount.refine((value) => value !== 0, "Der Betrag darf nicht 0 sein."),
  type: z.enum([
    FinanceTransactionType.ManualAdjustment,
    FinanceTransactionType.RuleViolationFine,
    FinanceTransactionType.DriverTransfer,
  ]),
  description: z.string().trim().min(3).max(500),
  raceId: z.preprocess((value) => value === "" || value === null ? null : value, entityId.nullable()),
  driverId: z.preprocess((value) => value === "" || value === null ? null : value, entityId.nullable()),
});

export const FINANCE_RULE_MESSAGES = {
  positionMin: "Mindestens eine Rennplatzierung braucht eine Prämie.",
  teamMin: "Mindestens eine Team-WM-Platzierung braucht eine Prämie.",
  ppMin: "PP-Grenzen müssen mindestens 1 sein.",
  ppUnique: "Jede PP-Grenze darf nur einmal vorkommen.",
  fineLabel: "Jeder Regelverstoß braucht eine Bezeichnung.",
} as const;

export const TEAM_TRANSFER_KINDS = ["PURCHASE", "RELEASE_FEE", "TERMINATION", "OTHER"] as const;
export type TeamTransferKind = (typeof TEAM_TRANSFER_KINDS)[number];

const optionalId = z.preprocess((value) => value === "" || value === null || value === undefined ? null : value, entityId.nullable());

export const teamTransferSchema = z.object({
  seasonId: entityId,
  leagueId: optionalId,
  kind: z.enum(TEAM_TRANSFER_KINDS),
  payerOrganizationId: entityId,
  receiverOrganizationId: optionalId,
  driverId: optionalId,
  amountEuro: nonNegativeEuro.refine((value) => value > 0, "Der Betrag muss größer als 0 sein."),
  note: z.string().trim().max(300).default(""),
}).refine((value) => value.kind !== "RELEASE_FEE" || value.receiverOrganizationId !== null, { message: "Bei einer Ablöse muss das empfangende Team gewählt werden.", path: ["receiverOrganizationId"] })
  .refine((value) => value.receiverOrganizationId !== value.payerOrganizationId, { message: "Zahlendes und empfangendes Team müssen verschieden sein.", path: ["receiverOrganizationId"] });

export const TRANSFER_MESSAGES = [
  "Der Betrag muss größer als 0 sein.",
  "Bei einer Ablöse muss das empfangende Team gewählt werden.",
  "Zahlendes und empfangendes Team müssen verschieden sein.",
] as const;

export const SPONSOR_DEAL_MESSAGES = {
  name: "Bitte einen Sponsornamen eingeben (mind. 2 Zeichen).",
  goals: "Füge ein Saisonziel oder mindestens eine Prämie hinzu.",
  target: "Beim Saisonziel bitte die Zahl, den Platz und Budget/Verlust prüfen.",
  amount: "Beträge bitte in Millionen eingeben, z. B. 30 oder 2,5.",
  position: "Der Platz muss zwischen 1 und 99 liegen.",
} as const;

export const sponsorSchema = z.object({
  sponsorId: optionalId,
  name: z.string().trim().min(2, SPONSOR_DEAL_MESSAGES.name).max(120),
  tier: z.enum(["MAIN", "SECONDARY"]),
  notes: z.preprocess((value) => typeof value === "string" && value.trim() === "" ? null : value, z.string().trim().max(500).nullable().default(null)),
  goals: z.array(z.object({
    id: z.string().regex(/^[a-z0-9]{1,16}$/i),
    kind: z.enum(["BASE", "RACE_FINISH", "POLE", "FASTEST_LAP", "DRIVER_CHAMPIONSHIP", "TEAM_CHAMPIONSHIP", "GLOBAL_TEAM_CHAMPIONSHIP"]),
    amountMillions: z.string().trim().min(1, SPONSOR_DEAL_MESSAGES.amount),
    maxPosition: z.preprocess((value) => value === "" || value === null || value === undefined ? null : value, z.coerce.number().int().min(1, SPONSOR_DEAL_MESSAGES.position).max(99, SPONSOR_DEAL_MESSAGES.position).nullable()),
    leagueId: optionalId,
  })).max(30),
});

const optionalPositiveInt = z.preprocess((value) => value === "" || value === null || value === undefined ? null : value, z.coerce.number().int().min(1, SPONSOR_DEAL_MESSAGES.target).max(100_000, SPONSOR_DEAL_MESSAGES.target).nullable());

export const sponsorTargetSchema = z.object({
  kind: z.enum(["", "TCWM_POSITION", "TCWM_POINTS", "TCWM_AHEAD_OF", "TOP_FINISHES", "TOP_FINISHES_ONE_LEAGUE", "PODIUMS_IN_LEAGUES", "DOUBLE_WINS", "WIN_FROM_BEHIND", "KWM_TITLES", "FWM_TITLES", "FWM_AND_KWM_TITLES", "KWM_TOP_EVERY", "KWM_POINTS_EVERY", "NO_SPONSOR_LOSSES", "MANUAL"]).default(""),
  count: optionalPositiveInt,
  position: optionalPositiveInt,
  leagues: optionalPositiveInt,
  rival: z.string().trim().max(120).default(""),
  text: z.string().trim().max(200).default(""),
  budgetMillions: z.string().trim().default(""),
  penaltyMillions: z.string().trim().default(""),
});

export const sponsorAssignSchema = z.object({
  sponsorId: entityId,
  seasonId: entityId,
  organizationId: optionalId,
});

export const sponsorPayoutSchema = z.object({
  seasonId: entityId,
  includeSeasonEnd: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});

export const financeRuleSchema = financeSelectionSchema.extend({
  defaultStartBalanceEuro: nonNegativeEuro,
  participationFeeBps: z.coerce.number().int().min(0).max(10_000),
  superLicensePerPointEuro: nonNegativeEuro,
  poleRewardEuro: nonNegativeEuro,
  fastestLapRewardEuro: nonNegativeEuro,
  dnfFeeEuro: nonNegativeEuro,
  dsqFeeEuro: nonNegativeEuro,
  pitRetirementFeeEuro: nonNegativeEuro,
  frontWingDamageFeeEuro: nonNegativeEuro,
  underfloorDamageFeeEuro: nonNegativeEuro,
  sidepodDamageFeeEuro: nonNegativeEuro,
  rearWingDamageFeeEuro: nonNegativeEuro,
  positionRewards: z.array(nonNegativeEuro).min(1, FINANCE_RULE_MESSAGES.positionMin).max(40),
  teamChampionshipRewards: z.array(nonNegativeEuro).min(1, FINANCE_RULE_MESSAGES.teamMin).max(40),
  fastestLapMaxPosition: z.coerce.number().int().min(0).max(99),
  penaltyPointThresholds: z.array(z.object({
    points: z.coerce.number().int().min(1, FINANCE_RULE_MESSAGES.ppMin).max(999),
    amountEuro: nonNegativeEuro,
  })).max(10)
    .refine((rows) => new Set(rows.map((row) => row.points)).size === rows.length, FINANCE_RULE_MESSAGES.ppUnique),
  ruleViolationFines: z.array(z.object({
    label: z.string().trim().min(2, FINANCE_RULE_MESSAGES.fineLabel).max(120),
    amountEuro: nonNegativeEuro,
  })).max(60),
  applyToAllLeagues: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});

export const raceFinanceSchema = z.object({
  raceId: entityId,
  leagueId: entityId,
  useCurrentRules: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});

export const seasonFinanceSchema = financeSelectionSchema.extend({
  useCurrentRules: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});

export const financeDamageSchema = z.object({
  raceResultId: entityId,
  frontWingDamage: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  underfloorDamage: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  sidepodDamage: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  rearWingDamage: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});

export const financePublishSettingSchema = z.object({
  leagueId: entityId,
  guildSettingsId: entityId,
  enabled: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  autoReconcile: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  autoPublish: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  channelId: z.string().regex(/^\d{17,20}$/),
  pingRoleId: z.preprocess((value) => value === "" || value === null ? null : value, z.string().regex(/^\d{17,20}$/).nullable()),
  messageTemplate: z.string().trim().min(1).max(1000)
    .refine((value) => !/@everyone|@here|<@/i.test(value), "Direkte Discord-Erwähnungen sind nur über den Rollen-Selector erlaubt."),
  showBalances: z.preprocess((value) => value === "on" || value === true, z.boolean()),
  showDelta: z.preprocess((value) => value === "on" || value === true, z.boolean()),
});
