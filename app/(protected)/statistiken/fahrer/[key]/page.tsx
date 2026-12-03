import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3, Crown, UserRound } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { countryName } from "@/lib/countries";
import {
  aggregateDriverStats,
  buildChampions,
  driverKeyFromSlug,
  driverSeasons,
} from "@/lib/stats/aggregate";
import { loadLiveChampionships, loadStatsEntries } from "@/lib/stats/queries";

export const metadata = { title: "Fahrerstatistik" };

type PageProps = { params: Promise<{ key: string }> };

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });

function Metric({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border p-3 ${highlight ? "border-amber-400/40 bg-amber-400/10" : "border-slate-800 bg-white/[0.02]"}`}>
      <p className="truncate text-[0.62rem] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-xl font-black tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{value}</p>
    </div>
  );
}

/** Statistics of one driver across every season and league (also for former drivers). */
export default async function DriverStatisticsPage({ params }: PageProps) {
  await requirePermission(Permission.ViewChampionship);
  const { key } = await params;
  const driverKey = driverKeyFromSlug(key);
  if (!driverKey) notFound();

  const [entries, live] = await Promise.all([loadStatsEntries(), loadLiveChampionships()]);
  const own = entries.filter((entry) => entry.driverKey === driverKey);
  if (!own.length) notFound();

  const [stats] = aggregateDriverStats(own);
  const champions = buildChampions(entries.filter((entry) => entry.raceKey.startsWith("a:")), live).filter((champion) => champion.kind === "driver" && champion.key === driverKey);
  const titles = champions.filter((champion) => champion.finished);
  const seasons = driverSeasons(entries, driverKey, live);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title={stats.driverName}
          eyebrow={stats.driverId === null ? "Fahrerstatistik · ehemaliger Fahrer" : "Fahrerstatistik"}
          subtitle={[
            stats.countryCode ? countryName(stats.countryCode) : null,
            `${plural(stats.seasons, "Saison", "Saisons")}`,
            stats.leagues.length ? `Ligen: ${stats.leagues.join(", ")}` : null,
          ].filter(Boolean).join(" · ")}
          icon={BarChart3}
          backHref="/statistiken"
          backLabel="Zur Gesamtstatistik"
        >
          {stats.driverId ? <Link href={`/drivers/${stats.driverId}`} className="wizard-secondary-button"><UserRound size={17} />Fahrerprofil</Link> : null}
        </PageHeader>

        {stats.countryCode ? (
          <p className="-mt-2"><CountryFlag countryCode={stats.countryCode} size="md" showLabel className="text-sm font-semibold text-slate-300" /></p>
        ) : null}

        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Metric label="WM-Titel" value={number.format(titles.length)} highlight={titles.length > 0} />
          <Metric label="Rennen" value={number.format(stats.starts)} />
          <Metric label="Siege" value={number.format(stats.wins)} />
          <Metric label="Podien" value={number.format(stats.podiums)} />
          <Metric label="Poles" value={number.format(stats.poles)} />
          <Metric label="Schnellste Runden" value={number.format(stats.fastestLaps)} />
          <Metric label="Punkte" value={number.format(stats.points)} />
          <Metric label="Siegquote" value={stats.starts ? percent.format(stats.winRate) : "–"} />
          <Metric label="Podiumsquote" value={stats.starts ? percent.format(stats.podiumRate) : "–"} />
          <Metric label="Ø Platz" value={stats.averageFinish !== null ? number.format(stats.averageFinish) : "–"} />
          <Metric label="Bestes Ergebnis" value={stats.bestFinish ? `P${stats.bestFinish}` : "–"} />
          <Metric label="Ausfälle" value={number.format(stats.dnfs)} />
        </section>

        {champions.length ? (
          <section className="master-card min-w-0 space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-black text-white"><Crown size={19} className="text-amber-300" />Titel</h2>
            <ul className="flex flex-wrap gap-2">
              {champions.map((champion) => (
                <li key={`${champion.season}-${champion.league}`} className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${champion.finished ? "border-amber-400/40 bg-amber-400/10 text-amber-100" : "border-slate-700 text-slate-300"}`}>
                  {champion.season} · {champion.league}{champion.finished ? "" : " (führt aktuell)"}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="master-card min-w-0 space-y-3">
          <h2 className="text-lg font-black text-white">Saison für Saison</h2>
          <div className="scroll-strip -mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-slate-500">
                  <th className="py-2 pr-3">Saison</th>
                  <th className="py-2 pr-3">Liga</th>
                  <th className="py-2 pr-3">Team</th>
                  <th className="py-2 pr-3 text-right">WM-Platz</th>
                  <th className="py-2 pr-3 text-right">Rennen</th>
                  <th className="py-2 pr-3 text-right">Siege</th>
                  <th className="py-2 pr-3 text-right">Podien</th>
                  <th className="py-2 pr-3 text-right">Poles</th>
                  <th className="py-2 pr-3 text-right">SR</th>
                  <th className="py-2 text-right">Punkte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {seasons.map((row) => (
                  <tr key={`${row.season}-${row.league}`}>
                    <td className="py-2.5 pr-3 font-bold text-white">{row.season}</td>
                    <td className="py-2.5 pr-3 text-slate-300">{row.league}</td>
                    <td className="max-w-[12rem] truncate py-2.5 pr-3 text-slate-300">{row.teams.join(", ") || "–"}</td>
                    <td className={`py-2.5 pr-3 text-right font-black tabular-nums ${row.championshipPosition === 1 ? "text-amber-300" : "text-white"}`}>
                      {row.championshipPosition ? `P${row.championshipPosition}` : "–"}{row.finished ? "" : <span className="ml-1 text-[0.6rem] font-bold uppercase text-slate-500">läuft</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{row.starts}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{row.wins}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{row.podiums}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{row.poles}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{row.fastestLaps}</td>
                    <td className="py-2.5 text-right font-bold tabular-nums">{number.format(row.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {stats.teams.length ? <p className="text-xs text-slate-500">Teams: {stats.teams.join(", ")}</p> : null}
        </section>
      </div>
    </AppLayout>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${number.format(count)} ${count === 1 ? one : many}`;
}
