import Link from "next/link";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { Camera, FileText, Plus, SlidersHorizontal, Video, Wrench } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import CountryFlag from "@/components/ui/CountryFlag";
import TeamDiscordRoleForm from "@/components/teams/TeamDiscordRoleForm";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getDiscordGuildRoles } from "@/lib/teams/discord-roles";
import {
  setupConditionLabels,
  setupSessionLabels,
  type SetupCondition,
  type SetupSessionType,
} from "@/lib/teams/setup-fields";
import {
  getSetupTracks,
  getTeamSetupList,
  requireTeamAccess,
} from "@/lib/teams/setup-queries";
import { teamAccessLabels } from "@/lib/teams/team-access";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function TeamAreaPage({ params, searchParams }: Props) {
  const user = await requireAuthenticatedUser();
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0) notFound();
  const { organization, reason, isAdmin } = await requireTeamAccess(user, organizationId);
  const rawTrackId = Number(firstParam((await searchParams).trackId));
  const trackId = Number.isInteger(rawTrackId) && rawTrackId > 0 ? rawTrackId : undefined;
  const [tracks, setups, discordRoles] = await Promise.all([
    getSetupTracks(),
    getTeamSetupList(organizationId, trackId),
    isAdmin ? getDiscordGuildRoles() : Promise.resolve(null),
  ]);
  const groups = new Map<number, typeof setups>();
  for (const setup of setups) {
    groups.set(setup.track.id, [...(groups.get(setup.track.id) ?? []), setup]);
  }

  return (
    <AppLayout>
      <div className="page-stack" style={{ "--page-accent": organization.color } as AccentStyle}>
        <PageHeader
          title={organization.name}
          eyebrow={`Team-Bereich · ${teamAccessLabels[reason]}`}
          subtitle="Setups für jede Strecke – feste Werte, Freitext, Screenshots und Videos. Nur für dein Team sichtbar."
          icon={Wrench}
        >
          <Link
            href={`/team/${organizationId}/setups/new${trackId ? `?trackId=${trackId}` : ""}`}
            className="wizard-primary-button"
          >
            <Plus size={17} /> Neues Setup
          </Link>
        </PageHeader>

        <form action={`/team/${organizationId}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:max-w-md">
          <label>
            <span className="sr-only">Strecke filtern</span>
            <select name="trackId" defaultValue={trackId ?? ""} className="form-control !py-2">
              <option value="">Alle Strecken</option>
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>{track.name}</option>
              ))}
            </select>
          </label>
          <button className="wizard-secondary-button !px-4">Filtern</button>
        </form>

        {setups.length > 0 ? (
          <div className="space-y-6">
            {[...groups.values()].map((trackSetups) => (
              <section key={trackSetups[0].track.id}>
                <h2 className="mb-3 flex items-center gap-2.5 text-lg font-black uppercase tracking-[0.02em] text-white">
                  <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-[var(--page-accent)]" />
                  <CountryFlag countryCode={trackSetups[0].track.countryCode} size="sm" />
                  {trackSetups[0].track.name}
                  <span className="text-sm font-semibold text-slate-500">{trackSetups.length}</span>
                </h2>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {trackSetups.map((setup) => (
                    <Link
                      key={setup.id}
                      href={`/team/${organizationId}/setups/${setup.id}`}
                      className="surface-panel group flex min-h-32 flex-col gap-3 p-4 transition hover:border-slate-500"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-sm bg-[var(--page-accent)] px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-[0.08em] text-white">
                          {setupSessionLabels[setup.sessionType as SetupSessionType] ?? setup.sessionType}
                        </span>
                        <span className="rounded-sm border border-slate-700 px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-slate-300">
                          {setupConditionLabels[setup.conditions as SetupCondition] ?? setup.conditions}
                        </span>
                      </div>
                      <h3 className="text-base font-black uppercase leading-tight text-white group-hover:text-blue-200">{setup.title}</h3>
                      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-400">
                        {setup.valueCount > 0 ? <span className="inline-flex items-center gap-1"><SlidersHorizontal size={13} />{setup.valueCount} Werte</span> : null}
                        {setup.hasNotes ? <span className="inline-flex items-center gap-1"><FileText size={13} />Notizen</span> : null}
                        {setup.imageCount > 0 ? <span className="inline-flex items-center gap-1"><Camera size={13} />{setup.imageCount}</span> : null}
                        {setup.videoCount > 0 ? <span className="inline-flex items-center gap-1"><Video size={13} />{setup.videoCount}</span> : null}
                      </div>
                      <p className="text-xs text-slate-500">
                        {setup.updatedBy?.displayName ?? setup.createdBy?.displayName ?? "Unbekannt"} ·{" "}
                        {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(setup.updatedAt))}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Wrench size={22} />}
            title={trackId ? "Noch kein Setup für diese Strecke" : "Noch keine Setups"}
            description="Lege das erste Setup an – mit Werten aus dem Spiel, Notizen, Screenshots oder einem Hotlap-Video."
            action={
              <Link href={`/team/${organizationId}/setups/new${trackId ? `?trackId=${trackId}` : ""}`} className="wizard-primary-button">
                <Plus size={17} /> Neues Setup
              </Link>
            }
          />
        )}

        {isAdmin ? (
          <details className="surface-panel">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-bold uppercase tracking-[0.06em] text-slate-300 sm:px-5">
              Admin · Zugriff über Discord-Rolle
            </summary>
            <div className="border-t border-slate-800 p-4 sm:p-5">
              <p className="mb-3 text-sm text-slate-400">
                Zugriff haben alle Fahrer und der Teamchef dieses Teams in der App. Zusätzlich kannst du eine Discord-Rolle festlegen – wer sie auf dem Server hat, kommt ebenfalls rein.
              </p>
              <TeamDiscordRoleForm
                organizationId={organizationId}
                currentRoleId={organization.discordRoleId}
                roles={discordRoles}
              />
            </div>
          </details>
        ) : null}
      </div>
    </AppLayout>
  );
}
