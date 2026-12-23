import Link from "next/link";
import { Calculator } from "lucide-react";
import WeekendFinanceBoard from "@/components/finance/WeekendFinanceBoard";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getWeekendFinanceData } from "@/lib/finance/weekend-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function id(value: string | string[] | undefined): number | undefined {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
}

/** Rennwochenende abrechnen – one page per weekend for all leagues. */
export default async function WeekendFinancePage({ searchParams }: Props) {
  await requirePermission(Permission.ManageFinance);
  const raw = await searchParams;
  const data = await getWeekendFinanceData(id(raw.seasonId), id(raw.raceId));
  const seasonQuery = data.season ? `seasonId=${data.season.id}&` : "";

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Rennwochenende abrechnen" subtitle="Plus und Minus kommen automatisch aus dem Ergebnis. Du tippst nur noch die Schäden an und rechnest das Wochenende für alle Ligen auf einmal ab." eyebrow="Finanzen" icon={Calculator} backHref="/admin/finance" backLabel="Zurück zu den Finanzen" />

        {data.seasons.length > 1 ? (
          <form action="/admin/finance/rennen" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:max-w-md">
            <label><span className="sr-only">Saison</span><select name="seasonId" defaultValue={data.season?.id ?? ""} className="form-control min-h-11 w-full">{data.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}{season.isCurrent ? " (aktuell)" : ""}</option>)}</select></label>
            <button className="wizard-secondary-button min-h-11 px-4">Laden</button>
          </form>
        ) : null}

        {data.races.length ? (
          <nav aria-label="Rennwochenende wählen" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {data.races.map((race) => {
              const done = race.published > 0 && race.settled >= race.published;
              const partial = race.settled > 0 && !done;
              const active = race.id === data.race?.id;
              return (
                <Link key={race.id} href={`/admin/finance/rennen?${seasonQuery}raceId=${race.id}`} aria-current={active ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-bold ${active ? "border-sky-400/60 bg-sky-500/15 text-white" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>
                  <span className={`size-2 rounded-full ${done ? "bg-emerald-400" : partial ? "bg-amber-400" : race.published ? "bg-sky-400" : "bg-slate-600"}`} aria-hidden="true" />
                  R{String(race.round).padStart(2, "0")}
                  <span className="hidden font-normal text-slate-400 sm:inline">{race.name.replace(/ Grand Prix$/, "")}</span>
                </Link>
              );
            })}
          </nav>
        ) : null}

        {data.race ? (
          <WeekendFinanceBoard
            key={data.race.id}
            raceId={data.race.id}
            raceLabel={`R${String(data.race.round).padStart(2, "0")} ${data.race.name}`}
            leagues={data.leagues}
            teams={data.teams}
            prices={data.damagePrices}
            canEdit
          />
        ) : <div className="master-card text-slate-400">In dieser Saison gibt es noch keine Rennen.</div>}
      </div>
    </AppLayout>
  );
}
