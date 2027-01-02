import Link from "next/link";
import { ArrowLeft, BadgeInfo, BarChart3, MessageCircle, ShieldCheck, Swords } from "lucide-react";
import { notFound } from "next/navigation";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import { PresenceDot } from "@/components/presence/PresenceDot";
import { getPresenceForDriver, presenceLabel, type Presence } from "@/lib/presence/presence";
import DriverCareerStatsEditor from "@/components/drivers/DriverCareerStatsEditor";
import DriverImageUploader from "@/components/drivers/DriverImageUploader";
import LicensePointsCard from "@/components/drivers/LicensePointsCard";
import { getDriverLicenseAccount } from "@/lib/drivers/license-points-queries";
import TeamLogo from "@/components/teams/TeamLogo";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getDriverById } from "@/lib/master-data/queries";
import { entityIdSchema } from "@/lib/master-data/schemas";
import { getAppDesign } from "@/lib/design/app-design-server";
import { getDriverLatestArchiveStanding } from "@/lib/archive/seasons";

type DriverDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function DriverDetailPage({
  params,
}: DriverDetailPageProps) {
  const user = await requirePermission(Permission.ViewMasterData);
  const parsedId = entityIdSchema.safeParse((await params).id);

  if (!parsedId.success) notFound();

  const [driver, license, design, presence] = await Promise.all([
    getDriverById(parsedId.data),
    getDriverLicenseAccount(parsedId.data),
    getAppDesign(),
    getPresenceForDriver(parsedId.data).catch((): Presence => ({ registered: false, lastSeenAt: null, online: false })),
  ]);

  if (!driver) notFound();

  // No standing in the current season yet → show the last finished season from the archive.
  const lastSeason = driver.standing ? null : await getDriverLatestArchiveStanding(driver.id).catch(() => null);
  const pointsText = (value: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);
  const wmValue = driver.standing ? `P${driver.standing.position}` : lastSeason ? `P${lastSeason.position}` : "–";
  const pointsValue = driver.standing ? driver.standing.points : lastSeason ? pointsText(lastSeason.points) : "–";
  const seasonHint = !driver.standing && lastSeason ? `${lastSeason.seasonName.replace(/^Saison\s*/i, "S")} · ${lastSeason.leagueCode}` : null;

  const canManage = hasPermission(
    user.roles,
    Permission.ManageMasterData,
  );
  const canEditProfile = canManage || driver.userId === user.id;

  if (design === "remake") {
    const own = driver.userId === user.id;
    const teamColor = driver.team?.color && /^#[0-9a-f]{6}$/i.test(driver.team.color) ? driver.team.color : "#FFFFFF";
    const career: Array<[string, number]> = [
      ["Rennen", driver.careerStats.raceStarts],
      ["Siege", driver.careerStats.wins],
      ["Podien", driver.careerStats.podiums],
      ["Poles", driver.careerStats.poles],
      ["Schnellste Runden", driver.careerStats.fastestLaps],
      ["Punkte", driver.careerStats.points],
    ];
    const card = "rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)]";
    return (
      <AppLayout>
        <div className="remake-page mx-auto max-w-5xl space-y-4">
          <section className="remake-bleed remake-hero relative overflow-hidden px-5 pb-6 pt-4 text-white sm:rounded-[1.75rem] sm:px-8 sm:pb-8 sm:pt-6">
            {driver.team ? (
              // The team colour floods in from the right over the FRL blue, with a team stripe at the bottom.
              <>
                <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(90% 120% at 100% 40%, ${teamColor} 0%, color-mix(in srgb, ${teamColor} 50%, transparent) 38%, transparent 78%)` }} />
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5" style={{ background: teamColor }} />
              </>
            ) : null}
            {driver.team?.logoUrl ? (
              // Team logo as a large watermark behind the poster.
              // eslint-disable-next-line @next/next/no-img-element -- decorative, already optimised logo upload
              <img src={driver.team.logoUrl} alt="" aria-hidden="true" className="pointer-events-none absolute -right-16 top-6 h-72 max-w-none select-none object-contain opacity-[0.16] sm:-right-6 sm:top-1/2 sm:h-[135%] sm:-translate-y-1/2 sm:opacity-[0.22]" />
            ) : (
              <span aria-hidden="true" className="pointer-events-none absolute -right-3 -top-4 select-none text-[9rem] font-black leading-none tracking-[-0.06em] text-white/10 sm:text-[14rem]">{driver.number}</span>
            )}
            <Link href="/drivers" className="relative inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/80 hover:text-white"><ArrowLeft size={16} aria-hidden="true" /> Fahrer</Link>
            <div className="relative mt-2 flex flex-col items-center gap-5 text-center sm:flex-row sm:items-end sm:text-left">
              <span className="relative flex shrink-0 rounded-full border-4 shadow-[0_18px_40px_rgb(0_0_0/0.45)]" style={{ borderColor: teamColor }}>
                <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="profile" priority className="!size-40 sm:!size-48 lg:!size-56" />
                <PresenceDot online={presence.online} className="!bottom-3 !right-3 !size-6 [&>span]:!size-6 sm:!bottom-4 sm:!right-4" />
              </span>
              <div className="min-w-0 pb-1">
                <p className="text-sm font-semibold text-white/80">{[driver.league?.code ?? "Ohne Liga", `#${driver.number}`].join(" · ")}</p>
                <h1 className="mt-1 break-words text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-6xl">{driver.name}</h1>
                <p className={`mt-2 inline-flex items-center gap-2 rounded-full bg-black/30 px-3 py-1 text-xs font-semibold ${presence.online ? "text-emerald-300" : "text-white/80"}`}>
                  <span className={`size-2 rounded-full ${presence.online ? "bg-emerald-400" : presence.registered ? "bg-white/40" : "bg-amber-400/80"}`} aria-hidden="true" />
                  {presenceLabel(presence)}
                </p>
                <p className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-white/85 sm:justify-start">
                  <CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} size="sm" />
                  {driver.team ? <Link href={`/teams/${driver.team.id}`} className="inline-flex min-h-11 items-center gap-2 font-semibold hover:text-white"><TeamLogo logoUrl={driver.team.logoUrl} teamName={driver.team.name} shortName={driver.team.shortName} primaryColor={driver.team.color} size="xs" />{driver.team.name}</Link> : <span>Ohne Team</span>}
                </p>
              </div>
            </div>
            <dl className="relative mt-6 grid grid-cols-3 divide-x divide-white/20 rounded-[1.25rem] bg-black/25 py-3 text-center">
              <div><dt className="text-xs text-white/70">WM{seasonHint ? <span className="block text-[10px] text-white/55">{seasonHint}</span> : null}</dt><dd className="m-0 text-2xl font-extrabold sm:text-3xl">{wmValue}</dd></div>
              <div><dt className="text-xs text-white/70">Punkte{seasonHint ? <span className="block text-[10px] text-white/55">{seasonHint}</span> : null}</dt><dd className="m-0 text-2xl font-extrabold sm:text-3xl">{pointsValue}</dd></div>
              <div><dt className="text-xs text-white/70">Siege</dt><dd className="m-0 text-2xl font-extrabold sm:text-3xl">{driver.careerStats.wins}</dd></div>
            </dl>
            <div className="relative mt-4 flex flex-wrap gap-2">
              {!own ? <Link href={`/vergleich?b=${driver.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-black"><Swords size={16} aria-hidden="true" /> Head-to-Head</Link> : null}
              <Link href={`/statistiken/fahrer/d${driver.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black/30 px-5 text-sm font-bold text-white hover:bg-black/40"><BarChart3 size={16} aria-hidden="true" /> Statistik</Link>
              {canManage ? <Link href="/admin/drivers" className="inline-flex min-h-11 items-center rounded-full bg-black/30 px-5 text-sm font-bold text-white hover:bg-black/40">Fahrer verwalten</Link> : null}
            </div>
          </section>

          <section aria-labelledby="career" className={`${card} p-5`}>
            <h2 id="career" className="text-xl font-extrabold">Karriere</h2>
            <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">
              {career.map(([label, value]) => (
                <div key={label} className="min-w-0"><dd className="m-0 text-3xl font-extrabold tracking-[-0.03em]">{value}</dd><dt className="truncate text-xs text-[var(--color-text-muted)]">{label}</dt></div>
              ))}
            </dl>
            <div className="mt-5 grid gap-3 border-t border-[var(--color-border)] pt-4 sm:grid-cols-2">
              <div><p className="text-xs text-[var(--color-text-muted)]">Erster GP</p><p className="mt-1 font-semibold">{driver.careerStats.firstGrandPrix ?? "Noch kein Rennen erfasst"}</p></div>
              <div><p className="text-xs text-[var(--color-text-muted)]">Frühere Teams</p><div className="mt-1.5 flex flex-wrap gap-1.5">{driver.careerStats.pastTeams.length ? driver.careerStats.pastTeams.map((team) => <span key={team} className="rounded-full bg-white/10 px-3 py-1 text-sm">{team}</span>) : <span className="text-sm text-[var(--color-text-muted)]">Keine</span>}</div></div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section aria-label="Details" className={`${card} p-5`}>
              <dl className="grid grid-cols-2 gap-4">
                <div><dt className="text-xs text-[var(--color-text-muted)]">Herkunft</dt><dd className="m-0 mt-1 font-semibold"><CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} showLabel /></dd></div>
                <div><dt className="text-xs text-[var(--color-text-muted)]">Status</dt><dd className={`m-0 mt-1 font-semibold ${driver.active ? "text-green-300" : "text-[var(--color-text-muted)]"}`}>{driver.active ? "Aktiv" : "Inaktiv"}</dd></div>
                <div><dt className="text-xs text-[var(--color-text-muted)]">Liga</dt><dd className="m-0 mt-1 font-semibold">{driver.league?.name ?? "Keine"}</dd></div>
                <div><dt className="text-xs text-[var(--color-text-muted)]">Wertungseinträge</dt><dd className="m-0 mt-1 font-semibold">{driver.standingCount}</dd></div>
                <div className="col-span-2"><dt className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]"><MessageCircle size={13} aria-hidden="true" /> Discord</dt><dd className="m-0 mt-1 truncate font-semibold">{driver.user ? driver.user.displayName : "Nicht verknüpft"}</dd></div>
              </dl>
            </section>
            <LicensePointsCard total={license.total} seasonName={license.season?.name ?? null} entries={license.entries} />
          </div>

          {canEditProfile ? <div className="space-y-4"><DriverImageUploader driverId={driver.id} driverName={driver.name} initialImageUrl={driver.imageUrl} />{canManage ? <DriverCareerStatsEditor driverId={driver.id} stats={driver.careerStats} admin /> : null}</div> : null}
          <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]"><ShieldCheck size={14} aria-hidden="true" /> Zuletzt aktualisiert {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(driver.updatedAt))}</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/drivers"
            className="flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
          >
            <ArrowLeft size={16} />
            Zur Fahrerübersicht
          </Link>
          <div className="flex flex-wrap gap-2">
            {/* Full statistics of this driver across every season and league. */}
            <Link href={`/statistiken/fahrer/d${driver.id}`} className="wizard-secondary-button">
              <BarChart3 size={17} />
              Statistik
            </Link>
            {canManage ? (
              <Link href="/admin/drivers" className="wizard-primary-button">
                Fahrer verwalten
              </Link>
            ) : null}
          </div>
        </div>

        <section className="master-card overflow-hidden p-0">
          <div
            className="h-2 bg-blue-500"
            style={{ backgroundColor: driver.team?.color }}
          />
          <div className="grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:p-8">
            <div>
              <div className="mb-6 flex min-h-64 items-center justify-center overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_30%,color-mix(in_srgb,var(--color-primary)_28%,transparent),transparent_48%),#070e1b] lg:min-h-80">
                <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="profile" priority />
              </div>
              <div className="flex flex-wrap items-start gap-5">
                <CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} size="lg" />
                <div>
                  <p className="text-sm font-semibold uppercase tracking-widest text-blue-400">
                    {driver.league?.code ?? "Ohne aktuelle Liga"} · Fahrer #{driver.number}
                  </p>
                  <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">
                    {driver.name}
                  </h1>
                  <p className={`mt-2 inline-flex items-center gap-2 text-sm font-semibold ${presence.online ? "text-emerald-300" : "text-slate-400"}`}>
                    <span className={`size-2.5 rounded-full ${presence.online ? "bg-emerald-400" : presence.registered ? "bg-slate-500" : "bg-amber-400/80"}`} aria-hidden="true" />
                    {presenceLabel(presence)}
                  </p>
                  <p className="mt-2 inline-flex items-center gap-2 text-slate-400">{driver.team ? <TeamLogo logoUrl={driver.team.logoUrl} teamName={driver.team.name} shortName={driver.team.shortName} primaryColor={driver.team.color} size="xs" /> : null}{driver.team?.name ?? "Aktuell keinem Team zugeordnet"}</p>
                </div>
              </div>

              <dl className="mt-8 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-950/60 p-4"><dt className="text-xs uppercase tracking-wider text-slate-500">WM-Position</dt><dd className="mt-2 text-2xl font-black text-white">{wmValue}</dd>{seasonHint ? <p className="mt-1 text-xs text-slate-500">{seasonHint}</p> : null}</div>
                <div className="rounded-xl bg-slate-950/60 p-4"><dt className="text-xs uppercase tracking-wider text-slate-500">Punkte</dt><dd className="mt-2 text-2xl font-black text-blue-200">{pointsValue}</dd>{seasonHint ? <p className="mt-1 text-xs text-slate-500">{seasonHint}</p> : null}</div>
                <div className="rounded-xl bg-slate-950/60 p-4">
                  <dt className="text-xs uppercase tracking-wider text-slate-500">
                    Status
                  </dt>
                  <dd
                    className={`mt-2 font-semibold ${
                      driver.active ? "text-green-300" : "text-slate-400"
                    }`}
                  >
                    {driver.active ? "Aktiv" : "Inaktiv"}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-950/60 p-4">
                  <dt className="text-xs uppercase tracking-wider text-slate-500">
                    Herkunft
                  </dt>
                  <dd className="mt-2 font-semibold text-white"><CountryFlag countryCode={driver.countryCode} fallbackFlag={driver.flag} showLabel /></dd>
                </div>
                <div className="rounded-xl bg-slate-950/60 p-4">
                  <dt className="text-xs uppercase tracking-wider text-slate-500">
                    Liga
                  </dt>
                  <dd className="mt-2 font-semibold text-white">
                    {driver.league?.name ?? "Aktuell keiner Liga zugeordnet"}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-950/60 p-4">
                  <dt className="text-xs uppercase tracking-wider text-slate-500">
                    Team
                  </dt>
                  <dd className="mt-2 font-semibold text-white">
                    {driver.team ? (
                      <Link
                        href={`/teams/${driver.team.id}`}
                        className="inline-flex items-center gap-2 transition hover:text-blue-300"
                      >
                        <TeamLogo logoUrl={driver.team.logoUrl} teamName={driver.team.name} shortName={driver.team.shortName} primaryColor={driver.team.color} size="xs" />
                        {driver.team.name}
                      </Link>
                    ) : (
                      "Ohne Team"
                    )}
                  </dd>
                </div>
              </dl>
              <section className="mt-8" aria-labelledby="career-stats-title">
                <p className="eyebrow">Gesamte FRL-Laufbahn</p>
                <h2 id="career-stats-title" className="mt-2 text-2xl font-black text-white">Karrierestatistik</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <DriverStat label="Gefahrene Rennen" value={driver.careerStats.raceStarts} />
                  <DriverStat label="Siege" value={driver.careerStats.wins} />
                  <DriverStat label="Podien" value={driver.careerStats.podiums} />
                  <DriverStat label="Pole Positions" value={driver.careerStats.poles} />
                  <DriverStat label="Fastest Laps" value={driver.careerStats.fastestLaps} />
                  <DriverStat label="Punkte" value={driver.careerStats.points} />
                </div>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4"><dt className="text-xs uppercase tracking-wider text-slate-500">Erster GP</dt><dd className="mt-2 font-semibold text-white">{driver.careerStats.firstGrandPrix ?? "Noch kein Rennen erfasst"}</dd></div>
                  <div className="rounded-xl border border-white/5 bg-slate-950/40 p-4"><dt className="text-xs uppercase tracking-wider text-slate-500">Vergangene Teams</dt><dd className="mt-2 flex flex-wrap gap-2">{driver.careerStats.pastTeams.length ? driver.careerStats.pastTeams.map((team) => <span key={team} className="rounded-full bg-slate-800 px-3 py-1 text-sm text-slate-200">{team}</span>) : <span className="text-sm text-slate-400">Keine früheren Teams erfasst</span>}</dd></div>
                </dl>
              </section>
              {canEditProfile ? <div className="mt-5 space-y-4"><DriverImageUploader driverId={driver.id} driverName={driver.name} initialImageUrl={driver.imageUrl} />{canManage ? <DriverCareerStatsEditor driverId={driver.id} stats={driver.careerStats} admin /> : null}</div> : null}
            </div>

            <aside className="space-y-4">
              <LicensePointsCard
                total={license.total}
                seasonName={license.season?.name ?? null}
                entries={license.entries}
              />
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
                <MessageCircle className="text-blue-400" size={22} />
                <h2 className="mt-3 font-semibold text-white">
                  Discord-Verknüpfung
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {driver.user
                    ? driver.user.displayName
                    : "Kein Discord-Benutzer verknüpft"}
                </p>
                {driver.user?.discordId ? (
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {driver.user.discordId}
                  </p>
                ) : null}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
                <ShieldCheck className="text-blue-400" size={22} />
                <h2 className="mt-3 font-semibold text-white">Race Control</h2>
                <p className="mt-2 text-sm text-slate-400">
                  {driver.standingCount} Wertungseinträge
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <BadgeInfo size={15} />
                Zuletzt aktualisiert{" "}
                {new Intl.DateTimeFormat("de-DE", {
                  dateStyle: "medium",
                }).format(new Date(driver.updatedAt))}
              </div>
            </aside>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}

function DriverStat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-white/5 bg-slate-950/40 p-3 text-center"><p className="text-xl font-black text-white">{value}</p><p className="mt-1 text-xs text-slate-500">{label}</p></div>;
}
