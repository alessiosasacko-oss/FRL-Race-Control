/** Shapes the finance archive entries of one season for the page (pure, testable). */
import type { FinanceArchiveEntry } from "./finance";

export type BalanceCheckpoint = { title: string; date: string | null; values: Record<string, number> };
export type FinanceEvent = {
  title: string;
  date: string | null;
  /** Total per team (given, or the sum of the league lines) */
  totals: Record<string, number>;
  /** League breakdown, e.g. { F1: { McLaren: -241000 } } */
  leagues: Record<string, Record<string, number>>;
  /** Notes from the Details column */
  notes: string[];
};
export type SponsorView = { name: string; amount: number | null; detail: string | null };
export type TeamSponsors = { team: string; main: SponsorView[]; secondary: SponsorView[] };
export type CatalogSponsor = SponsorView & { tier: "Haupt" | "Neben" };

export type FinanceSeasonView = {
  teams: string[];
  checkpoints: BalanceCheckpoint[];
  events: FinanceEvent[];
  seasonTotals: Record<string, number>;
  sponsors: TeamSponsors[];
  catalog: CatalogSponsor[];
  transfers: FinanceArchiveEntry[];
  marketValues: { league: string; entries: FinanceArchiveEntry[] }[];
  contracts: { team: string; entries: FinanceArchiveEntry[] }[];
  infos: FinanceArchiveEntry[];
};

function add(target: Record<string, number>, key: string, value: number) {
  target[key] = (target[key] ?? 0) + value;
}

function leagueOrder(a: string, b: string) {
  return a.localeCompare(b, "de", { numeric: true });
}

export function buildFinanceSeasonView(entries: readonly FinanceArchiveEntry[]): FinanceSeasonView {
  const checkpoints = new Map<string, BalanceCheckpoint>();
  const events = new Map<string, FinanceEvent & { hasTotals: boolean }>();
  const sponsors = new Map<string, TeamSponsors>();
  const catalog: CatalogSponsor[] = [];
  const transfers: FinanceArchiveEntry[] = [];
  const market = new Map<string, FinanceArchiveEntry[]>();
  const contracts = new Map<string, FinanceArchiveEntry[]>();
  const infos: FinanceArchiveEntry[] = [];
  const teamSeen = new Set<string>();

  for (const entry of entries) {
    if (entry.team) teamSeen.add(entry.team);
    switch (entry.kind) {
      case "KONTOSTAND": {
        if (!entry.team || entry.amount === null) break;
        const key = entry.title || entry.date || "Kontostand";
        const checkpoint = checkpoints.get(key) ?? { title: key, date: entry.date, values: {} };
        checkpoint.values[entry.team] = entry.amount;
        checkpoint.date ??= entry.date;
        checkpoints.set(key, checkpoint);
        break;
      }
      case "BILANZ": {
        if (!entry.team || entry.amount === null) break;
        const key = entry.title || entry.date || "Gewinn/Verlust";
        const event = events.get(key) ?? { title: key, date: entry.date, totals: {}, leagues: {}, notes: [], hasTotals: false };
        event.date ??= entry.date;
        if (entry.league) {
          const league = (event.leagues[entry.league] ??= {});
          add(league, entry.team, entry.amount);
        } else {
          if (!event.hasTotals) event.totals = {};
          event.hasTotals = true;
          add(event.totals, entry.team, entry.amount);
        }
        if (entry.detail && !event.notes.includes(entry.detail)) event.notes.push(entry.detail);
        events.set(key, event);
        break;
      }
      case "HAUPTSPONSOR":
      case "NEBENSPONSOR": {
        const view = { name: entry.title, amount: entry.amount, detail: entry.detail };
        if (!entry.team) {
          catalog.push({ ...view, tier: entry.kind === "HAUPTSPONSOR" ? "Haupt" : "Neben" });
          break;
        }
        const team = sponsors.get(entry.team) ?? { team: entry.team, main: [], secondary: [] };
        (entry.kind === "HAUPTSPONSOR" ? team.main : team.secondary).push(view);
        sponsors.set(entry.team, team);
        break;
      }
      case "TRANSFER":
        transfers.push(entry);
        break;
      case "MARKTWERT": {
        const key = entry.league ?? "Ohne Liga";
        market.set(key, [...(market.get(key) ?? []), entry]);
        break;
      }
      case "VERTRAG": {
        const key = entry.team ?? "Ohne Team";
        contracts.set(key, [...(contracts.get(key) ?? []), entry]);
        break;
      }
      default:
        infos.push(entry);
    }
  }

  // Events with only league lines: total = sum of the leagues.
  const eventList: FinanceEvent[] = [...events.values()].map(({ hasTotals, ...event }) => {
    if (!hasTotals) {
      const totals: Record<string, number> = {};
      for (const league of Object.values(event.leagues)) for (const [team, value] of Object.entries(league)) add(totals, team, value);
      return { ...event, totals };
    }
    return event;
  });

  const seasonTotals: Record<string, number> = {};
  for (const event of eventList) for (const [team, value] of Object.entries(event.totals)) add(seasonTotals, team, value);

  const checkpointList = [...checkpoints.values()];
  const last = checkpointList.at(-1);
  const teams = [...teamSeen].filter((team) => checkpointList.some((cp) => team in cp.values) || eventList.some((event) => team in event.totals) || sponsors.has(team));
  teams.sort((a, b) => {
    if (last) {
      const diff = (last.values[b] ?? -Infinity) - (last.values[a] ?? -Infinity);
      if (diff !== 0 && Number.isFinite(diff)) return diff;
    }
    return (seasonTotals[b] ?? 0) - (seasonTotals[a] ?? 0) || a.localeCompare(b, "de");
  });

  return {
    teams,
    checkpoints: checkpointList,
    events: eventList,
    seasonTotals,
    sponsors: teams.filter((team) => sponsors.has(team)).map((team) => sponsors.get(team)!),
    catalog,
    transfers,
    marketValues: [...market.entries()].sort(([a], [b]) => leagueOrder(a, b)).map(([league, list]) => ({ league, entries: [...list].sort((x, y) => (y.amount ?? 0) - (x.amount ?? 0)) })),
    contracts: [...contracts.entries()].sort(([a], [b]) => a.localeCompare(b, "de")).map(([team, list]) => ({ team, entries: list })),
    infos,
  };
}

const euroFull = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

/** 182348000 → "182,35 Mio. €", 850000 → "850.000 €" */
export function formatEuroShort(value: number, signed = false): string {
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const millions = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(abs / 1_000_000);
    return `${sign}${millions} Mio. €`;
  }
  return `${sign}${euroFull.format(abs)} €`;
}

export function formatEuroFull(value: number, signed = false): string {
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return `${sign}${euroFull.format(Math.abs(value))} €`;
}
