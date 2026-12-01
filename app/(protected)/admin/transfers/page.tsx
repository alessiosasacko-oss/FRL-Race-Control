import Link from "next/link";
import { ArrowRightLeft, BadgeEuro, History } from "lucide-react";
import FinanceTransferForm from "@/components/finance/FinanceTransferForm";
import MarketValueEditor from "@/components/finance/MarketValueEditor";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMarketValueData } from "@/lib/finance/market-value-server";
import { formatMarketValue } from "@/lib/finance/market-values";
import { getTransferMarketData } from "@/lib/finance/transfer-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function positiveInteger(value: string | string[] | undefined): number | undefined {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

const euro = (value: string) => `${new Intl.NumberFormat("de-DE").format(BigInt(value))} €`;
const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

export default async function TransferMarketPage({ searchParams }: Props) {
  await requirePermission(Permission.ManageFinance);
  const raw = await searchParams;
  const tab = raw.tab === "marktwerte" ? "marktwerte" : "transfers";
  const tabs = [
    { key: "transfers", label: "Transfers", icon: ArrowRightLeft, href: "/admin/transfers" },
    { key: "marktwerte", label: "Marktwerte", icon: BadgeEuro, href: "/admin/transfers?tab=marktwerte" },
  ] as const;

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Transfermarkt" subtitle="Fahrer kaufen und verkaufen, Ablösen und Vertragsauflösungen buchen, Marktwerte je Liga pflegen." eyebrow="Transfers" icon={ArrowRightLeft} backHref="/admin" backLabel="Zurück zur Administration" />

        <nav aria-label="Transfermarkt-Bereiche" className="flex gap-2 overflow-x-auto">
          {tabs.map((entry) => {
            const Icon = entry.icon;
            const active = entry.key === tab;
            return (
              <Link key={entry.key} href={entry.href} aria-current={active ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-bold ${active ? "border-blue-500/60 bg-blue-500/15 text-white" : "border-slate-800 text-slate-400 hover:text-white"}`}>
                <Icon size={16} />{entry.label}
              </Link>
            );
          })}
        </nav>

        {tab === "marktwerte" ? <MarketValuesTab /> : <TransfersTab seasonId={positiveInteger(raw.seasonId)} leagueId={positiveInteger(raw.leagueId)} />}
      </div>
    </AppLayout>
  );
}

async function MarketValuesTab() {
  const leagues = await getMarketValueData();
  return (
    <>
      <p className="text-sm text-slate-400">Pro Liga eine Spanne festlegen (z. B. 8–12 Mio. €) und jedem Fahrer seinen Marktwert geben. Beim Fahrerkauf wird der Marktwert automatisch übernommen.</p>
      {leagues.length > 0 ? leagues.map((league) => <MarketValueEditor key={league.id} league={league} />) : <div className="master-card text-slate-400">Noch keine aktiven Ligen.</div>}
    </>
  );
}

async function TransfersTab({ seasonId, leagueId }: { seasonId?: number; leagueId?: number }) {
  const data = await getTransferMarketData({ seasonId, leagueId });
  const leagueCodes = new Map(data.leagues.map((league) => [league.id, league.code]));
  return (
    <>
      <form action="/admin/transfers" className="master-card grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <label className="master-label">Saison<select name="seasonId" defaultValue={data.season?.id ?? ""} className="form-control mt-2 min-h-11">{data.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}{season.isCurrent ? " (aktuell)" : ""}</option>)}</select></label>
        <label className="master-label">Liga<select name="leagueId" defaultValue={data.league?.id ?? ""} className="form-control mt-2 min-h-11">{data.leagues.map((league) => <option key={league.id} value={league.id}>FRL {league.code}</option>)}</select></label>
        <button className="wizard-primary-button min-h-11 px-6">Anzeigen</button>
      </form>

      {data.season && data.league ? (
        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          <FinanceTransferForm key={`${data.season.id}-${data.league.id}`} context={{ leagueId: data.league.id, seasonId: data.season.id }} teams={data.teams} drivers={data.drivers} />

          <section className="master-card min-w-0">
            <div className="flex items-start gap-3"><History className="mt-1 text-slate-400" /><div><h2 className="text-lg font-bold text-white">Letzte Transfers · {data.season.name}</h2><p className="mt-1 text-sm text-slate-400">Alle Ligen dieser Saison. Das Geld ist direkt auf den Teamkonten gebucht.</p></div></div>
            <ul className="mt-5 divide-y divide-slate-800 rounded-2xl border border-slate-800">
              {data.history.map((transfer) => (
                <li key={transfer.key} className="px-3 py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 font-bold text-white">{transfer.kind}{transfer.driver ? ` · ${transfer.driver}` : ""}</p>
                    <span className="shrink-0 font-black tabular-nums text-amber-300">{euro(transfer.amountEuro)}</span>
                  </div>
                  <p className="mt-1 text-slate-300">{transfer.payer ?? "?"}{transfer.receiver ? ` → ${transfer.receiver}` : " zahlt"}</p>
                  <p className="mt-1 text-xs text-slate-500">FRL {leagueCodes.get(transfer.leagueId) ?? "?"} · {dateFormat.format(new Date(transfer.createdAt))}{transfer.actor ? ` · ${transfer.actor}` : ""}{transfer.note ? ` · ${transfer.note}` : ""}</p>
                </li>
              ))}
              {data.history.length === 0 ? <li className="px-3 py-4 text-sm text-slate-400">Noch keine Transfers in dieser Saison.</li> : null}
            </ul>
            {data.drivers.some((driver) => driver.marketValueEuro) ? null : <p className="mt-4 text-xs text-slate-500">Tipp: Unter „Marktwerte“ kannst du jedem Fahrer einen Wert geben – beim Fahrerkauf wird er dann automatisch eingesetzt.</p>}
          </section>

          <section className="master-card min-w-0 xl:col-span-2">
            <h2 className="text-lg font-bold text-white">Fahrer FRL {data.league.code} · Marktwerte</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {data.drivers.map((driver) => (
                <li key={driver.id} className="flex items-baseline justify-between gap-3 rounded-xl border border-slate-800 px-3 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-semibold text-white">{driver.name}</span><span className="block truncate text-xs text-slate-500">{driver.teamName ?? "Kein Team"}</span></span>
                  <span className="shrink-0 font-bold tabular-nums text-slate-200">{formatMarketValue(driver.marketValueEuro)}</span>
                </li>
              ))}
              {data.drivers.length === 0 ? <li className="text-sm text-slate-400">Keine aktiven Fahrer in dieser Liga.</li> : null}
            </ul>
          </section>
        </div>
      ) : <div className="master-card text-slate-400">Lege zuerst eine Saison mit Ligen an – Transfers werden immer einer Saison zugeordnet.</div>}
    </>
  );
}
