import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, Check, CircleHelp, Crown, Shield, Trophy, Users, X } from "lucide-react";
import SignupButtons from "@/components/attendance/SignupButtons";
import TeamAttendanceControl from "@/components/attendance/TeamAttendanceControl";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import { getMemberTeams, getTeamChannel } from "@/lib/attendance/queries";
import { attendanceLabels } from "@/lib/attendance/view";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Team-Channel" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const when = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const changed = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

const statusStyle = {
  REGISTERED: { icon: Check, chip: "bg-emerald-500/15 text-emerald-200", dot: "bg-emerald-400" },
  DECLINED: { icon: X, chip: "bg-rose-500/15 text-rose-200", dot: "bg-rose-400" },
  NO_RESPONSE: { icon: CircleHelp, chip: "bg-amber-500/15 text-amber-200", dot: "bg-amber-400" },
} as const;

const sourceLabel: Record<string, string> = { DRIVER: "selbst", TEAM_PRINCIPAL: "vom Teamchef", ADMIN: "von der Rennleitung", AUTOMATION: "automatisch" };

/** The team channel: sign up for the next race, see who of the team is in, and the team at a glance. */
export default async function TeamChannelPage({ params, searchParams }: Props) {
  const user = await requireAuthenticatedUser();
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0) return notFound();

  // Drivers of the team and its (co-)principals; race control can look into every channel.
  const membership = (await getMemberTeams(user.id)).find((team) => team.id === organizationId);
  const staff = hasPermission(user.roles, Permission.ManageResults);
  if (!membership && !staff) return notFound();
  const canManage = Boolean(membership?.principal) || staff;

  const raw = (await searchParams).rennen;
  const requested = Number(Array.isArray(raw) ? raw[0] : raw);
  const channel = await getTeamChannel(organizationId, user.id, Number.isInteger(requested) ? requested : null);
  if (!channel) return notFound();
  const { organization, races, selected, leagues, viewerDriverId } = channel;
  const color = /^#[0-9a-f]{6}$/i.test(organization.color) ? organization.color : "#3b82f6";

  const own = viewerDriverId ? leagues.flatMap((league) => league.drivers.filter((driver) => driver.driverId === viewerDriverId).map((driver) => ({ league, driver })))[0] : undefined;
  const total = leagues.reduce(
    (sum, league) => ({ registered: sum.registered + league.counts.registered, declined: sum.declined + league.counts.declined, open: sum.open + league.counts.open }),
    { registered: 0, declined: 0, open: 0 },
  );
  const byLeague = new Map<string, typeof channel.lineup>();
  for (const driver of channel.lineup) byLeague.set(driver.leagueCode, [...(byLeague.get(driver.leagueCode) ?? []), driver]);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        {/* Team header */}
        <section
          className="relative min-w-0 overflow-hidden rounded-3xl border p-5 sm:p-7"
          style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `radial-gradient(120% 100% at 0% 0%, color-mix(in srgb, ${color} 40%, transparent), transparent 60%), var(--color-card)` }}
        >
          <div className="flex min-w-0 items-center gap-4">
            {organization.logoUrl ? (
              <span className="relative size-16 shrink-0 sm:size-20">
                <Image src={organization.logoUrl} alt={`${organization.name} Logo`} fill sizes="80px" className="object-contain" priority />
              </span>
            ) : (
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl text-2xl font-black text-white sm:size-20" style={{ background: color }}>
                {organization.name.slice(0, 1)}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--color-text-muted)]">Team-Channel</p>
              <h1 className="break-words text-3xl font-black leading-tight sm:text-4xl">{organization.name}</h1>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--color-text-muted)]">
                {channel.principal ? (
                  <span className="inline-flex items-center gap-1"><Crown size={14} className="text-amber-300" aria-hidden="true" />Teamchef: {channel.principal}</span>
                ) : null}
                {channel.coPrincipal ? <span>Co-Teamchef: {channel.coPrincipal}</span> : null}
              </p>
            </div>
          </div>
          {membership?.principal || staff ? (
            <Link href={`/teamchef/${organization.id}`} className="wizard-secondary-button mt-4 min-h-11 w-full justify-center sm:w-auto">
              <Shield size={17} aria-hidden="true" />
              Teamchef-Bereich (Finanzen, Sponsoren)
            </Link>
          ) : null}
        </section>

        {races.length === 0 || !selected ? (
          <EmptyState title="Keine anstehenden Rennen" description="Sobald der Kalender steht, meldet ihr euch hier an – die Anmeldung öffnet jeden Mittwoch um 15:00 für das nächste Rennen." />
        ) : (
          <>
            {/* Own sign-up */}
            {own ? (
              <section className="surface-panel min-w-0 border-[var(--color-primary)]/50 p-4 sm:p-5" aria-labelledby="meine-anmeldung">
                <p className="text-xs font-bold text-[var(--color-text-muted)]">Deine Anmeldung · {own.league.leagueCode}</p>
                <h2 id="meine-anmeldung" className="mt-0.5 flex items-center gap-2 text-xl font-black">
                  <CountryFlag countryCode={selected.countryCode} size="sm" />
                  R{selected.round} {selected.name}
                </h2>
                <p className="text-sm text-[var(--color-text-muted)]">{when.format(new Date(own.league.scheduledAt))} Uhr</p>
                <div className="mt-3">
                  <SignupButtons scheduleId={own.league.scheduleId} status={own.driver.status} reason={own.driver.reason} phase={own.league.phase} opensAt={own.league.opensAt} />
                </div>
              </section>
            ) : null}

            {/* Who is in */}
            <section className="min-w-0" aria-labelledby="wer-ist-dabei">
              <h2 id="wer-ist-dabei" className="mb-3 flex items-center gap-2 text-lg font-black">
                <CalendarCheck size={18} aria-hidden="true" />
                Wer ist dabei?
              </h2>
              <nav aria-label="Rennen wählen" className="scroll-strip -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
                {races.map((race) => {
                  const active = race.id === selected.id;
                  return (
                    <Link
                      key={race.id}
                      href={`/teamchannel/${organization.id}?rennen=${race.id}`}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-12 shrink-0 items-center gap-2 rounded-2xl border px-3 py-1.5 transition ${active ? "border-transparent bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
                    >
                      <CountryFlag countryCode={race.countryCode} size="sm" />
                      <span className="text-sm font-black">R{race.round} {race.name}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="mb-3 grid grid-cols-3 gap-2">
                <div className="surface-panel min-w-0 p-3 text-center">
                  <p className="text-2xl font-black text-emerald-300">{total.registered}</p>
                  <p className="text-xs font-bold text-[var(--color-text-muted)]">dabei</p>
                </div>
                <div className="surface-panel min-w-0 p-3 text-center">
                  <p className="text-2xl font-black text-rose-300">{total.declined}</p>
                  <p className="text-xs font-bold text-[var(--color-text-muted)]">abgesagt</p>
                </div>
                <div className="surface-panel min-w-0 p-3 text-center">
                  <p className="text-2xl font-black text-amber-300">{total.open}</p>
                  <p className="text-xs font-bold text-[var(--color-text-muted)]">offen</p>
                </div>
              </div>

              <div className="grid min-w-0 gap-3 xl:grid-cols-2">
                {leagues.map((league) => (
                  <section key={league.scheduleId} className="surface-panel min-w-0 overflow-hidden" aria-label={`${league.leagueCode} – wer ist dabei`}>
                    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--color-border)] px-4 py-3">
                      <h3 className="text-lg font-black">{league.leagueCode}</h3>
                      <span className="text-sm text-[var(--color-text-muted)]">{when.format(new Date(league.scheduledAt))} Uhr</span>
                      {league.phase === "upcoming" ? (
                        <span className="ml-auto rounded-lg bg-white/10 px-2 py-1 text-xs font-bold">öffnet {when.format(new Date(league.opensAt))}</span>
                      ) : (
                        <span className={`ml-auto rounded-lg px-2 py-1 text-xs font-black ${league.regularIn >= 2 ? "bg-emerald-500/15 text-emerald-200" : "bg-amber-500/15 text-amber-200"}`}>
                          {league.regularIn} Stammfahrer dabei
                        </span>
                      )}
                    </header>
                    <ul className="divide-y divide-[var(--color-border)]">
                      {league.drivers.map((driver) => {
                        const style = statusStyle[driver.status];
                        const Icon = style.icon;
                        return (
                          <li key={driver.driverId} className={`grid gap-3 px-4 py-3 ${canManage && league.phase !== "upcoming" ? "sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" : ""}`}>
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="relative shrink-0">
                                <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="sm" />
                                <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-[var(--color-card)] ${style.dot}`} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex min-w-0 items-center gap-2">
                                  <Link href={`/drivers/${driver.driverId}`} className="-my-2.5 block min-w-0 truncate py-2.5 font-bold hover:underline">{driver.name}</Link>
                                  {driver.driverId === viewerDriverId ? <span className="shrink-0 rounded-md bg-[var(--color-primary)]/20 px-1.5 text-[11px] font-black">Du</span> : null}
                                  {driver.reserve ? <span className="shrink-0 rounded-md bg-white/10 px-1.5 text-[11px] font-bold">Reserve</span> : null}
                                </span>
                                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-text-muted)]">
                                  <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-black ${style.chip}`}>
                                    <Icon size={12} aria-hidden="true" />
                                    {attendanceLabels[driver.status]}
                                  </span>
                                  {driver.changedAt ? <span>{changed.format(new Date(driver.changedAt))} · {sourceLabel[driver.source ?? ""] ?? ""}</span> : null}
                                </span>
                                {driver.reason && (canManage || driver.driverId === viewerDriverId) ? <span className="mt-1 block break-words text-xs text-[var(--color-text-muted)]">Grund: {driver.reason}</span> : null}
                              </span>
                            </div>
                            {canManage && league.phase !== "upcoming" ? (
                              <TeamAttendanceControl organizationId={organization.id} scheduleId={league.scheduleId} driverId={driver.driverId} driverName={driver.name} status={driver.status} />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          </>
        )}

        {/* The team at a glance */}
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <section className="min-w-0" aria-labelledby="fahrer">
            <h2 id="fahrer" className="mb-3 flex items-center gap-2 text-lg font-black"><Users size={18} aria-hidden="true" />Fahrer</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {[...byLeague.entries()].map(([league, drivers]) => (
                <div key={league} className="surface-panel min-w-0 p-3">
                  <p className="text-xs font-black text-[var(--color-text-muted)]">{league}</p>
                  <ul className="mt-1 grid gap-1">
                    {drivers.map((driver) => (
                      <li key={driver.driverId}>
                        <Link href={`/drivers/${driver.driverId}`} className="flex min-h-11 items-center gap-2 text-sm">
                          <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="xs" />
                          <span className="min-w-0 flex-1 truncate font-bold">{driver.name}</span>
                          {driver.number ? <span className="shrink-0 text-xs font-black text-[var(--color-text-muted)]">#{driver.number}</span> : null}
                          {driver.reserve ? <span className="shrink-0 text-xs text-[var(--color-text-muted)]">Reserve</span> : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section className="min-w-0" aria-labelledby="team-wm">
            <h2 id="team-wm" className="mb-3 flex items-center gap-2 text-lg font-black"><Trophy size={18} aria-hidden="true" />Team-WM</h2>
            {channel.standings.length ? (
              <ul className="surface-panel divide-y divide-[var(--color-border)]">
                {channel.standings.map((standing) => (
                  <li key={standing.leagueCode} className="flex min-h-12 items-center gap-3 px-4 py-2">
                    <span className="w-10 text-sm font-black text-[var(--color-text-muted)]">{standing.leagueCode}</span>
                    <span className="flex-1 text-lg font-black">P{standing.position}</span>
                    <span className="font-bold tabular-nums">{standing.points.toLocaleString("de-DE")} Pkt.</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="surface-panel p-4 text-sm text-[var(--color-text-muted)]">Noch keine Team-Wertung in dieser Saison.</p>
            )}
            <Link href="/championship" className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[var(--color-primary)]">Zur Meisterschaft</Link>
          </section>
        </div>
      </div>
    </AppLayout>
  );
}
