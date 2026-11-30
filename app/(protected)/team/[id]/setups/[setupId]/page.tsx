import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil, PlayCircle, Wrench } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import CountryFlag from "@/components/ui/CountryFlag";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import {
  setupConditionLabels,
  setupFieldGroups,
  setupSessionLabels,
  type SetupCondition,
  type SetupSessionType,
} from "@/lib/teams/setup-fields";
import { getTeamSetup, requireTeamAccess } from "@/lib/teams/setup-queries";

type Props = { params: Promise<{ id: string; setupId: string }> };

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default async function TeamSetupPage({ params }: Props) {
  const user = await requireAuthenticatedUser();
  const { id, setupId } = await params;
  const organizationId = Number(id);
  const parsedSetupId = Number(setupId);
  if (!Number.isInteger(organizationId) || organizationId <= 0 || !Number.isInteger(parsedSetupId) || parsedSetupId <= 0) notFound();
  const { organization } = await requireTeamAccess(user, organizationId);
  const setup = await getTeamSetup(organizationId, parsedSetupId);
  const filledGroups = setupFieldGroups
    .map((group) => ({ ...group, fields: group.fields.filter((field) => setup.values[field.key]) }))
    .filter((group) => group.fields.length > 0);

  return (
    <AppLayout>
      <div className="page-stack" style={{ "--page-accent": organization.color } as CSSProperties & Record<`--${string}`, string>}>
        <PageHeader
          title={setup.title}
          eyebrow={`${organization.name} · ${setup.track.name}`}
          icon={Wrench}
          backHref={`/team/${organizationId}?trackId=${setup.track.id}`}
          backLabel="Alle Setups dieser Strecke"
        >
          <Link href={`/team/${organizationId}/setups/${setup.id}/edit`} className="wizard-primary-button">
            <Pencil size={16} /> Bearbeiten
          </Link>
        </PageHeader>

        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <CountryFlag countryCode={setup.track.countryCode} size="sm" />
          <span className="rounded-sm bg-[var(--page-accent)] px-2 py-0.5 text-[0.68rem] font-black uppercase tracking-[0.08em] text-white">
            {setupSessionLabels[setup.sessionType as SetupSessionType] ?? setup.sessionType}
          </span>
          <span className="rounded-sm border border-slate-700 px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.08em] text-slate-300">
            {setupConditionLabels[setup.conditions as SetupCondition] ?? setup.conditions}
          </span>
          <span className="text-xs text-slate-500">
            Zuletzt geändert von {setup.updatedBy?.displayName ?? setup.createdBy?.displayName ?? "Unbekannt"} am{" "}
            {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(setup.updatedAt))}
          </span>
        </div>

        {filledGroups.length > 0 ? (
          <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filledGroups.map((group) => (
              <article key={group.key} className="surface-panel p-4">
                <h2 className="mb-3 text-xs font-black uppercase tracking-[0.14em] text-slate-400">{group.label}</h2>
                <dl className="space-y-1.5">
                  {group.fields.map((field) => (
                    <div key={field.key} className={`rounded-md bg-white/[0.03] px-3 py-2 ${field.long ? "" : "flex items-center justify-between gap-3"}`}>
                      <dt className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">{field.label}</dt>
                      <dd className={`font-black tabular-nums text-white ${field.long ? "mt-1 whitespace-pre-wrap text-sm font-semibold" : "text-right"}`}>
                        {setup.values[field.key]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </section>
        ) : null}

        {setup.notes ? (
          <section className="surface-panel p-4 sm:p-5">
            <h2 className="mb-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">Notizen</h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{setup.notes}</p>
          </section>
        ) : null}

        {setup.images.length > 0 ? (
          <section>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.14em] text-slate-400">Screenshots</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {setup.images.map((image, index) =>
                image.url ? (
                  <a key={image.path} href={image.url} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden rounded-[var(--radius-card)] border border-slate-800 bg-black/40">
                    <Image src={image.url} alt={`Screenshot ${index + 1} – ${setup.title}`} width={1280} height={720} unoptimized className="h-auto w-full transition group-hover:opacity-90" />
                  </a>
                ) : (
                  <div key={image.path} className="flex aspect-video items-center justify-center rounded-[var(--radius-card)] border border-slate-800 text-sm text-slate-500">
                    Screenshot nicht verfügbar
                  </div>
                ),
              )}
            </div>
            <p className="mt-2 text-xs text-slate-500">Bild antippen für volle Größe. Links sind aus Sicherheitsgründen nur eine Stunde gültig.</p>
          </section>
        ) : null}

        {setup.videoLinks.length > 0 ? (
          <section>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.14em] text-slate-400">Videos</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {setup.videoLinks.map((video) => (
                <a
                  key={video.url}
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="surface-panel flex min-h-14 items-center gap-3 p-3 transition hover:border-slate-500"
                >
                  <PlayCircle size={22} className="shrink-0 text-[var(--page-accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-white">{video.label}</span>
                    <span className="block truncate text-xs text-slate-500">{hostLabel(video.url)}</span>
                  </span>
                  <ExternalLink size={16} className="shrink-0 text-slate-500" />
                </a>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </AppLayout>
  );
}
