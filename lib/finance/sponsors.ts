// Pure sponsor logic (no database): condition catalogue, parsing and the payout plan.
// The server module loads results/standings and books what this plan says is due.

export const SPONSOR_CONDITION_KINDS = [
  "BASE",
  "RACE_FINISH",
  "POLE",
  "FASTEST_LAP",
  "DRIVER_CHAMPIONSHIP",
  "TEAM_CHAMPIONSHIP",
  "GLOBAL_TEAM_CHAMPIONSHIP",
] as const;

export type SponsorConditionKind = (typeof SPONSOR_CONDITION_KINDS)[number];

export type SponsorCondition = {
  /** Stable id: keeps already-paid money linked even if the list is reordered or edited. */
  id: string;
  kind: SponsorConditionKind;
  amountEuro: bigint;
  /** Best/required placement for position based conditions (1 = Sieg/Titel, 3 = Podium …). */
  maxPosition: number | null;
  /** Only count this league; null = every league of the team. */
  leagueId: number | null;
};

export const sponsorConditionInfo: Record<SponsorConditionKind, { label: string; hint: string; needsPosition: boolean; perLeague: boolean; seasonEnd: boolean }> = {
  BASE: { label: "Grundbetrag", hint: "Einmal pro Saison, sobald der Vertrag steht.", needsPosition: false, perLeague: false, seasonEnd: false },
  RACE_FINISH: { label: "Rennergebnis", hint: "Pro Fahrer und Rennen bis zum gewählten Platz (1 = Rennsieg, 3 = Podium).", needsPosition: true, perLeague: true, seasonEnd: false },
  POLE: { label: "Pole Position", hint: "Pro Pole Position eines Teamfahrers.", needsPosition: false, perLeague: true, seasonEnd: false },
  FASTEST_LAP: { label: "Schnellste Runde", hint: "Pro schnellster Rennrunde eines Teamfahrers.", needsPosition: false, perLeague: true, seasonEnd: false },
  DRIVER_CHAMPIONSHIP: { label: "Fahrer-WM", hint: "Saisonende: pro Teamfahrer, der in der Fahrer-WM bis zum gewählten Platz landet.", needsPosition: true, perLeague: true, seasonEnd: true },
  TEAM_CHAMPIONSHIP: { label: "Team-WM der Liga", hint: "Saisonende: pro Liga, in der das Team bis zum gewählten Platz landet.", needsPosition: true, perLeague: true, seasonEnd: true },
  GLOBAL_TEAM_CHAMPIONSHIP: { label: "Gesamt-TCWM", hint: "Saisonende: wenn das Team in der Gesamt-Teamchef-WM bis zum gewählten Platz landet.", needsPosition: true, perLeague: false, seasonEnd: true },
};

export function isSponsorConditionKind(value: unknown): value is SponsorConditionKind {
  return typeof value === "string" && (SPONSOR_CONDITION_KINDS as readonly string[]).includes(value);
}

export function describeSponsorCondition(condition: SponsorCondition, leagueCodes: ReadonlyMap<number, string> = new Map()): string {
  const info = sponsorConditionInfo[condition.kind];
  const league = condition.leagueId ? ` · nur FRL ${leagueCodes.get(condition.leagueId) ?? condition.leagueId}` : "";
  if (!info.needsPosition) return `${info.label}${league}`;
  const position = condition.maxPosition ?? 1;
  if (condition.kind === "RACE_FINISH") {
    const text = position === 1 ? "Rennsieg" : position === 3 ? "Podium (Top 3)" : `Rennergebnis Top ${position}`;
    return `${text}${league}`;
  }
  const placement = position === 1 ? "Titel (P1)" : `Top ${position}`;
  return `${info.label} · ${placement}${league}`;
}

export type StoredSponsorCondition = { id: string; kind: SponsorConditionKind; amountEuro: string; maxPosition: number | null; leagueId: number | null };

export function serializeSponsorConditions(conditions: readonly SponsorCondition[]): StoredSponsorCondition[] {
  return conditions.map((condition) => ({ id: condition.id, kind: condition.kind, amountEuro: condition.amountEuro.toString(), maxPosition: condition.maxPosition, leagueId: condition.leagueId }));
}

export function parseSponsorConditions(value: unknown): SponsorCondition[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    if (!isSponsorConditionKind(raw.kind)) return [];
    let amountEuro: bigint;
    try {
      amountEuro = BigInt(raw.amountEuro as string | number);
    } catch {
      return [];
    }
    if (amountEuro < BigInt(0)) return [];
    const info = sponsorConditionInfo[raw.kind];
    const position = Number(raw.maxPosition);
    const league = Number(raw.leagueId);
    let id = typeof raw.id === "string" && /^[a-z0-9]{1,16}$/i.test(raw.id) ? raw.id : `i${index}`;
    while (seen.has(id)) id = `${id}x`;
    seen.add(id);
    return [{
      id,
      kind: raw.kind,
      amountEuro,
      maxPosition: info.needsPosition ? (Number.isInteger(position) && position > 0 ? position : 1) : null,
      leagueId: info.perLeague && Number.isInteger(league) && league > 0 ? league : null,
    }];
  });
}

export type SponsorPlanContract = {
  id: number;
  sponsorName: string;
  organizationId: number;
  conditions: SponsorCondition[];
};

export type SponsorPlanRaceResult = {
  raceId: number;
  raceLabel: string;
  leagueId: number;
  session: "RACE" | "QUALIFYING";
  driverId: number;
  driverName: string;
  organizationId: number | null;
  teamId: number;
  finalPosition: number | null;
  fastestLap: boolean;
  polePosition: boolean;
};

export type SponsorPlanInput = {
  contracts: SponsorPlanContract[];
  raceResults: SponsorPlanRaceResult[];
  driverStandings: Array<{ leagueId: number; driverId: number; driverName: string; position: number; organizationId: number | null; teamId: number | null }>;
  teamStandings: Array<{ leagueId: number; organizationId: number | null; teamId: number; position: number }>;
  globalStandings: Array<{ organizationId: number; position: number }>;
  leagueCodes: ReadonlyMap<number, string>;
  includeSeasonEnd: boolean;
};

export type SponsorPayout = {
  key: string;
  contractId: number;
  conditionId: string;
  organizationId: number;
  teamId: number | null;
  leagueId: number | null;
  raceId: number | null;
  driverId: number | null;
  amountEuro: bigint;
  description: string;
  seasonEnd: boolean;
};

function leagueMatches(condition: SponsorCondition, leagueId: number): boolean {
  return condition.leagueId === null || condition.leagueId === leagueId;
}

/** Everything the contracts would pay out for the given results. Already booked keys are filtered by the caller. */
export function planSponsorPayouts(input: SponsorPlanInput): SponsorPayout[] {
  const payouts: SponsorPayout[] = [];
  for (const contract of input.contracts) {
    for (const condition of contract.conditions) {
      if (condition.amountEuro <= BigInt(0)) continue;
      const info = sponsorConditionInfo[condition.kind];
      if (info.seasonEnd && !input.includeSeasonEnd) continue;
      const base = `sponsor:c${contract.id}:k${condition.id}`;
      const label = `${contract.sponsorName}: ${describeSponsorCondition(condition, input.leagueCodes)}`;
      const push = (suffix: string, extra: Partial<SponsorPayout> & { description: string }) => payouts.push({
        key: `${base}:${suffix}`,
        contractId: contract.id,
        conditionId: condition.id,
        organizationId: contract.organizationId,
        teamId: null,
        leagueId: null,
        raceId: null,
        driverId: null,
        amountEuro: condition.amountEuro,
        seasonEnd: info.seasonEnd,
        ...extra,
      });
      switch (condition.kind) {
        case "BASE":
          push("season", { description: `${label}` });
          break;
        case "RACE_FINISH":
        case "POLE":
        case "FASTEST_LAP": {
          const session = condition.kind === "POLE" ? "QUALIFYING" : "RACE";
          for (const result of input.raceResults) {
            if (result.session !== session || result.organizationId !== contract.organizationId || !leagueMatches(condition, result.leagueId)) continue;
            const hit = condition.kind === "RACE_FINISH"
              ? result.finalPosition !== null && result.finalPosition <= (condition.maxPosition ?? 1)
              : condition.kind === "POLE" ? result.polePosition : result.fastestLap && result.finalPosition !== null;
            if (!hit) continue;
            const detail = condition.kind === "RACE_FINISH" ? ` · P${result.finalPosition}` : "";
            push(`race${result.raceId}:d${result.driverId}`, {
              teamId: result.teamId,
              leagueId: result.leagueId,
              raceId: result.raceId,
              driverId: result.driverId,
              description: `${label} · ${result.driverName}${detail} · ${result.raceLabel}`,
            });
          }
          break;
        }
        case "DRIVER_CHAMPIONSHIP":
          for (const standing of input.driverStandings) {
            if (standing.organizationId !== contract.organizationId || !leagueMatches(condition, standing.leagueId)) continue;
            if (standing.position > (condition.maxPosition ?? 1)) continue;
            push(`league${standing.leagueId}:d${standing.driverId}`, {
              teamId: standing.teamId,
              leagueId: standing.leagueId,
              driverId: standing.driverId,
              description: `${label} · ${standing.driverName} P${standing.position} in FRL ${input.leagueCodes.get(standing.leagueId) ?? standing.leagueId}`,
            });
          }
          break;
        case "TEAM_CHAMPIONSHIP":
          for (const standing of input.teamStandings) {
            if (standing.organizationId !== contract.organizationId || !leagueMatches(condition, standing.leagueId)) continue;
            if (standing.position > (condition.maxPosition ?? 1)) continue;
            push(`league${standing.leagueId}`, {
              teamId: standing.teamId,
              leagueId: standing.leagueId,
              description: `${label} · P${standing.position} in FRL ${input.leagueCodes.get(standing.leagueId) ?? standing.leagueId}`,
            });
          }
          break;
        case "GLOBAL_TEAM_CHAMPIONSHIP": {
          const standing = input.globalStandings.find((entry) => entry.organizationId === contract.organizationId);
          if (standing && standing.position <= (condition.maxPosition ?? 1)) push("global", { description: `${label} · P${standing.position}` });
          break;
        }
      }
    }
  }
  return payouts;
}

let conditionCounter = 0;
/** Short random id for a new condition row (client and server). */
export function newSponsorConditionId(): string {
  conditionCounter += 1;
  return `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}${conditionCounter.toString(36)}`.slice(0, 16);
}
