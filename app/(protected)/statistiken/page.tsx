import Link from "next/link";
import type { CSSProperties } from "react";
import { Archive, BarChart3, Crown, Flag, Globe2, Medal, Trophy, Users } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import Tabs from "@/components/ui/Tabs";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { leagueAccentColor } from "@/lib/championship/league-colors";
import { countryName } from "@/lib/countries";
import {
  aggregateDriverStats,
  aggregateNations,
  buildChampions,
  driverTitles,
  isStatsCategory,
  rankDriverStats,
  RATE_MIN_STARTS,
  STATS_CATEGORIES,
  statsDriverSlug,
  statsSummary,
  type Champion,
  type DriverStats,
  type StatsCategory,
} from "@/lib/stats/aggregate";
import { loadLiveChampionships, loadStatsEntries, statsFilterOptions } from "@/lib/stats/queries";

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

function DriverLink({ driverKey, name, className = "" }: { driverKey: string; name: string; className?: string }) {
  return <Link href={`/statistiken/fahrer/${statsDriverSlug(driverKey)}`} className={`min-w-0 truncate hover:underline ${className}`}>{name}</Link>;
}

function RecordCard({ label, driver, value }: { label: string; driver: DriverStats | undefined; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-800 bg-white/[0.02] p-3">
      <p className="truncate text-[0.62rem] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      {driver ? (
        <>
          <p className="mt-1 text-2xl font-black tabular-nums text-amber-300">{value}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm font-bold text-white">
            {driver.countryCode ? <CountryFlag countryCode={driver.countryCode} size="sm" /> : null}
            <DriverLink driverKey={driver.driverKey} name={driver.driverName} />
          </p>
        </>
      ) : <p className="mt-1 text-sm text-slate-500">noch niemand</p>}
    </div>
  );
}

/** One season: driver champion and TCWM winner of every league. */
function ChampionSeason({ season, rows }: { season: string; rows: Champion[] }) {
  const leagues = [...new Set(rows.map((row) => row.league))];
  const running = rows.some((row) => !row.finished);
  return (
    <article className="min-w-0 rounded-xl border border-slate-800 p-3">
      <p className="flex items-center justify-between gap-2 text-sm font-black uppercase tracking-[0.04em] text-white">
        {season}
        {running ? <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-[0.6rem] font-bold text-blue-200">läuft – Stand jetzt</span> : null}
      </p>
      <ul className="mt-2 space-y-1.5">
        {leagues.map((league) => {
          const driver = rows.find((row) => row.league === league && row.kind === "driver");
          const team = rows.find((row) => row.league === league && row.kind === "team");
          return (
            <li key={league} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 text-sm">
              <span className="font-black text-slate-400">{league}</span>
              <span className="min-w-0">
                {driver ? (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Crown size={13} className={driver.finished ? "shrink-0 text-amber-300" : "shrink-0 text-slate-500"} />
                    {driver.countryCode ? <CountryFlag countryCode={driver.countryCode} size="sm" /> : null}
                    <DriverLink driverKey={driver.key} name={driver.name} className="font-bold text-white" />
                    <span className="shrink-0 text-xs text-slate-500">{number.format(driver.points)} Pkt.</span>
                  </span>
                ) : null}
                {team ? <span className="block truncate text-xs text-slate-400">TCWM: <span className="font-semibold text-slate-200">{team.name}</span> · {number.format(team.points)} Pkt.</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export default async function StatisticsPage({ searchParams }: PageProps) {
  const user = await requirePermission(Permission.ViewChampionship);
  const params = await searchParams;
  const [all, live] = await Promise.all([loadStatsEntries(), loadLiveChampionships()]);
  const options = statsFilterOptions(all);
  const league = options.leagues.includes(single(params.liga)) ? single(params.liga) : "";
  const season = options.seasons.some((entry) => entry.name === single(params.saison)) ? single(params.saison) : "";
  const category: StatsCategory = isStatsCategory(single(params.nach)) ? (single(params.nach) as StatsCategory) : "wins";
  const canImport = hasPermission(user.roles, Permission.ManageResults);

  // All-time numbers: every driver counted across every league ("F") and season.
  const allDrivers = aggregateDriverStats(all);
  const champions = buildChampions(all.filter((entry) => entry.raceKey.startsWith("a:")), live);
  const titles = driverTitles(champions);
  const { nations, unknownDrivers } = aggregateNations(allDrivers, titles);
  const summary = statsSummary(all, allDrivers);
  const leader = (key: StatsCategory) => rankDriverStats(allDrivers, key)[0];
  const titleLeader = [...allDrivers].filter((driver) => titles.get(driver.driverKey)).sort((a, b) => (titles.get(b.driverKey) ?? 0) - (titles.get(a.driverKey) ?? 0) || b.wins - a.wins)[0];
  const championSeasons = [...new Set(champions.map((champion) => champion.season))];

  // The ranking below can be narrowed to one league / season.
  const filtered = all.filter((entry) => (!league || entry.league === league) && (!season || entry.season === season));
  const ranking = rankDriverStats(aggregateDriverStats(filtered), category);
  const categoryLabel = STATS_CATEGORIES.find((entry) => entry.key === category)?.label ?? "";
  const isRate = category === "winRate" || category === "podiumRate";

  const href = (overrides: Record<string, string>) => {
    const query = new URLSearchParams();
    const values = { liga: league, saison: season, nach: category, ...overrides };
    for (const [key, value] of Object.entries(values)) if (value && !(key === "nach" && value === "wins")) query.set(key, value);
    const text = query.toString();
    return text ? `/statistiken?${text}#rangliste` : "/statistiken#rangliste";
  };

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Statistiken"
          eyebrow="Gesamtstatistik · alle Saisons & Ligen"
          subtitle="Rekorde, Weltmeister, TCWM-Sieger, Nationen und die ewige Rangliste. Jeder Name führt zur eigenen Fahrerstatistik."
          icon={BarChart3}
        >
          {canImport ? <Link href="/admin/archiv" className="wizard-secondary-button"><Archive size={17} />Alte Saisons importieren</Link> : null}
        </PageHeader>

        {all.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard title="Rennen" value={summary.races} icon={<Flag size={20} />} />
              <StatCard title="Fahrer" value={summary.drivers} icon={<Users size={20} />} />
              <StatCard title="Verschiedene Sieger" value={summary.winners} icon={<Trophy size={20} />} />
              <StatCard title="Saisons" value={summary.seasons} icon={<Medal size={20} />} />
              <StatCard title="Nationen" value={nations.length} icon={<Globe2 size={20} />} />
            </div>

            <section className="master-card min-w-0 space-y-3">
              <h2 className="text-lg font-black text-white">Rekorde</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                <RecordCard label="Meiste WM-Titel" driver={titleLeader} value={titleLeader ? number.format(titles.get(titleLeader.driverKey) ?? 0) : ""} />
                <RecordCard label="Meiste Siege" driver={leader("wins")} value={leader("wins") ? number.format(leader("wins").wins) : ""} />
                <RecordCard label="Meiste Podien" driver={leader("podiums")} value={leader("podiums") ? number.format(leader("podiums").podiums) : ""} />
                <RecordCard label="Meiste Poles" driver={leader("poles")} value={leader("poles") ? number.format(leader("poles").poles) : ""} />
                <RecordCard label="Meiste schnellste Runden" driver={leader("fastestLaps")} value={leader("fastestLaps") ? number.format(leader("fastestLaps").fastestLaps) : ""} />
                <RecordCard label="Meiste Punkte" driver={leader("points")} value={leader("points") ? number.format(leader("points").points) : ""} />
                <RecordCard label="Meiste Rennen" driver={leader("starts")} value={leader("starts") ? number.format(leader("starts").starts) : ""} />
                <RecordCard label={`Beste Siegquote (ab ${RATE_MIN_STARTS} Rennen)`} driver={leader("winRate")} value={leader("winRate") ? percent.format(leader("winRate").winRate) : ""} />
              </div>
            </section>

            {championSeasons.length ? (
              <section className="master-card min-w-0 space-y-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-black text-white"><Crown size={19} className="text-amber-300" />Weltmeister & TCWM-Sieger</h2>
                  <p className="text-xs text-slate-400">Fahrer-WM und Team-WM (TCWM) jeder Saison und Liga – die neueste Saison zuerst.</p>
                </div>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {championSeasons.map((name) => <ChampionSeason key={name} season={name} rows={champions.filter((champion) => champion.season === name)} />)}
                </div>
              </section>
            ) : null}

            <section className="master-card min-w-0 space-y-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-black text-white"><Globe2 size={19} />Nationen</h2>
                <p className="text-xs text-slate-400">Siege, Podien und Titel je Land, über alle Fahrer und Ligen.</p>
              </div>
              {nations.length ? (
                <div className="scroll-strip -mx-1 overflow-x-auto px-1">
                  <table className="w-full min-w-[34rem] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-slate-500">
                        <th className="w-8 py-2 pr-2">#</th>
                        <th className="py-2 pr-3">Nation</th>
                        <th className="py-2 pr-3 text-right">Fahrer</th>
                        <th className="py-2 pr-3 text-right">Siege</th>
                        <th className="py-2 pr-3 text-right">Podien</th>
                        <th className="py-2 pr-3 text-right">Poles</th>
                        <th className="py-2 pr-3 text-right">Titel</th>
                        <th className="py-2 text-right">Punkte</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {nations.map((nation, index) => (
                        <tr key={nation.countryCode}>
                          <td className="py-2.5 pr-2 text-xs font-black text-slate-500">{index + 1}</td>
                          <td className="py-2.5 pr-3"><span className="flex items-center gap-2 font-bold text-white"><CountryFlag countryCode={nation.countryCode} size="sm" />{countryName(nation.countryCode)}</span></td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{nation.drivers}</td>
                          <td className="py-2.5 pr-3 text-right font-black tabular-nums text-white">{nation.wins}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{nation.podiums}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{nation.poles}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-amber-300">{nation.titles || "–"}</td>
                          <td className="py-2.5 text-right tabular-nums">{number.format(nation.points)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-slate-400">Noch keine Nationen hinterlegt.</p>}
              {unknownDrivers ? (
                <p className="text-xs text-slate-500">
                  {plural(unknownDrivers, "Fahrer ist", "Fahrer sind")} ohne Nation nicht mitgezählt{canImport ? " – im Archiv unter „Fahrer zuordnen“ nachtragen." : "."}
                </p>
              ) : null}
            </section>

            <section id="rangliste" className="master-card min-w-0 scroll-mt-24 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-black text-white">Ewige Rangliste · {categoryLabel}</h2>
                <p className="text-xs text-slate-400">
                  {[season || "alle Saisons", league || "alle Ligen"].join(" · ")}
                  {isRate ? ` · Quote pro Rennen, ab ${RATE_MIN_STARTS} Rennen` : ""}
                </p>
              </div>
              <Tabs label="Statistik wählen" items={STATS_CATEGORIES.map((entry) => ({ label: entry.label, href: href({ nach: entry.key }), active: entry.key === category }))} />
              <details className="rounded-xl border border-slate-800 p-3" open={Boolean(league || season)}>
                <summary className="cursor-pointer text-sm font-bold text-slate-300">Filter: Liga / Saison{league || season ? ` (aktiv)` : ""}</summary>
                <nav aria-label="Liga wählen" className="scroll-strip mt-3 flex gap-2 overflow-x-auto pb-1">
                  <Link href={href({ liga: "" })} aria-current={!league ? "page" : undefined} className="league-chip" style={{ "--chip-color": "#94A3B8" } as AccentStyle}>Alle Ligen</Link>
                  {options.leagues.map((code, index) => (
                    <Link key={code} href={href({ liga: code })} aria-current={league === code ? "page" : undefined} className="league-chip" style={{ "--chip-color": leagueAccentColor({ code }, index) } as AccentStyle}>{code}</Link>
                  ))}
                </nav>
                {options.seasons.length > 1 ? (
                  <nav aria-label="Saison wählen" className="scroll-strip mt-2 flex gap-2 overflow-x-auto pb-1">
                    <Link href={href({ saison: "" })} aria-current={!season ? "page" : undefined} className="league-chip" style={{ "--chip-color": "#94A3B8" } as AccentStyle}>Alle Saisons</Link>
                    {options.seasons.map((entry) => (
                      <Link key={entry.name} href={href({ saison: entry.name })} aria-current={season === entry.name ? "page" : undefined} className="league-chip whitespace-nowrap" style={{ "--chip-color": "#FFD24A" } as AccentStyle}>{entry.name}</Link>
                    ))}
                  </nav>
                ) : null}
              </details>

              {ranking.length ? (
                <ol className="divide-y divide-slate-800/80">
                  {ranking.slice(0, 100).map((driver, index) => {
                    const medal = index === 0 ? "text-amber-300" : index === 1 ? "text-slate-200" : index === 2 ? "text-orange-300" : "text-slate-500";
                    const driverTitlesCount = titles.get(driver.driverKey) ?? 0;
                    return (
                      <li key={driver.driverKey} className="flex items-center gap-3 py-3">
                        <span className={`w-7 shrink-0 text-right text-sm font-black tabular-nums ${medal}`}>{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            {driver.countryCode ? <CountryFlag countryCode={driver.countryCode} size="sm" /> : null}
                            <DriverLink driverKey={driver.driverKey} name={driver.driverName} className="font-bold text-white" />
                            {driverTitlesCount ? <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-black text-amber-300"><Crown size={12} />{driverTitlesCount}</span> : null}
                            {driver.driverId === null ? <span className="shrink-0 rounded-sm bg-slate-800 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em] text-slate-400">ehemalig</span> : null}
                          </div>
                          <p className="truncate text-xs text-slate-400">
                            {[plural(driver.starts, "Rennen", "Rennen"), plural(driver.wins, "Sieg", "Siege"), plural(driver.podiums, "Podium", "Podien"), driver.leagues.length ? driver.leagues.join(", ") : null].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <span className={`shrink-0 text-xl font-black tabular-nums ${index < 3 ? medal : "text-white"}`}>{formatValue(driver, category)}</span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <EmptyState title={`Noch keine Werte für „${categoryLabel}“`} description={isRate ? `Quoten erscheinen ab ${RATE_MIN_STARTS} gefahrenen Rennen.` : "In dieser Auswahl gibt es dafür noch keine Ergebnisse."} />
              )}
              {ranking.length > 100 ? <p className="text-xs text-slate-500">Die ersten 100 von {ranking.length} Fahrern.</p> : null}
            </section>
          </>
        ) : (
          <EmptyState title="Noch keine Ergebnisse" description={canImport ? "Importiere alte Saisons im Archiv oder veröffentliche Ergebnisse – dann erscheinen hier die Statistiken." : "Sobald Ergebnisse veröffentlicht oder alte Saisons importiert sind, erscheinen hier die Statistiken."} />
        )}
      </div>
    </AppLayout>
  );
}
