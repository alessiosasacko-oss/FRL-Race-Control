import { ResultSession } from "@/domain";

export type GlobalWeekendBlockReason =
  | "NO_ACTIVE_LEAGUES"
  | "RESULTS_INCOMPLETE"
  | "TEAM_ORGANIZATION_MISSING";

/**
 * The cross-league team championship counts live: every published race or
 * sprint result of any league flows into the standings immediately. A weekend
 * is only blocked when there is nothing to count yet, or when a scoring team
 * has no global organization (its points could not be attributed).
 */
export function globalWeekendBlockReason(input: {
  activeLeagueIds: readonly number[];
  requiredSessions: readonly ResultSession[];
  publishedSessionKeys: ReadonlySet<string>;
  unmappedTeamIds: readonly number[];
}): GlobalWeekendBlockReason | null {
  if (input.activeLeagueIds.length === 0) return "NO_ACTIVE_LEAGUES";
  const hasCountableResult = [...input.publishedSessionKeys].some(
    (key) =>
      key.endsWith(`:${ResultSession.Race}`) ||
      key.endsWith(`:${ResultSession.Sprint}`),
  );
  if (!hasCountableResult) return "RESULTS_INCOMPLETE";
  if (input.unmappedTeamIds.length > 0) {
    return "TEAM_ORGANIZATION_MISSING";
  }
  return null;
}

/** True once every active league has published every required session. */
export function isGlobalWeekendComplete(input: {
  activeLeagueIds: readonly number[];
  requiredSessions: readonly ResultSession[];
  publishedSessionKeys: ReadonlySet<string>;
}): boolean {
  return (
    input.activeLeagueIds.length > 0 &&
    input.activeLeagueIds.every((leagueId) =>
      input.requiredSessions.every((session) =>
        input.publishedSessionKeys.has(`${leagueId}:${session}`),
      ),
    )
  );
}

/** Number of active leagues whose race/sprint result is already published. */
export function countedLeagueCount(input: {
  activeLeagueIds: readonly number[];
  publishedSessionKeys: ReadonlySet<string>;
}): number {
  return input.activeLeagueIds.filter(
    (leagueId) =>
      input.publishedSessionKeys.has(`${leagueId}:${ResultSession.Race}`) ||
      input.publishedSessionKeys.has(`${leagueId}:${ResultSession.Sprint}`),
  ).length;
}

export type GlobalContributionInput = {
  organizationId: number;
  leagueId: number;
  session: ResultSession;
  points: number;
};

export type GlobalContribution = {
  organizationId: number;
  leagueId: number;
  racePoints: number;
  sprintPoints: number;
  points: number;
};

export function aggregateGlobalContributions(
  rows: readonly GlobalContributionInput[],
): GlobalContribution[] {
  const byKey = new Map<string, GlobalContribution>();
  for (const row of rows) {
    const key = `${row.organizationId}:${row.leagueId}`;
    const contribution = byKey.get(key) ?? {
      organizationId: row.organizationId,
      leagueId: row.leagueId,
      racePoints: 0,
      sprintPoints: 0,
      points: 0,
    };
    if (row.session === ResultSession.Race) {
      contribution.racePoints += row.points;
    }
    if (row.session === ResultSession.Sprint) {
      contribution.sprintPoints += row.points;
    }
    contribution.points += row.points;
    byKey.set(key, contribution);
  }
  return [...byKey.values()].sort(
    (left, right) =>
      left.organizationId - right.organizationId ||
      left.leagueId - right.leagueId,
  );
}

export type GlobalStandingAggregate = {
  organizationId: number;
  organizationName: string;
  racePoints: number;
  sprintPoints: number;
  points: number;
  leagueIds: ReadonlySet<number>;
  raceIds: ReadonlySet<number>;
};

export function rankGlobalStandings(
  rows: readonly GlobalStandingAggregate[],
): Array<GlobalStandingAggregate & { position: number }> {
  return [...rows]
    .sort(
      (left, right) =>
        right.points - left.points ||
        right.racePoints - left.racePoints ||
        left.organizationName.localeCompare(
          right.organizationName,
          "de-DE",
        ) ||
        left.organizationId - right.organizationId,
    )
    .map((row, index) => ({ ...row, position: index + 1 }));
}

/**
 * Joker: the team's main-race points of that weekend count twice in the
 * Gesamt-Team-WM (sprint points stay single – as in the league's own table).
 */
export function applyGlobalJokers<T extends { raceId: number; organizationId: number; racePoints: number; sprintPoints: number; points: number }>(
  contributions: readonly T[],
  jokers: readonly { raceId: number; organizationId: number }[],
): T[] {
  const keys = new Set(jokers.map((joker) => `${joker.raceId}:${joker.organizationId}`));
  return contributions.map((contribution) =>
    keys.has(`${contribution.raceId}:${contribution.organizationId}`)
      ? { ...contribution, racePoints: contribution.racePoints * 2, points: contribution.points + contribution.racePoints }
      : contribution,
  );
}
