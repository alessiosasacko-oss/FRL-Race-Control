import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import TeamSetupForm from "@/components/teams/TeamSetupForm";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { deleteTeamSetupAction } from "@/lib/teams/setup-actions";
import {
  getSetupTracks,
  getTeamSetup,
  requireTeamAccess,
} from "@/lib/teams/setup-queries";

type Props = { params: Promise<{ id: string; setupId: string }> };

export default async function EditTeamSetupPage({ params }: Props) {
  const user = await requireAuthenticatedUser();
  const { id, setupId } = await params;
  const organizationId = Number(id);
  const parsedSetupId = Number(setupId);
  if (!Number.isInteger(organizationId) || organizationId <= 0 || !Number.isInteger(parsedSetupId) || parsedSetupId <= 0) notFound();
  const { organization } = await requireTeamAccess(user, organizationId);
  const [setup, tracks] = await Promise.all([
    getTeamSetup(organizationId, parsedSetupId),
    getSetupTracks(),
  ]);

  return (
    <AppLayout>
      <div className="page-stack" style={{ "--page-accent": organization.color } as CSSProperties & Record<`--${string}`, string>}>
        <PageHeader
          title="Setup bearbeiten"
          eyebrow={`${organization.name} · ${setup.track.name}`}
          icon={Pencil}
          backHref={`/team/${organizationId}/setups/${setup.id}`}
          backLabel="Zurück zum Setup"
        />
        <TeamSetupForm
          organizationId={organizationId}
          tracks={tracks}
          defaults={{
            id: setup.id,
            trackId: setup.trackId,
            title: setup.title,
            sessionType: setup.sessionType,
            conditions: setup.conditions,
            values: setup.values,
            notes: setup.notes,
            images: setup.images,
            videoLinks: setup.videoLinks,
          }}
        />
        <details className="rounded-[var(--radius-card)] border border-red-500/30 bg-red-500/5">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-bold uppercase tracking-[0.06em] text-red-200">
            Setup löschen
          </summary>
          <form action={deleteTeamSetupAction} className="flex flex-col gap-3 border-t border-red-500/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <input type="hidden" name="organizationId" value={organizationId} />
            <input type="hidden" name="setupId" value={setup.id} />
            <p className="text-sm text-red-100/80">Das Setup inklusive Screenshots wird endgültig gelöscht. Das kann nicht rückgängig gemacht werden.</p>
            <button type="submit" className="danger-button">
              <Trash2 size={16} /> Endgültig löschen
            </button>
          </form>
        </details>
      </div>
    </AppLayout>
  );
}
