import Link from "next/link";
import { ArrowLeft, MessageCircle, Users } from "lucide-react";
import { notFound } from "next/navigation";
import AppLayout from "@/components/layout/AppLayout";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import CountryFlag from "@/components/ui/CountryFlag";
import TeamLogo from "@/components/teams/TeamLogo";
import { DriverLineupStatus } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getGlobalTeamDetail } from "@/lib/teams/queries";
import { LicensePointsBar, LicenseStatusBadge } from "@/components/drivers/LicensePointsCard";
import { licensePointTotals } from "@/lib/drivers/license-points-queries";
import { getPrismaClient } from "@/lib/db/prisma";
import { RACE_BAN_POINTS } from "@/lib/drivers/license-points";
import { getAppDesign } from "@/lib/design/app-design-server";
import TeamCarStage from "@/components/remake/TeamCarStage";
import TeamSponsors from "@/components/teams/TeamSponsors";
import { getTeamSponsorContracts } from "@/lib/finance/sponsor-server";
import { paintColor, teamGlow } from "@/lib/design/team-paint";

type TeamDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ seasonId?: string }>;
};

export default async function TeamDetailPage({ params, searchParams }: TeamDetailPageProps) {
  const user = await requirePermission(Permission.ViewMasterData);
  const id = Number((await params).id);
  const seasonId = Number((await searchParams).seasonId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [team, design, sponsors] = await Promise.all([
    getGlobalTeamDetail(id, Number.isInteger(seasonId) && seasonId > 0 ? seasonId : undefined),
    getAppDesign(),
    getTeamSponsorContracts(id).catch(() => []),
  ]);
  const remake = design === "remake";
  if (!team) notFound();
  const canManage = hasPermission(user.roles, Permission.ManageMasterData);
  const primaries = team.leagues.flatMap((league) => league.primaryDrivers);
  const substitutes = team.leagues.flatMap((league) => league.substitutes);
  const teamDrivers = [...new Map([...primaries, ...substitutes].map((driver) => [driver.id, driver])).values()];
  const licenseTotals = team.season
    ? await licensePointTotals(getPrismaClient(), team.season.id, teamDrivers.map((driver) => driver.id))
    : new Map<number, number>();
  const penalised = teamDrivers
    .map((driver) => ({ driver, points: licenseTotals.get(driver.id) ?? 0 }))
    .filter(({ points }) => points > 0)
    .sort((left, right) => right.points - left.points);

  return (
    <AppLayout>
      <div className="page-stack page-accent-teams">
        {remake ? (
          <section className="remake-page relative isolate overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)]" style={{ borderTop: `5px solid ${paintColor(team.color)}` }}>
            <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: teamGlow(paintColor(team.color), "top-right", 38) }} />
            <div className="flex items-center justify-between gap-2 px-3 pt-2">
              <Link href="/teams" className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-[var(--color-text-muted)] hover:text-white"><ArrowLeft size={16} aria-hidden="true" /> Teams</Link>
              {canManage ? <Link href="/admin/teams" className="wizard-secondary-button min-h-11">Team verwalten</Link> : null}
            </div>
            <TeamCarStage team={team} className="h-52 sm:h-72" />
            <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:justify-between sm:px-7 sm:pb-7">
              <div className="flex min-w-0 items-center gap-4">
                <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="lg" priority />
                <div className="min-w-0">
                  <p className="text-sm text-[var(--color-text-muted)]">{team.season?.name ?? "Keine Saison"}{team.archived ? " · Archiviert" : ""}</p>
                  <h1 className="break-words text-[2.2rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">{team.name}</h1>
                </div>
              </div>
              <form action={`/teams/${id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><select name="seasonId" defaultValue={team.season?.id ?? ""} aria-label="Saison" className="form-control min-h-11 !rounded-full !py-2">{team.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}</select><button className="wizard-secondary-button min-h-11">Saison</button></form>
            </div>
            <dl className="grid grid-cols-2 border-t border-[var(--color-border)] sm:grid-cols-4">
              {([["Stammfahrer", primaries.length], ["Ersatzfahrer", substitutes.length], ["Ligen", team.leagues.filter((league) => league.primaryDrivers.length || league.substitutes.length).length], ["Teamchef", <>{team.principalName}{team.coPrincipalName ? <span className="block truncate text-xs font-semibold text-[var(--color-text-muted)]">Co-Teamchef: {team.coPrincipalName}</span> : null}</>]] as Array<[string, React.ReactNode]>).map(([label, value]) => (
                <div key={label} className="min-w-0 border-[var(--color-border)] px-5 py-3 odd:border-r sm:border-r sm:last:border-r-0"><dt className="text-xs text-[var(--color-text-muted)]">{label}</dt><dd className="m-0 truncate text-xl font-extrabold">{value}</dd></div>
              ))}
            </dl>
          </section>
        ) : (
          <>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Link href="/teams" className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-400"><ArrowLeft size={16} />Zur Teamübersicht</Link>
          {canManage ? <Link href="/admin/teams" className="wizard-primary-button">Team verwalten</Link> : null}
        </div>
        <section className="master-card overflow-hidden p-0">
          <div className="h-2" style={{ backgroundColor: team.color }} />
          <div className="p-5 sm:p-7 lg:p-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex items-center gap-4">
                <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="lg" priority />
                <div><p className="eyebrow">{team.season?.name ?? "Keine Saison"}</p><div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="break-words text-3xl font-black text-white sm:text-4xl">{team.name}</h1>{team.archived ? <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-200">Archiviert</span> : null}</div><p className="mt-1 font-mono text-slate-400">{team.shortName}</p></div>
              </div>
              <form action={`/teams/${id}`} className="grid gap-2 sm:grid-cols-[1fr_auto]"><select name="seasonId" defaultValue={team.season?.id ?? ""} className="form-control">{team.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}</select><button className="wizard-secondary-button">Saison</button></form>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="Stammfahrer" value={primaries.length} /><Metric label="Ersatzfahrer" value={substitutes.length} /><Metric label="Ligen" value={team.leagues.filter((league) => league.primaryDrivers.length || league.substitutes.length).length} /><Metric label="Teamchef" value={<>{team.principalName}{team.coPrincipalName ? <span className="mt-1 block text-xs font-semibold text-slate-400">Co-Teamchef: {team.coPrincipalName}</span> : null}</>} />
            </div>
          </div>
        </section>

          </>
        )}

        <TeamSponsors sponsors={sponsors} />

        <section>
          <div className="mb-4 flex items-center gap-2"><Users size={21} className="text-blue-300" /><h2 className="text-2xl font-black text-white">Besetzung F1 bis F6</h2></div>
          <div className="grid gap-4 lg:grid-cols-2">
            {team.leagues.map((league) => (
              <details key={league.id} className="surface-panel group" open={league.primaryDrivers.length > 0 || league.substitutes.length > 0}>
                <summary className="flex min-h-14 cursor-pointer items-center justify-between px-5"><strong className="text-lg text-white">{league.code} · {league.primaryDrivers.length}/2 Stammplätze</strong><span className="text-xs text-slate-500">{league.substitutes.length} Ersatz</span></summary>
                <div className="space-y-4 border-t border-slate-800 p-5">
                  <LineupGroup title="Stammfahrer" drivers={league.primaryDrivers} />
                  {Array.from({ length: Math.max(0, 2 - league.primaryDrivers.length) }, (_, index) => <div key={index} className="rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-500">Noch kein Fahrer zugeordnet</div>)}
                  <LineupGroup title="Ersatzfahrer" drivers={league.substitutes} empty="Keine Ersatzfahrer" />
                </div>
              </details>
            ))}
          </div>
        </section>

        <section className="surface-panel p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-black uppercase text-white">Strafpunkte im Team</h2>
          <p className="mt-1 text-sm text-slate-400">Pro Saison gesammelt · ab 6 Punkten Quali-Sperre, ab 10 Punkten Rennsperre.</p>
          {penalised.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {penalised.map(({ driver, points }) => (
                <li key={driver.id}>
                  <Link href={`/drivers/${driver.id}`} className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md bg-white/[0.03] px-3 py-2.5 transition hover:bg-white/[0.06] sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto_auto]">
                    <span className="truncate font-bold text-white">{driver.name}</span>
                    <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"><LicensePointsBar points={points} /></span>
                    <span className="text-right font-black tabular-nums text-white">{points}/{RACE_BAN_POINTS}</span>
                    <span className="hidden sm:block"><LicenseStatusBadge points={points} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-400">Kein Fahrer dieses Teams hat in dieser Saison Strafpunkte.</p>
          )}
        </section>

        <aside className="surface-panel p-5"><MessageCircle size={21} className="text-blue-300" /><h2 className="mt-3 font-bold text-white">Teamchef</h2><p className="mt-2 text-sm text-slate-400">{team.principalName}</p>{team.coPrincipalName ? <><h2 className="mt-4 font-bold text-white">Co-Teamchef</h2><p className="mt-2 text-sm text-slate-400">{team.coPrincipalName}</p></> : null}</aside>
      </div>
    </AppLayout>
  );
}

type DetailDriver = NonNullable<Awaited<ReturnType<typeof getGlobalTeamDetail>>>["leagues"][number]["primaryDrivers"][number];

function LineupGroup({ title, drivers, empty }: { title: string; drivers: DetailDriver[]; empty?: string }) {
  return <div><h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h3><div className="space-y-2">{drivers.map((driver) => <Link key={driver.id} href={`/drivers/${driver.id}`} className="flex min-h-16 min-w-0 items-center justify-between gap-3 overflow-hidden rounded-xl bg-slate-950/45 px-3 sm:px-4"><span className="flex min-w-0 items-center gap-3"><DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="md" /><span className="min-w-0"><span className="flex items-center gap-2"><CountryFlag countryCode={driver.countryCode} size="sm" /><span className="truncate font-semibold text-white">{driver.name}</span></span><span className="mt-1 block text-xs text-slate-500">Fahrer #{driver.number}</span></span></span><span className={driver.active ? "shrink-0 text-xs text-emerald-300" : "shrink-0 text-xs text-slate-500"}>{driver.lineupStatus === DriverLineupStatus.Primary ? "Stamm" : "Ersatz"}</span></Link>)}{drivers.length === 0 && empty ? <p className="text-sm text-slate-600">{empty}</p> : null}</div></div>;
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-xl border border-slate-800 bg-slate-950/35 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-words font-bold text-white">{value}</p></div>;
}
