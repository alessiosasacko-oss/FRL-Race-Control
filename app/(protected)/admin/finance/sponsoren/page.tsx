import { Handshake } from "lucide-react";
import { SponsorCatalog, SponsorPayoutPanel, TeamSponsorCard } from "@/components/finance/SponsorAdmin";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getSponsorAdminData } from "@/lib/finance/sponsor-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SponsorAdminPage({ searchParams }: Props) {
  await requirePermission(Permission.ManageFinance);
  const raw = await searchParams;
  const requested = Number(Array.isArray(raw.seasonId) ? raw.seasonId[0] : raw.seasonId);
  const data = await getSponsorAdminData(Number.isInteger(requested) && requested > 0 ? requested : undefined);
  const teamNames = Object.fromEntries(data.organizations.map((team) => [team.id, team.name]));

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Sponsoren" subtitle="Haupt- und Nebensponsoren pro Team und Saison – mit Prämien für Siege, Podien und WM-Platzierungen." eyebrow="Finance control" icon={Handshake} backHref={data.season ? `/admin/finance?seasonId=${data.season.id}` : "/admin/finance"} backLabel="Zurück zum Finanzsystem" />

        {data.seasons.length > 1 ? (
          <form action="/admin/finance/sponsoren" className="master-card grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="master-label">Saison<select name="seasonId" defaultValue={data.season?.id ?? ""} className="form-control mt-2 min-h-11">{data.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}{season.isCurrent ? " (aktuell)" : ""}</option>)}</select></label>
            <button className="wizard-primary-button min-h-11 px-6">Anzeigen</button>
          </form>
        ) : null}

        {data.season ? (
          <>
            <div className="grid min-w-0 gap-5 xl:grid-cols-2">
              <SponsorCatalog sponsors={data.sponsors} />
              <SponsorPayoutPanel seasonId={data.season.id} due={data.due} dueSeasonEnd={data.dueSeasonEnd} teamNames={teamNames} />
            </div>
            <section className="min-w-0">
              <h2 className="mb-3 text-lg font-bold text-white">Teams · {data.season.name}</h2>
              {data.organizations.length > 0 ? (
                <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                  {data.organizations.map((team) => (
                    <TeamSponsorCard key={team.id} team={team} contracts={data.contracts.filter((contract) => contract.organizationId === team.id)} sponsors={data.sponsors} leagues={data.leagues} seasonId={data.season!.id} />
                  ))}
                </div>
              ) : <div className="master-card text-sm text-slate-400">Noch keine Teams angelegt.</div>}
            </section>
          </>
        ) : <div className="master-card text-slate-400">Lege zuerst eine Saison an – Sponsorverträge gelten immer für eine Saison.</div>}
      </div>
    </AppLayout>
  );
}
