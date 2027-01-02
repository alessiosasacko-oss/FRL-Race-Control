import Link from "next/link";
import { GitMerge, Pencil, Plus, Power, Search, Trash2 } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import LiveMutationSignal from "@/components/live/LiveMutationSignal";
import DriverForm from "@/components/master-data/DriverForm";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import CountryFlag from "@/components/ui/CountryFlag";
import { findDuplicatePairs } from "@/lib/drivers/duplicates";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  getDriverItems,
  getDriverFormOptions,
} from "@/lib/master-data/queries";

const allDriversQuery = { q: "", active: "all" as const };

type DriverAdminPageProps = {
  searchParams: Promise<{ notice?: string; q?: string }>;
};

/** Search by name, number, league or team – case and accents don't matter. */
const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default async function DriverAdminPage({ searchParams }: DriverAdminPageProps) {
  await requirePermission(Permission.ManageMasterData);
  const { notice, q: rawQuery } = await searchParams;
  const query = (rawQuery ?? "").trim().slice(0, 80);
  const [drivers, options] = await Promise.all([
    getDriverItems(allDriversQuery),
    getDriverFormOptions(),
  ]);
  // Likely duplicates (e.g. "Finn Sinnclair" next to "Finn Sinclair"): hint on the entry, merging on its own page.
  const pairs = findDuplicatePairs(drivers.map((driver) => ({ ...driver, leagueId: driver.league?.id ?? null })));
  const twins = new Map<number, string[]>();
  for (const { keep, remove } of pairs) {
    twins.set(keep.id, [...(twins.get(keep.id) ?? []), `#${remove.number} ${remove.name}`]);
    twins.set(remove.id, [...(twins.get(remove.id) ?? []), `#${keep.number} ${keep.name}`]);
  }
  const needle = fold(query);
  const shown = needle
    ? drivers.filter((driver) => fold([driver.name, String(driver.number), driver.league?.code ?? "", driver.team?.name ?? ""].join(" ")).includes(needle))
    : drivers;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-white">
            Fahrer verwalten
          </h1>
          <p className="mt-2 text-slate-400">
            Fahrerprofile, Discord-Verknüpfung und sportliche Zuordnung.
          </p>
        </div>
        {notice === "deleted" ? (
          <>
            <LiveMutationSignal scopes={["drivers", "teams", "championship"]} clearQueryParameter="notice" />
            <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-200">
              Der Fahrer wurde endgültig gelöscht. Ein verknüpftes Benutzerkonto ist erhalten geblieben.
            </p>
          </>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/admin/drivers/doppelte" className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 font-bold transition ${pairs.length ? "border-amber-500/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20" : "border-slate-800 bg-slate-900/40 text-slate-300 hover:text-white"}`}>
            <span className="flex items-center gap-2"><GitMerge size={18} aria-hidden="true" /> Doppelte Fahrer zusammenführen</span>
            <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-black tabular-nums ${pairs.length ? "bg-amber-400 text-black" : "bg-slate-800 text-slate-300"}`}>{pairs.length}</span>
          </Link>
          <details className="group rounded-2xl border border-slate-800 bg-slate-900/40 open:sm:col-span-2">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 font-bold text-white [&::-webkit-details-marker]:hidden">
              <Plus size={18} aria-hidden="true" className="transition group-open:rotate-45" /> Neuen Fahrer hinzufügen
            </summary>
            <div className="border-t border-slate-800 p-4 sm:p-5">
              <DriverForm options={options} />
            </div>
          </details>
        </div>
        <form action="/admin/drivers" role="search" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <label className="relative block min-w-0">
            <span className="sr-only">Fahrer suchen</span>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input name="q" defaultValue={query} placeholder="Name, Nummer, Liga oder Team" className="form-control min-h-11 !rounded-full !py-2 pl-10" />
          </label>
          <button className="wizard-secondary-button min-h-11 !px-4">Suchen</button>
        </form>
        {query ? (
          <p className="text-sm text-slate-400">
            {shown.length} {shown.length === 1 ? "Treffer" : "Treffer"} für „{query}“ · <Link href="/admin/drivers" className="font-semibold text-blue-300 hover:text-blue-200">Alle zeigen</Link>
          </p>
        ) : null}
        <div className="space-y-4">
          {shown.map((driver) => (
            <details key={driver.id} className="master-card">
              <summary className="cursor-pointer list-none">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="md" />
                    <div className="min-w-0">
                    <h2 className="font-semibold text-white">
                      <span className="inline-flex items-center gap-2"><CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} size="sm" />#{driver.number} {driver.name}</span>
                    </h2>
                    {twins.get(driver.id)?.length ? (
                      <p className="mt-1 text-xs font-semibold text-amber-200">Mögliches Doppel: {twins.get(driver.id)!.join(", ")}</p>
                    ) : null}
                    <p className="mt-1 text-sm text-slate-400">
                      {driver.league?.code ?? "Ohne aktuelle Liga"} · {driver.team?.name ?? "Ohne Team"}
                      {driver.assignment ? ` · ${driver.assignment.season.name} · ${driver.assignment.lineupStatus === "PRIMARY" ? "Stammfahrer" : "Ersatzfahrer"}` : ""}
                    </p>
                    </div>
                  </div>
                  <span className={driver.active ? "text-green-300" : "text-slate-500"}>
                    {driver.active ? "Aktiv" : "Inaktiv"}
                  </span>
                </div>
              </summary>
              <nav aria-label={`Aktionen für ${driver.name}`} className="mt-4 grid gap-2 border-t border-slate-800 pt-4 sm:grid-cols-3">
                <Link href={`/admin/drivers/${driver.id}#edit`} className="wizard-secondary-button min-h-11 w-full"><Pencil size={17} />Bearbeiten</Link>
                <Link href={`/admin/drivers/${driver.id}#danger-zone`} className="wizard-secondary-button min-h-11 w-full"><Power size={17} />{driver.active ? "Deaktivieren" : "Reaktivieren"}</Link>
                <Link href={`/admin/drivers/${driver.id}#danger-zone`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 font-bold text-red-200 hover:bg-red-500/20"><Trash2 size={17} />Fahrer löschen</Link>
              </nav>
              {/* Editing happens on the driver's own page: one form per driver here made the list several MB heavy. */}
              <div className="mt-4">
                {driver.diagnostics.length > 0 ? (
                  <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">
                    <strong>Zuordnungsdiagnose</strong>
                    <ul className="mt-2 space-y-1">
                      {driver.diagnostics.map((diagnostic) => (
                        <li key={diagnostic}>• {diagnostic}</li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-amber-200/80">
                      Widersprüchliche Werte werden nicht geraten. Eine bestätigte Auswahl im Formular normalisiert die Legacy-Felder sicher.
                    </p>
                  </div>
                ) : null}
              </div>
            </details>
          ))}
        </div>
        {shown.length === 0 ? (
          <div className="master-card text-center text-slate-400">
            {query ? "Kein Fahrer gefunden." : "Noch keine Fahrer vorhanden."}
          </div>
        ) : null}
      </div>
    </AppLayout>
  );
}
