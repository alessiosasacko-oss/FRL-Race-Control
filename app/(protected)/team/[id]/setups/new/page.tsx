import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import TeamSetupForm from "@/components/teams/TeamSetupForm";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getSetupTracks, requireTeamAccess } from "@/lib/teams/setup-queries";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewTeamSetupPage({ params, searchParams }: Props) {
  const user = await requireAuthenticatedUser();
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0) notFound();
  const { organization } = await requireTeamAccess(user, organizationId);
  const rawTrack = (await searchParams).trackId;
  const defaultTrackId = Number(Array.isArray(rawTrack) ? rawTrack[0] : rawTrack) || undefined;
  const tracks = await getSetupTracks();

  return (
    <AppLayout>
      <div className="page-stack" style={{ "--page-accent": organization.color } as CSSProperties & Record<`--${string}`, string>}>
        <PageHeader
          title="Neues Setup"
          eyebrow={organization.name}
          icon={Plus}
          backHref={`/team/${organizationId}`}
          backLabel="Zurück zum Team-Bereich"
        />
        <TeamSetupForm organizationId={organizationId} tracks={tracks} defaultTrackId={defaultTrackId} />
      </div>
    </AppLayout>
  );
}
