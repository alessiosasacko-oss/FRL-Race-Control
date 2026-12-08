import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { BadgeCheck, ExternalLink, Eye, Minus, Plus, Radio, Tv, X } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import LiveAutoRefresh from "@/components/twitch/LiveAutoRefresh";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { embedParent, parseWatchList, toggleWatch, twitchChannelUrl, twitchPlayerUrl } from "@/lib/twitch/channel";
import { getLiveOverview, type LiveDriver } from "@/lib/twitch/live-queries";
import { liveSince } from "@/lib/twitch/streams";

export const metadata: Metadata = { title: "Live & Onboards" };
export const dynamic = "force-dynamic";

type LivePageProps = { searchParams: Promise<{ watch?: string | string[] }> };

function watchHref(logins: readonly string[]) {
  return logins.length ? `/live?watch=${logins.join(",")}#player` : "/live";
}

const viewerFormat = new Intl.NumberFormat("de-DE");

export default async function LivePage({ searchParams }: LivePageProps) {
  const user = await requirePermission(Permission.ViewRaceControl);
  const overviewPromise = getLiveOverview();
  const query = await searchParams;
  const requestHeaders = await headers();
  const overview = await overviewPromise;
  const parent = embedParent(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"));
  const watch = parseWatchList(query.watch, new Set(overview.knownLogins));
  const byLogin = new Map(overview.groups.flatMap((group) => group.drivers.map((driver) => [driver.login, { driver, code: group.code }] as const)));
  const staff = hasPermission(user.roles, Permission.ManageMasterData);
  const gridClass = watch.length === 1 ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2";

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        {overview.configured ? <LiveAutoRefresh /> : null}
        <PageHeader
          eyebrow="Twitch"
          title="Live & Onboards"
          subtitle="Wer gerade streamt, nach Liga sortiert. Öffne ein Onboard oder bis zu vier nebeneinander."
          icon={Tv}
        >
          <Link href="/profile#profile-edit-title" className="wizard-secondary-button min-h-11 justify-center px-4">Eigenen Kanal eintragen</Link>
        </PageHeader>

        {watch.length ? (
          <section id="player" aria-label="Onboards" className="surface-panel scroll-mt-24 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-sm font-bold text-white">
                {watch.length === 1 ? "Onboard" : `Mehrfachansicht · ${watch.length} von 4`}
                <span className="ml-2 font-normal text-slate-400">Ton im Player einschalten</span>
              </p>
              <Link href="/live" scroll={false} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
                <X size={15} aria-hidden="true" /> Alle schließen
              </Link>
            </div>
            <div className={`grid gap-3 ${gridClass}`}>
              {watch.map((login) => {
                const entry = byLogin.get(login);
                return (
                  <figure key={login} className="min-w-0 overflow-hidden rounded-xl border border-[var(--color-border)] bg-black">
                    <div className="relative aspect-video w-full">
                      <iframe
                        src={twitchPlayerUrl(login, parent, true)}
                        title={`Twitch-Stream von ${entry?.driver.name ?? login}`}
                        allowFullScreen
                        allow="autoplay; fullscreen; picture-in-picture"
                        className="absolute inset-0 h-full w-full"
                      />
                    </div>
                    <figcaption className="flex items-center gap-2 border-t border-[var(--color-border)] bg-slate-950/80 px-3 py-2 text-sm">
                      {entry ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs font-bold text-slate-200">{entry.code}</span> : null}
                      <span className="min-w-0 flex-1 truncate font-semibold text-white">
                        {entry ? `#${entry.driver.number} ${entry.driver.name}` : login}
                        {!entry ? <span className="ml-2 font-normal text-slate-400">gerade offline</span> : null}
                      </span>
                      <a href={twitchChannelUrl(login)} target="_blank" rel="noreferrer" aria-label={`${login} auf Twitch öffnen`} className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-white/5 hover:text-white">
                        <ExternalLink size={15} aria-hidden="true" />
                      </a>
                      <Link href={watchHref(toggleWatch(watch, login))} scroll={false} aria-label={`${login} schließen`} className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-white/5 hover:text-white">
                        <X size={16} aria-hidden="true" />
                      </Link>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </section>
        ) : null}

        {!overview.configured ? (
          <section className="surface-panel p-5 sm:p-6">
            <h2 className="text-lg font-bold text-white">Twitch ist noch nicht verbunden</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
              {staff
                ? "Damit die App sieht, wer live ist, braucht sie einen Twitch-Zugang. Trage TWITCH_CLIENT_ID und TWITCH_CLIENT_SECRET in Vercel ein und deploye neu."
                : "Die Live-Anzeige wird gerade eingerichtet. Du kannst deinen Kanal trotzdem schon im Profil eintragen."}
            </p>
            <p className="mt-3 text-sm text-slate-300">{overview.channelCount} Fahrer haben ihren Kanal schon eingetragen.</p>
          </section>
        ) : overview.liveCount === 0 ? (
          <section className="surface-panel flex flex-col items-start gap-3 p-5 sm:p-6">
            <h2 className="text-lg font-bold text-white">Gerade streamt niemand</h2>
            <p className="max-w-2xl text-sm leading-6 text-slate-400">
              {overview.error
                ? overview.error
                : overview.channelCount
                  ? `${overview.channelCount} Fahrer haben ihren Twitch-Kanal eingetragen. Sobald jemand live geht, erscheint er hier – die Seite prüft das jede Minute.`
                  : "Noch hat niemand seinen Twitch-Kanal eingetragen. Das geht im Profil unter „Twitch-Kanal“."}
            </p>
          </section>
        ) : (
          overview.groups.map((group) => {
            const groupLogins = group.drivers.map((driver) => driver.login).slice(0, 4);
            return (
              <section key={group.code} aria-labelledby={`live-${group.code}`} className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <span className="rounded-md px-2 py-1 text-sm font-black text-white" style={{ background: group.color ?? "#334155" }}>{group.code}</span>
                  <h2 id={`live-${group.code}`} className="text-lg font-bold text-white">{group.name}</h2>
                  <span className="inline-flex items-center gap-1.5 text-sm text-red-300">
                    <Radio size={15} aria-hidden="true" /> {group.drivers.length} live
                  </span>
                  {group.drivers.length > 1 ? (
                    <Link href={watchHref(groupLogins)} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 text-sm font-semibold text-slate-200 hover:border-violet-400/60 hover:text-white">
                      <Eye size={15} aria-hidden="true" /> {group.drivers.length > 4 ? "Top 4" : "Alle"} nebeneinander
                    </Link>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {group.drivers.map((driver) => (
                    <StreamCard key={driver.login} driver={driver} watch={watch} />
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>
    </AppLayout>
  );
}

function StreamCard({ driver, watch }: { driver: LiveDriver; watch: string[] }) {
  const inView = watch.includes(driver.login);
  const full = !inView && watch.length >= 4;
  return (
    <article className={`min-w-0 overflow-hidden rounded-xl border bg-[var(--color-card)] ${inView ? "border-violet-400/70" : "border-[var(--color-border)]"}`}>
      <Link href={watchHref([driver.login])} className="group relative block aspect-video bg-slate-900" aria-label={`Onboard von ${driver.name} ansehen`}>
        {driver.stream.thumbnailUrl ? (
          // Twitch preview frames change every few minutes; next/image would only cache them.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={driver.stream.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:opacity-80" />
        ) : null}
        <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-white">Live</span>
        <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
          {viewerFormat.format(driver.stream.viewers)} Zuschauer
        </span>
      </Link>
      <div className="flex gap-3 p-3">
        <span aria-hidden="true" className="w-1 shrink-0 rounded-full" style={{ background: driver.teamColor ?? "#475569" }} />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 font-bold text-white">
            <span className="truncate">#{driver.number} {driver.name}</span>
            {driver.verified ? (
              <BadgeCheck size={16} className="shrink-0 text-violet-300" aria-label="Kanal über Twitch bestätigt" />
            ) : null}
          </p>
          <p className="truncate text-xs text-slate-400">{[driver.teamName, liveSince(driver.stream.startedAt)].filter(Boolean).join(" · ")}</p>
          {driver.stream.title ? <p className="mt-1.5 line-clamp-2 text-sm text-slate-300" title={driver.stream.title}>{driver.stream.title}</p> : null}
        </div>
      </div>
      <div className="flex gap-2 border-t border-[var(--color-border)] p-2">
        <Link href={watchHref([driver.login])} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white hover:bg-violet-500">
          <Eye size={15} aria-hidden="true" /> Ansehen
        </Link>
        {watch.length === 0 ? null : full ? (
          <span className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg px-3 text-xs text-slate-500">4 Onboards offen</span>
        ) : (
          <Link href={watchHref(toggleWatch(watch, driver.login))} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 text-sm font-semibold text-slate-200 hover:border-violet-400/60 hover:text-white">
            {inView ? <Minus size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />} {inView ? "Entfernen" : "Daneben"}
          </Link>
        )}
        <a href={twitchChannelUrl(driver.login)} target="_blank" rel="noreferrer" aria-label={`${driver.name} auf Twitch öffnen`} className="grid min-h-10 w-10 place-items-center rounded-lg border border-[var(--color-border)] text-slate-300 hover:text-white">
          <ExternalLink size={15} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
