import { Handshake } from "lucide-react";
import { SponsorBoard, SponsorPayoutPanel } from "@/components/finance/SponsorAdmin";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getSponsorAdminData } from "@/lib/finance/sponsor-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SponsorAdminPage({ searchParams }: Props) {
  const user = await requirePermission(Permission.ManageFinance);
  const canEdit = hasPermission(user.roles, Permission.ManageSponsors);
  const raw = await searchParams;
  const requested = Number(Array.isArray(raw.seasonId) ? raw.seasonId[0] : raw.seasonId);
  const data = await getSponsorAdminData(Number.isInteger(requested) && requested > 0 ? requested : undefined);
  const teamNames = Object.fromEntries(data.organizations.map((team) => [team.id, team.name]));

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Sponsoren" subtitle="Haupt- und Nebensponsoren mit ihren Zielen und Prämien – alles auf einen Blick. Hat ein Teamchef einen Sponsor ausgesucht, wird er dem Team zugewiesen; das Sponsorgeld landet dann direkt auf dem Teamkonto." eyebrow="Sponsoren" icon={Handshake} backHref="/admin" backLabel="Zurück zur Administration" />

        {data.seasons.length > 1 ? (
          <form action="/admin/sponsoren" className="flex flex-wrap items-end gap-3">
            <label className="master-label min-w-[14rem]">Saison<select name="seasonId" defaultValue={data.season?.id ?? ""} className="form-control mt-2 min-h-11 w-full">{data.seasons.map((season) => <option key={season.id} value={season.id}>{season.name}{season.isCurrent ? " (aktuell)" : ""}</option>)}</select></label>
            <button className="wizard-secondary-button min-h-11 px-5">Anzeigen</button>
          </form>
        ) : null}

        {data.season ? (
          <>
            <SponsorBoard
              seasonId={data.season.id}
              seasonName={data.season.name}
              sponsors={data.sponsors}
              teams={data.organizations}
              leagues={data.leagues}
              summary={data.summary}
              canEdit={canEdit}
            />
            <SponsorPayoutPanel seasonId={data.season.id} due={data.due} dueSeasonEnd={data.dueSeasonEnd} teamNames={teamNames} />
          </>
        ) : <div className="master-card text-slate-400">Lege zuerst eine Saison an – Sponsoren gelten immer für eine Saison.</div>}
      </div>
    </AppLayout>
  );
}
