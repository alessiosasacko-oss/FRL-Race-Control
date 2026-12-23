// Season target of a sponsor (pure, no database): what the team must reach,
// how much the sponsor brings and what is lost when the target is missed.
// The status is worked out live from published results and standings.

export const SPONSOR_TARGET_KINDS = [
  "TCWM_POSITION",
  "TCWM_POINTS",
  "TCWM_AHEAD_OF",
  "TOP_FINISHES",
  "TOP_FINISHES_ONE_LEAGUE",
  "PODIUMS_IN_LEAGUES",
  "DOUBLE_WINS",
  "WIN_FROM_BEHIND",
  "KWM_TITLES",
  "FWM_TITLES",
  "FWM_AND_KWM_TITLES",
  "KWM_TOP_EVERY",
  "KWM_POINTS_EVERY",
  "NO_SPONSOR_LOSSES",
  "MANUAL",
] as const;

export type SponsorTargetKind = (typeof SPONSOR_TARGET_KINDS)[number];
export type ManualTargetStatus = "reached" | "missed" | null;

export type SponsorTarget = {
  kind: SponsorTargetKind;
  /** Wins, podiums, points … depending on the kind. */
  count: number | null;
  /** Table or finishing position (TCWM top N, top-5 finishes, KWM top N …). */
  position: number | null;
  /** Number of different leagues (PODIUMS_IN_LEAGUES). */
  leagues: number | null;
  /** Rival sponsor whose team must be beaten (TCWM_AHEAD_OF). */
  rival: string | null;
  /** The target in the league's own words, e.g. "Top 4 TCWM". */
  text: string;
  budgetEuro: bigint;
  penaltyEuro: bigint;
  /** Set by staff for goals the app cannot check itself (and to override). */
  manual: ManualTargetStatus;
};

export const sponsorTargetInfo: Record<SponsorTargetKind, { label: string; count?: string; position?: string; leagues?: boolean; rival?: boolean; example: string }> = {
  TCWM_POSITION: { label: "TCWM-Platz", position: "Platz", example: "Top 4 TCWM" },
  TCWM_POINTS: { label: "TCWM-Punkte", count: "Punkte", example: "2500 TCWM Punkte" },
  TCWM_AHEAD_OF: { label: "In der TCWM vor einem anderen Team", rival: true, example: "Besser als das Team mit Schnitzery" },
  TOP_FINISHES: { label: "Platzierungen insgesamt", count: "Anzahl", position: "Top", example: "70 Podien insgesamt" },
  TOP_FINISHES_ONE_LEAGUE: { label: "Platzierungen in einer Liga", count: "Anzahl", position: "Top", example: "5 Siege als Team in einer F" },
  PODIUMS_IN_LEAGUES: { label: "Podien in mehreren Ligen", count: "Podien je Liga", leagues: true, example: "2 Podien in 3 versch. F's" },
  DOUBLE_WINS: { label: "Doppelsiege", count: "Anzahl", example: "5 Doppelsiege" },
  WIN_FROM_BEHIND: { label: "Sieg von weit hinten", count: "Anzahl", position: "Start hinter Platz", example: "1 Sieg von außerhalb der Top 10" },
  KWM_TITLES: { label: "KWM-Titel", count: "Titel", example: "1 KWM Titel" },
  FWM_TITLES: { label: "Fahrer-WM-Titel", count: "Titel", example: "1 FWM Titel" },
  FWM_AND_KWM_TITLES: { label: "Fahrer- und KWM-Titel", count: "je Titel", example: "1 FWM & KWM Titel" },
  KWM_TOP_EVERY: { label: "In jeder KWM unter den Top", position: "Platz", example: "In jeder KWM Top 4" },
  KWM_POINTS_EVERY: { label: "In jeder KWM Punkte", count: "Punkte", example: "Min. 50 Pkt in jeder KWM" },
  NO_SPONSOR_LOSSES: { label: "Keine Verluste durch andere Sponsoren", example: "keine Verluste durch Sponsoren" },
  MANUAL: { label: "Eigenes Ziel (von Hand abhaken)", example: "F1 Lineup ganze Saison halten" },
};

export function isSponsorTargetKind(value: unknown): value is SponsorTargetKind {
  return typeof value === "string" && (SPONSOR_TARGET_KINDS as readonly string[]).includes(value);
}

function positiveInt(value: unknown): number | null {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function euro(value: unknown): bigint {
  try {
    const amount = BigInt(value as string | number);
    return amount >= BigInt(0) ? amount : BigInt(0);
  } catch {
    return BigInt(0);
  }
}

export function parseSponsorTarget(value: unknown): SponsorTarget | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!isSponsorTargetKind(raw.kind)) return null;
  return {
    kind: raw.kind,
    count: positiveInt(raw.count),
    position: positiveInt(raw.position),
    leagues: positiveInt(raw.leagues),
    rival: typeof raw.rival === "string" && raw.rival.trim() ? raw.rival.trim().slice(0, 120) : null,
    text: typeof raw.text === "string" ? raw.text.trim().slice(0, 200) : "",
    budgetEuro: euro(raw.budgetEuro),
    penaltyEuro: euro(raw.penaltyEuro),
    manual: raw.manual === "reached" || raw.manual === "missed" ? raw.manual : null,
  };
}

export type StoredSponsorTarget = Omit<SponsorTarget, "budgetEuro" | "penaltyEuro"> & { budgetEuro: string; penaltyEuro: string };

export function serializeSponsorTarget(target: SponsorTarget | null): StoredSponsorTarget | null {
  if (!target) return null;
  return { ...target, budgetEuro: target.budgetEuro.toString(), penaltyEuro: target.penaltyEuro.toString() };
}

/** Readable target, e.g. "Top 4 TCWM" – the league's own wording wins. */
export function describeSponsorTarget(target: SponsorTarget): string {
  if (target.text) return target.text;
  const count = target.count ?? 1;
  const position = target.position ?? 1;
  switch (target.kind) {
    case "TCWM_POSITION": return `Top ${position} TCWM`;
    case "TCWM_POINTS": return `${count} TCWM-Punkte`;
    case "TCWM_AHEAD_OF": return `Vor dem Team mit ${target.rival ?? "?"}`;
    case "TOP_FINISHES": return position === 1 ? `${count} Siege insgesamt` : position === 3 ? `${count} Podien insgesamt` : `${count}× Top ${position}`;
    case "TOP_FINISHES_ONE_LEAGUE": return position === 1 ? `${count} Siege in einer Liga` : `${count}× Top ${position} in einer Liga`;
    case "PODIUMS_IN_LEAGUES": return `${count} Podien in ${target.leagues ?? 1} Ligen`;
    case "DOUBLE_WINS": return `${count} Doppelsiege`;
    case "WIN_FROM_BEHIND": return `${count} Sieg von außerhalb der Top ${position}`;
    case "KWM_TITLES": return `${count} KWM-Titel`;
    case "FWM_TITLES": return `${count} Fahrer-WM-Titel`;
    case "FWM_AND_KWM_TITLES": return `${count} Fahrer- & KWM-Titel`;
    case "KWM_TOP_EVERY": return `In jeder KWM Top ${position}`;
    case "KWM_POINTS_EVERY": return `In jeder KWM ${count} Punkte`;
    case "NO_SPONSOR_LOSSES": return "Keine Verluste durch Sponsoren";
    case "MANUAL": return "Eigenes Ziel";
  }
}

/* ------------------------------------------------------------------ Status */

export type TargetStatus = "reached" | "on-track" | "off-track" | "open" | "missed" | "manual";

export type TargetProgress = {
  status: TargetStatus;
  /** Short German text, e.g. "48 / 70 Podien – fehlen noch 22". */
  text: string;
  /** 0–1 for a bar, null when a bar makes no sense. */
  progress: number | null;
  /** Based on the TCWM estimate (no official table yet). */
  estimated?: boolean;
};

export const targetStatusLabels: Record<TargetStatus, string> = {
  reached: "Erreicht",
  "on-track": "Auf Kurs",
  "off-track": "Nicht auf Kurs",
  open: "Offen",
  missed: "Verfehlt",
  manual: "Prüfen",
};

export type TargetRaceResult = {
  raceId: number;
  leagueId: number;
  session: "RACE" | "SPRINT" | "QUALIFYING";
  driverId: number;
  organizationId: number | null;
  finalPosition: number | null;
  startingPosition: number | null;
};

export type TargetSeason = {
  raceResults: TargetRaceResult[];
  driverStandings: Array<{ leagueId: number; position: number; organizationId: number | null }>;
  teamStandings: Array<{ leagueId: number; organizationId: number | null; position: number; points: number }>;
  globalStandings: Array<{ organizationId: number; position: number; points: number }>;
  /** Organization of every sponsor with a contract this season, by lower-case name. */
  sponsorTeams: ReadonlyMap<string, number>;
  /** Leagues whose standings are final (season over). */
  finished: boolean;
  /** No official TCWM table yet: positions were added up from the KWM tables (no jokers). */
  tcwmEstimated?: boolean;
};

/** TCWM fallback: KWM points of every league added up per team. */
export function estimateGlobalStandings(teamStandings: TargetSeason["teamStandings"]): TargetSeason["globalStandings"] {
  const totals = new Map<number, number>();
  for (const entry of teamStandings) {
    if (entry.organizationId === null) continue;
    totals.set(entry.organizationId, (totals.get(entry.organizationId) ?? 0) + entry.points);
  }
  return [...totals.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([organizationId, points], index) => ({ organizationId, points, position: index + 1 }));
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function countProgress(have: number, need: number, noun: string, finished: boolean): TargetProgress {
  if (have >= need) return { status: "reached", text: `${have} / ${need} ${noun} – erreicht`, progress: 1 };
  const missing = need - have;
  return {
    status: finished ? "missed" : "open",
    text: `${have} / ${need} ${noun} – ${finished ? "verfehlt" : `fehlen noch ${missing}`}`,
    progress: Math.max(0, Math.min(1, have / need)),
  };
}

function finishLabel(position: number, count: number): string {
  if (position === 1) return count === 1 ? "Sieg" : "Siege";
  if (position === 3) return count === 1 ? "Podium" : "Podien";
  return `Top-${position}-Platzierungen`;
}

/** Main-race results of a team (sprints don't count, as in the official F1 statistics). */
function countedRaces(season: TargetSeason, organizationId: number) {
  return season.raceResults.filter((result) => result.organizationId === organizationId && result.session === "RACE" && result.finalPosition !== null);
}

/**
 * How far a team is with a sponsor target. `others` are the team's other
 * targets (needed for "keine Verluste durch Sponsoren").
 */
export function sponsorTargetProgress(target: SponsorTarget, organizationId: number, season: TargetSeason, others: SponsorTarget[] = []): TargetProgress {
  const progress = rawProgress(target, organizationId, season, others);
  const usesTcwm = target.kind === "TCWM_POSITION" || target.kind === "TCWM_POINTS" || target.kind === "TCWM_AHEAD_OF";
  return usesTcwm && season.tcwmEstimated && target.manual === null ? { ...progress, estimated: true, text: `${progress.text} · geschätzt aus den KWM-Punkten (ohne Joker), offizielle TCWM kann abweichen` } : progress;
}

function rawProgress(target: SponsorTarget, organizationId: number, season: TargetSeason, others: SponsorTarget[]): TargetProgress {
  if (target.manual === "reached") return { status: "reached", text: "Von der Ligaleitung als erreicht markiert", progress: 1 };
  if (target.manual === "missed") return { status: "missed", text: "Von der Ligaleitung als verfehlt markiert", progress: 0 };
  const count = target.count ?? 1;
  const position = target.position ?? 1;
  const finished = season.finished;

  switch (target.kind) {
    case "TCWM_POSITION": {
      const standing = season.globalStandings.find((entry) => entry.organizationId === organizationId);
      if (!standing) return { status: "open", text: `Ziel Top ${position} · noch keine TCWM-Tabelle`, progress: 0 };
      const ok = standing.position <= position;
      const gap = standing.position - position;
      return {
        status: ok ? (finished ? "reached" : "on-track") : finished ? "missed" : "off-track",
        text: ok ? `Aktuell P${standing.position} · Ziel Top ${position}` : `Aktuell P${standing.position} · Ziel Top ${position} – ${plural(gap, "Platz", "Plätze")} zu weit hinten`,
        progress: ok ? 1 : Math.max(0.05, Math.min(1, position / standing.position)),
      };
    }
    case "TCWM_POINTS": {
      const points = Math.round(season.globalStandings.find((entry) => entry.organizationId === organizationId)?.points ?? 0);
      return countProgress(points, count, "TCWM-Punkte", finished);
    }
    case "TCWM_AHEAD_OF": {
      const rivalId = target.rival ? season.sponsorTeams.get(target.rival.toLowerCase()) : undefined;
      if (!rivalId) return { status: "manual", text: target.rival ? `Kein Team mit ${target.rival} gefunden – bitte von Hand prüfen` : "Kein Vergleichsteam eingetragen", progress: null };
      const own = season.globalStandings.find((entry) => entry.organizationId === organizationId);
      const rival = season.globalStandings.find((entry) => entry.organizationId === rivalId);
      if (!own || !rival) return { status: "open", text: "Noch keine TCWM-Tabelle", progress: 0 };
      const ahead = own.position < rival.position;
      const diff = Math.round(Math.abs(own.points - rival.points));
      return {
        status: ahead ? (finished ? "reached" : "on-track") : finished ? "missed" : "off-track",
        text: ahead ? `P${own.position} vor P${rival.position} (+${diff} Punkte)` : `P${own.position} hinter P${rival.position} (−${diff} Punkte)`,
        progress: ahead ? 1 : Math.max(0.05, Math.min(1, own.points / Math.max(1, rival.points))),
      };
    }
    case "TOP_FINISHES": {
      const have = countedRaces(season, organizationId).filter((result) => (result.finalPosition ?? 99) <= position).length;
      return countProgress(have, count, finishLabel(position, count), finished);
    }
    case "TOP_FINISHES_ONE_LEAGUE": {
      const perLeague = new Map<number, number>();
      for (const result of countedRaces(season, organizationId)) {
        if ((result.finalPosition ?? 99) <= position) perLeague.set(result.leagueId, (perLeague.get(result.leagueId) ?? 0) + 1);
      }
      const best = Math.max(0, ...perLeague.values());
      return countProgress(best, count, `${finishLabel(position, count)} in der besten Liga`, finished);
    }
    case "PODIUMS_IN_LEAGUES": {
      const needLeagues = target.leagues ?? 1;
      const perLeague = new Map<number, number>();
      for (const result of countedRaces(season, organizationId)) {
        if ((result.finalPosition ?? 99) <= 3) perLeague.set(result.leagueId, (perLeague.get(result.leagueId) ?? 0) + 1);
      }
      const leaguesDone = [...perLeague.values()].filter((value) => value >= count).length;
      return countProgress(leaguesDone, needLeagues, `Ligen mit ${count} Podien`, finished);
    }
    case "DOUBLE_WINS": {
      const byRace = new Map<string, Set<number>>();
      for (const result of countedRaces(season, organizationId)) {
        if ((result.finalPosition ?? 99) > 2) continue;
        const key = `${result.raceId}:${result.leagueId}:${result.session}`;
        const set = byRace.get(key) ?? new Set<number>();
        set.add(result.finalPosition ?? 0);
        byRace.set(key, set);
      }
      const have = [...byRace.values()].filter((set) => set.has(1) && set.has(2)).length;
      return countProgress(have, count, count === 1 ? "Doppelsieg" : "Doppelsiege", finished);
    }
    case "WIN_FROM_BEHIND": {
      const quali = new Map<string, number>();
      for (const result of season.raceResults) {
        if (result.session === "QUALIFYING" && result.finalPosition !== null) quali.set(`${result.raceId}:${result.leagueId}:${result.driverId}`, result.finalPosition);
      }
      const wins = season.raceResults.filter((result) => result.organizationId === organizationId && result.session === "RACE" && result.finalPosition === 1);
      const known = wins.filter((result) => (result.startingPosition ?? quali.get(`${result.raceId}:${result.leagueId}:${result.driverId}`)) !== undefined && (result.startingPosition ?? quali.get(`${result.raceId}:${result.leagueId}:${result.driverId}`)) !== null);
      const have = known.filter((result) => (result.startingPosition ?? quali.get(`${result.raceId}:${result.leagueId}:${result.driverId}`) ?? 0) > position).length;
      const progress = countProgress(have, count, have === 1 ? "Sieg von hinten" : "Siege von hinten", finished);
      if (progress.status !== "reached" && known.length < wins.length) return { ...progress, text: `${progress.text} · bei ${wins.length - known.length} Sieg(en) fehlt die Startposition` };
      return progress;
    }
    case "KWM_TITLES": {
      const have = season.teamStandings.filter((entry) => entry.organizationId === organizationId && entry.position === 1).length;
      return titleProgress(have, count, "KWM-Titel", finished);
    }
    case "FWM_TITLES": {
      const have = season.driverStandings.filter((entry) => entry.organizationId === organizationId && entry.position === 1).length;
      return titleProgress(have, count, "Fahrer-WM-Titel", finished);
    }
    case "FWM_AND_KWM_TITLES": {
      const kwm = season.teamStandings.filter((entry) => entry.organizationId === organizationId && entry.position === 1).length;
      const fwm = season.driverStandings.filter((entry) => entry.organizationId === organizationId && entry.position === 1).length;
      const ok = kwm >= count && fwm >= count;
      const missing = [fwm < count ? `${count - fwm} Fahrer-WM` : null, kwm < count ? `${count - kwm} KWM` : null].filter(Boolean).join(" und ");
      return {
        status: ok ? (finished ? "reached" : "on-track") : finished ? "missed" : "off-track",
        text: `Aktuell vorne: ${fwm}× Fahrer-WM, ${kwm}× KWM${ok ? "" : ` – fehlt noch ${missing}`}`,
        progress: Math.min(1, (Math.min(kwm, count) + Math.min(fwm, count)) / (2 * count)),
      };
    }
    case "KWM_TOP_EVERY": {
      const rows = season.teamStandings.filter((entry) => entry.organizationId === organizationId);
      if (rows.length === 0) return { status: "open", text: "Noch keine KWM-Tabelle", progress: 0 };
      const bad = rows.filter((entry) => entry.position > position);
      return {
        status: bad.length === 0 ? (finished ? "reached" : "on-track") : finished ? "missed" : "off-track",
        text: bad.length === 0 ? `In allen ${rows.length} Ligen Top ${position}` : `${bad.length} von ${rows.length} Ligen außerhalb der Top ${position} (schlechtester Platz P${Math.max(...bad.map((entry) => entry.position))})`,
        progress: (rows.length - bad.length) / rows.length,
      };
    }
    case "KWM_POINTS_EVERY": {
      const rows = season.teamStandings.filter((entry) => entry.organizationId === organizationId);
      if (rows.length === 0) return { status: "open", text: "Noch keine KWM-Tabelle", progress: 0 };
      const short = rows.filter((entry) => entry.points < count);
      const worst = Math.round(Math.min(...rows.map((entry) => entry.points)));
      return {
        status: short.length === 0 ? "reached" : finished ? "missed" : "open",
        text: short.length === 0 ? `In allen ${rows.length} Ligen mindestens ${count} Punkte` : `${short.length} von ${rows.length} Ligen unter ${count} Punkten (wenigste: ${worst}) – fehlen dort noch ${count - worst}`,
        progress: (rows.length - short.length) / rows.length,
      };
    }
    case "NO_SPONSOR_LOSSES": {
      const statuses = others.map((other) => sponsorTargetProgress(other, organizationId, season).status);
      const failing = statuses.filter((status) => status === "missed" || status === "off-track").length;
      const unclear = statuses.filter((status) => status === "manual" || status === "open").length;
      if (failing > 0) return { status: finished ? "missed" : "off-track", text: `${failing} andere${failing === 1 ? "s" : ""} Sponsorziel${failing === 1 ? "" : "e"} gerade nicht auf Kurs`, progress: (others.length - failing) / Math.max(1, others.length) };
      if (unclear > 0) return { status: "open", text: `${unclear} andere${unclear === 1 ? "s" : ""} Ziel${unclear === 1 ? "" : "e"} noch offen`, progress: (others.length - unclear) / Math.max(1, others.length) };
      return { status: finished ? "reached" : "on-track", text: "Alle anderen Sponsorziele auf Kurs", progress: 1 };
    }
    case "MANUAL":
      return { status: "manual", text: "Kann die App nicht selbst prüfen – bitte von Hand abhaken", progress: null };
  }
}

function titleProgress(have: number, need: number, noun: string, finished: boolean): TargetProgress {
  const ok = have >= need;
  return {
    status: ok ? (finished ? "reached" : "on-track") : finished ? "missed" : "off-track",
    text: `Aktuell ${have} / ${need} ${noun} vorne${ok ? "" : ` – fehlt noch ${need - have}`}`,
    progress: Math.min(1, have / need),
  };
}
