import { Handshake } from "lucide-react";
import SponsorBulkEditor from "@/components/finance/SponsorBulkEditor";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getSponsorAdminData } from "@/lib/finance/sponsor-server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Full page to add many sponsors at once (picture, team, season target, bonuses). */
export default async function NewSponsorsPage({ searchParams }: Props) {
  await requirePermission(Permission.ManageSponsors);
  const raw = await searchParams;
  const requested = Number(Array.isArray(raw.seasonId) ? raw.seasonId[0] : raw.seasonId);
  const data = await getSponsorAdminData(Number.isInteger(requested) && requested > 0 ? requested : undefined);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Sponsoren hinzufügen" subtitle="Lege mehrere Sponsoren auf einmal an – mit Bild, Team, Saisonziel, Budget und Verlust bei Verfehlen." eyebrow="Sponsoren" icon={Handshake} backHref={`/admin/sponsoren${data.season ? `?seasonId=${data.season.id}` : ""}`} backLabel="Zurück zu den Sponsoren" />
        {data.season ? (
          <SponsorBulkEditor
            seasonId={data.season.id}
            seasonName={data.season.name}
            teams={data.organizations.map((team) => ({ id: team.id, name: team.name, color: team.color }))}
            leagues={data.leagues}
            existingNames={data.sponsors.map((sponsor) => sponsor.name)}
          />
        ) : <div className="master-card text-slate-400">Lege zuerst eine Saison an – Sponsoren gelten immer für eine Saison.</div>}
      </div>
    </AppLayout>
  );
}
