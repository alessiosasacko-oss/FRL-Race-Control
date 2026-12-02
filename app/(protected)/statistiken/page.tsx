import Link from "next/link";
import type { CSSProperties } from "react";
import { Archive, BarChart3, Flag, Medal, Trophy, Users } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import Tabs from "@/components/ui/Tabs";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { leagueAccentColor } from "@/lib/championship/league-colors";
import {
  aggregateDriverStats,
  isStatsCategory,
  rankDriverStats,
  RATE_MIN_STARTS,
  STATS_CATEGORIES,
  statsSummary,
  type DriverStats,
  type StatsCategory,
} from "@/lib/stats/aggregate";
import { loadStatsEntries, statsFilterOptions } from "@/lib/stats/queries";

export const metadata = { title: "Statistiken" };

type AccentStyle = CSSProperties & Record<`--${string}`, string>;
type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });

function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.slice(0, 120) ?? "";
}

function formatValue(driver: DriverStats, category: StatsCategory): string {
  if (category === "winRate" || category === "podiumRate") return percent.format(driver[category]);
  return number.format(driver[category]);
}

function plural(count: number, one: string, many: string): string {
  return `${number.format(count)} ${count === 1 ? one : many}`;
}

function detailLine(driver: DriverStats): string {
  return [
    plural(driver.starts, "Rennen", "Rennen"),
    plural(driver.wins, "Sieg", "Siege"),
    plural(driver.podiums, "Podium", "Podien"),
    driver.poles ? plural(driver.poles, "Pole", "Poles") : null,
    driver.bestFinish ? `bestes Ergebnis P${driver.bestFinish}` : null,
  ].filter(Boolean).join(" · ");
}

export default async function StatisticsPage({ searchParams }: PageProps) {
  const user = await requirePermission(Permission.ViewChampionship);
  const params = await searchParams;
  const all = await loadStatsEntries();
  const options = statsFilterOptions(all);
  const league = options.leagues.includes(single(params.liga)) ? single(params.liga) : "";
  const season = options.seasons.some((entry) => entry.name === single(params.saison)) ? single(params.saison) : "";
  const category: StatsCategory = isStatsCategory(single(params.nach)) ? (single(params.nach) as StatsCategory) : "wins";

  const entries = all.filter((entry) => (!league || entry.league === league) && (!season || entry.season === season));
  const drivers = aggregateDriverStats(entries);
  const ranking = rankDriverStats(drivers, category);
  const summary = statsSummary(entries, drivers);
  const categoryLabel = STATS_CATEGORIES.find((entry) => entry.key === category)?.label ?? "";
  const isRate = category === "winRate" || category === "podiumRate";
  const canImport = hasPermission(user.roles, Permission.ManageResults);

  const href = (overrides: Record<string, string>) => {
    const query = new URLSearchParams();
    const values = { liga: league, saison: season, nach: category, ...overrides };
    for (const [key, value] of Object.entries(values)) if (value && !(key === "nach" && value === "wins")) query.set(key, value);
    const text = query.toString();
    return text ? `/statistiken?${text}` : "/statistiken";
  };

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Statistiken"
          eyebrow={[season || "Alle Saisons", league || "Alle Ligen"].join(" · ")}
          subtitle="Siege, Podien, Poles und Quoten aus allen gefahrenen Rennen – alte Saisons aus dem Archiv und alle veröffentlichten Ergebnisse."
          icon={BarChart3}
        >
          {canImport ? <Link href="/admin/archiv" className="wizard-secondary-button"><Archive size={17} />Alte Saisons importieren</Link> : null}
        </PageHeader>

        <nav aria-label="Liga wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Link href={href({ liga: "" })} aria-current={!league ? "page" : undefined} className="league-chip" style={{ "--chip-color": "#94A3B8" } as AccentStyle}>Alle Ligen</Link>
          {options.leagues.map((code, index) => (
            <Link key={code} href={href({ liga: code })} aria-current={league === code ? "page" : undefined} className="league-chip" style={{ "--chip-color": leagueAccentColor({ code }, index) } as AccentStyle}>{code}</Link>
          ))}
        </nav>
        {options.seasons.length > 1 ? (
          <nav aria-label="Saison wählen" className="scroll-strip -mx-1 -mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
            <Link href={href({ saison: "" })} aria-current={!season ? "page" : undefined} className="league-chip" style={{ "--chip-color": "#94A3B8" } as AccentStyle}>Alle Saisons</Link>
            {options.seasons.map((entry) => (
              <Link key={entry.name} href={href({ saison: entry.name })} aria-current={season === entry.name ? "page" : undefined} className="league-chip whitespace-nowrap" style={{ "--chip-color": "#FFD24A" } as AccentStyle}>{entry.name}</Link>
            ))}
          </nav>
        ) : null}

        {entries.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard title="Rennen" value={summary.races} icon={<Flag size={20} />} />
              <StatCard title="Fahrer" value={summary.drivers} icon={<Users size={20} />} />
              <StatCard title="Verschiedene Sieger" value={summary.winners} icon={<Trophy size={20} />} />
              <StatCard title="Saisons" value={summary.seasons} icon={<Medal size={20} />} />
            </div>

            <Tabs label="Statistik wählen" items={STATS_CATEGORIES.map((entry) => ({ label: entry.label, href: href({ nach: entry.key }), active: entry.key === category }))} />

            {ranking.length ? (
              <section className="master-card min-w-0 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-black text-white">{categoryLabel}</h2>
                  {isRate ? <p className="text-xs text-slate-400">Quote pro gefahrenem Rennen · ab {RATE_MIN_STARTS} Rennen</p> : <p className="text-xs text-slate-400">{ranking.length} Fahrer</p>}
                </div>
                <ol className="divide-y divide-slate-800/80">
                  {ranking.slice(0, 100).map((driver, index) => {
                    const medal = index === 0 ? "text-amber-300" : index === 1 ? "text-slate-200" : index === 2 ? "text-orange-300" : "text-slate-500";
                    const name = <span className="truncate font-bold text-white">{driver.driverName}</span>;
                    return (
                      <li key={driver.driverKey} className="flex items-center gap-3 py-3">
                        <span className={`w-7 shrink-0 text-right text-sm font-black tabular-nums ${medal}`}>{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            {driver.driverId ? <Link href={`/drivers/${driver.driverId}`} className="min-w-0 truncate hover:underline">{name}</Link> : name}
                            {driver.driverId === null ? <span className="shrink-0 rounded-sm bg-slate-800 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em] text-slate-400">ehemalig</span> : null}
                          </div>
                          <p className="truncate text-xs text-slate-400">{detailLine(driver)}{driver.leagues.length ? ` · ${driver.leagues.join(", ")}` : ""}</p>
                        </div>
                        <span className={`shrink-0 text-xl font-black tabular-nums ${index < 3 ? medal : "text-white"}`}>{formatValue(driver, category)}</span>
                      </li>
                    );
                  })}
                </ol>
                {ranking.length > 100 ? <p className="text-xs text-slate-500">Die ersten 100 von {ranking.length} Fahrern.</p> : null}
              </section>
            ) : (
              <EmptyState title={`Noch keine Werte für „${categoryLabel}“`} description={isRate ? `Quoten erscheinen ab ${RATE_MIN_STARTS} gefahrenen Rennen.` : "In dieser Auswahl gibt es dafür noch keine Ergebnisse."} />
            )}
          </>
        ) : (
          <EmptyState title="Noch keine Ergebnisse" description={canImport ? "Importiere alte Saisons im Archiv oder veröffentliche Ergebnisse – dann erscheinen hier die Statistiken." : "Sobald Ergebnisse veröffentlicht oder alte Saisons importiert sind, erscheinen hier die Statistiken."} />
        )}
      </div>
    </AppLayout>
  );
}
