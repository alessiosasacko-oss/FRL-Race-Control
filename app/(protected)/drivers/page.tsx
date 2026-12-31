import Link from "next/link";
import { ArrowRight, Smartphone, Users } from "lucide-react";
import { PresenceDot } from "@/components/presence/PresenceDot";
import { getDriverPresence, presenceLabel } from "@/lib/presence/presence";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import ListFilters from "@/components/master-data/ListFilters";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import PageHeader from "@/components/ui/PageHeader";
import {
  hasPermission,
  Permission,
} from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  getDriverItems,
  getMasterDataFilterOptions,
  parseMasterDataListQuery,
} from "@/lib/master-data/queries";

type DriversPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Team colour of a row; drivers without a team get a neutral grey. */
const teamColor = (value: string | null | undefined) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#4B5563");

export default async function DriversPage({
  searchParams,
}: DriversPageProps) {
  const user = await requirePermission(Permission.ViewMasterData);
  const query = parseMasterDataListQuery(await searchParams);
  const [drivers, options, presence] = await Promise.all([
    getDriverItems(query),
    getMasterDataFilterOptions(),
    getDriverPresence(),
  ]);
  const now = Date.now();
  const canManage = hasPermission(
    user.roles,
    Permission.ManageMasterData,
  );

  return (
    <AppLayout>
      <div className="page-stack page-accent-drivers">
        <PageHeader title="Fahrerfeld" eyebrow="Paddock registry" subtitle="Alle aktiven FRL-Fahrer, Startnummern und Teamzuordnungen in einer kompakten Grid-Ansicht." icon={Users}>
          {canManage ? (
            <Link href="/admin/drivers" className="wizard-primary-button">
              Fahrer verwalten
            </Link>
          ) : null}
        </PageHeader>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Fahrer in der App">
          <div className="master-card !p-4">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><Smartphone size={14} aria-hidden="true" />In der App</p>
            <p className="mt-1 text-3xl font-black tabular-nums text-white">{presence.registered}<span className="text-lg font-bold text-slate-500"> / {presence.activeDrivers}</span></p>
            <p className="text-xs text-slate-400">aktive Fahrer registriert</p>
          </div>
          <div className="master-card !p-4">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-slate-400"><span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />Gerade online</p>
            <p className="mt-1 text-3xl font-black tabular-nums text-emerald-300">{presence.online}</p>
            <p className="text-xs text-slate-400">in den letzten 5 Minuten</p>
          </div>
          <div className="master-card col-span-2 !p-4 sm:col-span-1">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">Noch nicht drin</p>
            <p className="mt-1 text-3xl font-black tabular-nums text-amber-300">{presence.activeDrivers - presence.registered}</p>
            <p className="text-xs text-slate-400">aktive Fahrer ohne App-Anmeldung</p>
          </div>
        </section>
        <ListFilters
          action="/drivers"
          query={query}
          leagues={options.leagues}
          showActive
        />
        <section className="data-table-shell" aria-label="FRL Fahrerfeld">
          <div className="hidden grid-cols-[4rem_5rem_minmax(12rem,1.4fr)_minmax(10rem,1fr)_10rem_3rem] items-center gap-4 border-b border-slate-700/70 bg-slate-950/70 px-5 py-3 text-[0.62rem] font-bold uppercase tracking-[0.16em] text-slate-500 lg:grid">
            <span>Nr.</span><span>Fahrer</span><span>Name</span><span>Team</span><span>Status</span><span />
          </div>
          {drivers.map((driver) => (
            <Link
              key={driver.id}
              href={`/drivers/${driver.id}`}
              className="group relative isolate grid min-h-24 grid-cols-[3rem_3.5rem_minmax(0,1fr)_2.75rem] items-center gap-3 border-b border-slate-800/80 px-4 py-4 transition last:border-b-0 hover:bg-white/[0.04] lg:grid-cols-[4rem_5rem_minmax(12rem,1.4fr)_minmax(10rem,1fr)_10rem_3rem] lg:gap-4 lg:px-5"
            >
              {/* Team colour: stripe on the left edge and a soft wash behind the row. */}
              <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${teamColor(driver.team?.color)} 22%, transparent) 0%, color-mix(in srgb, ${teamColor(driver.team?.color)} 6%, transparent) 45%, transparent 75%)`, boxShadow: `inset 4px 0 0 ${teamColor(driver.team?.color)}` }} />
              <span className="font-mono text-2xl font-black italic text-white">{String(driver.number).padStart(2, "0")}</span>
              <span className="relative inline-flex w-fit rounded-full p-[2px]" style={{ background: teamColor(driver.team?.color) }}>
                <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="lg" className="!border-[var(--color-card)]" />
                <PresenceDot online={presence.byDriver.get(driver.id)?.online ?? false} />
              </span>
              <span className="min-w-0"><span className="flex items-center gap-2"><CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} size="sm" /><span className="truncate font-bold text-white">{driver.name}</span></span><span className="mt-1 block text-xs font-bold uppercase tracking-[0.12em] text-blue-300">{driver.league ? `FRL ${driver.league.code}` : "Ohne aktuelle Liga"}</span></span>
              <span className="col-start-3 flex min-w-0 items-center gap-2 text-sm text-slate-400 lg:col-start-auto">{driver.team ? <TeamLogo logoUrl={driver.team.logoUrl} teamName={driver.team.name} shortName={driver.team.shortName} primaryColor={driver.team.color} size="xs" /> : null}<span className="truncate">{driver.team?.name ?? "Ohne Team"}</span></span>
              <span className="col-start-3 min-w-0 lg:col-start-auto">
                <span className={`block text-xs font-bold uppercase tracking-wider ${driver.active ? "text-emerald-300" : "text-slate-500"}`}>{driver.active ? "Aktiv" : "Inaktiv"}</span>
                {(() => {
                  const state = presence.byDriver.get(driver.id);
                  if (!state) return null;
                  return <span className={`mt-0.5 block truncate text-[0.7rem] ${state.online ? "font-bold text-emerald-300" : state.registered ? "text-slate-400" : "text-amber-300/80"}`}>{presenceLabel(state, now).replace("Zuletzt online ", "")}</span>;
                })()}
              </span>
              <ArrowRight size={17} className="col-start-4 row-start-1 justify-self-end text-slate-600 transition group-hover:text-blue-300 lg:col-start-auto lg:row-start-auto" />
            </Link>
          ))}
        </section>
        {drivers.length === 0 ? (
          <div className="master-card text-center">
            <Users className="mx-auto text-slate-500" />
            <h2 className="mt-4 text-xl font-semibold text-white">
              Keine Fahrer gefunden
            </h2>
          </div>
        ) : null}
      </div>
    </AppLayout>
  );
}
