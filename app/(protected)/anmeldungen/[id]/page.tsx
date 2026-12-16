import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, Check, CircleHelp, Shield, X } from "lucide-react";
import TeamAttendanceControl from "@/components/attendance/TeamAttendanceControl";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { getTeamAttendance } from "@/lib/attendance/queries";
import { attendanceLabels } from "@/lib/attendance/view";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";

export const metadata = { title: "Anmeldungen" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const when = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const changed = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

const statusStyle = {
  REGISTERED: { icon: Check, chip: "bg-emerald-500/15 text-emerald-200", dot: "bg-emerald-400" },
  DECLINED: { icon: X, chip: "bg-rose-500/15 text-rose-200", dot: "bg-rose-400" },
  NO_RESPONSE: { icon: CircleHelp, chip: "bg-amber-500/15 text-amber-200", dot: "bg-amber-400" },
} as const;

const sourceLabel: Record<string, string> = { DRIVER: "selbst", TEAM_PRINCIPAL: "vom Teamchef", ADMIN: "von der Rennleitung", AUTOMATION: "automatisch" };

/** One page per team: for the next race, who of the team is in, who cancelled and who has not answered. */
export default async function TeamAttendancePage({ params, searchParams }: Props) {
  const user = await requireAuthenticatedUser();
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0) return notFound();

  const principal = (await getPrincipalTeams(user.id)).some((team) => team.id === organizationId);
  const staff = hasPermission(user.roles, Permission.ManageResults);
  if (!principal && !staff) return notFound();

  const raw = (await searchParams).rennen;
  const requested = Number(Array.isArray(raw) ? raw[0] : raw);
  const data = await getTeamAttendance(organizationId, Number.isInteger(requested) ? requested : null);
  if (!data) return notFound();
  const { organization, races, selected, leagues } = data;

  const total = leagues.reduce(
    (sum, league) => ({ registered: sum.registered + league.counts.registered, declined: sum.declined + league.counts.declined, open: sum.open + league.counts.open }),
    { registered: 0, declined: 0, open: 0 },
  );

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title={organization.name} eyebrow="Anmeldungen" subtitle="Wer ist beim Rennen dabei, wer hat abgesagt, wer hat noch nicht geantwortet." icon={CalendarCheck}>
          <Link href={`/teamchef/${organization.id}`} className="wizard-secondary-button min-h-11">
            <Shield size={17} aria-hidden="true" />
            Teamchef-Channel
          </Link>
        </PageHeader>

        {races.length === 0 || !selected ? (
          <EmptyState title="Keine anstehenden Rennen" description="Sobald der Kalender für die Ligen des Teams steht, erscheinen hier die Anmeldungen." />
        ) : (
          <>
            <nav aria-label="Rennen wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {races.map((race) => {
                const active = race.id === selected.id;
                return (
                  <Link
                    key={race.id}
                    href={`/anmeldungen/${organization.id}?rennen=${race.id}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-14 shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 transition ${active ? "border-transparent bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
                  >
                    <CountryFlag countryCode={race.countryCode} size="sm" />
                    <span className="min-w-0">
                      <span className="block text-sm font-black leading-tight">R{race.round} {race.name}</span>
                      <span className={`block text-[11px] ${active ? "text-white/80" : ""}`}>{when.format(new Date(race.scheduledAt))}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>

            <div className="grid grid-cols-3 gap-2">
              <div className="surface-panel min-w-0 p-3 text-center sm:p-4">
                <p className="text-2xl font-black text-emerald-300 sm:text-3xl">{total.registered}</p>
                <p className="text-xs font-bold text-[var(--color-text-muted)]">dabei</p>
              </div>
              <div className="surface-panel min-w-0 p-3 text-center sm:p-4">
                <p className="text-2xl font-black text-rose-300 sm:text-3xl">{total.declined}</p>
                <p className="text-xs font-bold text-[var(--color-text-muted)]">abgesagt</p>
              </div>
              <div className="surface-panel min-w-0 p-3 text-center sm:p-4">
                <p className="text-2xl font-black text-amber-300 sm:text-3xl">{total.open}</p>
                <p className="text-xs font-bold text-[var(--color-text-muted)]">keine Antwort</p>
              </div>
            </div>

            {leagues.length === 0 ? (
              <EmptyState title="Keine Fahrer zugeordnet" description="Diesem Team sind in der aktuellen Saison keine Fahrer für dieses Rennen zugeordnet." />
            ) : (
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                {leagues.map((league) => (
                  <section key={league.scheduleId} className="surface-panel min-w-0 overflow-hidden" aria-label={`${league.leagueCode} – Anmeldungen`}>
                    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--color-border)] px-4 py-3">
                      <h2 className="text-lg font-black">{league.leagueCode}</h2>
                      <span className="text-sm text-[var(--color-text-muted)]">{when.format(new Date(league.scheduledAt))} Uhr</span>
                      <span className={`ml-auto rounded-lg px-2 py-1 text-xs font-black ${league.regularIn >= 2 ? "bg-emerald-500/15 text-emerald-200" : "bg-amber-500/15 text-amber-200"}`}>
                        {league.regularIn} Stammfahrer dabei
                      </span>
                    </header>
                    <ul className="divide-y divide-[var(--color-border)]">
                      {league.drivers.map((driver) => {
                        const style = statusStyle[driver.status];
                        const Icon = style.icon;
                        return (
                          <li key={driver.driverId} className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="relative shrink-0">
                                <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="sm" />
                                <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-[var(--color-card)] ${style.dot}`} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex min-w-0 items-center gap-2">
                                  <Link href={`/drivers/${driver.driverId}`} className="-my-2.5 block min-w-0 truncate py-2.5 font-bold hover:underline">{driver.name}</Link>
                                  {driver.reserve ? <span className="shrink-0 rounded-md bg-white/10 px-1.5 text-[11px] font-bold">Reserve</span> : null}
                                </span>
                                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-text-muted)]">
                                  <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-black ${style.chip}`}>
                                    <Icon size={12} aria-hidden="true" />
                                    {attendanceLabels[driver.status]}
                                  </span>
                                  {driver.changedAt ? <span>{changed.format(new Date(driver.changedAt))} · {sourceLabel[driver.source ?? ""] ?? ""}</span> : null}
                                </span>
                                {driver.reason ? <span className="mt-1 block break-words text-xs text-[var(--color-text-muted)]">Grund: {driver.reason}</span> : null}
                              </span>
                            </div>
                            <TeamAttendanceControl organizationId={organization.id} scheduleId={league.scheduleId} driverId={driver.driverId} driverName={driver.name} status={driver.status} />
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
