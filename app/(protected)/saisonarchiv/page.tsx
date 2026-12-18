import Image from "next/image";
import Link from "next/link";
import { Archive, CalendarDays, ChevronDown, Crown, Flag, Gauge, PencilLine, Sparkles, Timer, Trophy, Users } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { getArchiveSeasonDetail, getTeamBranding, listArchiveSeasons, type SeasonArchiveSeason, type SeasonArchiveStanding, type TeamBranding } from "@/lib/archive/seasons";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { archiveTrack } from "@/lib/wrapped/archive";

export const metadata = { title: "Saisonarchiv" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const shortDateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const pointsFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function day(iso: string | null, short = false): string {
  return iso ? (short ? shortDateFormat : dateFormat).format(new Date(`${iso}T00:00:00.000Z`)) : "–";
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function safeColor(color: string | null | undefined, fallback = "#64748b"): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

/** Team logo from the app's team, or a colour dot when there is none. */
function TeamMark({ team, branding, size = "sm" }: { team: string | null; branding: Map<string, TeamBranding>; size?: "sm" | "md" | "lg" }) {
  if (!team) return null;
  const brand = branding.get(team);
  const box = size === "lg" ? "size-10" : size === "md" ? "size-7" : "size-5";
  if (brand?.logoUrl) {
    return (
      <span className={`relative inline-block shrink-0 ${box}`}>
        <Image src={brand.logoUrl} alt={`${team} Logo`} fill sizes={size === "lg" ? "40px" : "28px"} className="object-contain" />
      </span>
    );
  }
  return <span aria-hidden="true" className={`inline-block shrink-0 rounded-full ${size === "sm" ? "size-2.5" : "size-3.5"}`} style={{ background: safeColor(brand?.color) }} />;
}

function DriverName({ row, className = "" }: { row: Pick<SeasonArchiveStanding, "name" | "driverId">; className?: string }) {
  return row.driverId ? (
    <Link href={`/drivers/${row.driverId}`} className={`hover:underline ${className}`}>
      {row.name}
    </Link>
  ) : (
    <span className={className}>{row.name}</span>
  );
}

const medal = ["bg-amber-400 text-amber-950", "bg-slate-300 text-slate-900", "bg-orange-400 text-orange-950"];

type SeasonGroup = { number: number; name: string; startsOn: string | null; endsOn: string | null; leagues: SeasonArchiveSeason[] };

function groupSeasons(seasons: readonly SeasonArchiveSeason[]): SeasonGroup[] {
  const groups = new Map<number, SeasonGroup>();
  for (const season of seasons) {
    const group = groups.get(season.sortOrder) ?? { number: season.sortOrder, name: season.name, startsOn: season.startsOn, endsOn: season.endsOn, leagues: [] };
    group.leagues.push(season);
    if (season.startsOn && (!group.startsOn || season.startsOn < group.startsOn)) group.startsOn = season.startsOn;
    if (season.endsOn && (!group.endsOn || season.endsOn > group.endsOn)) group.endsOn = season.endsOn;
    groups.set(season.sortOrder, group);
  }
  for (const group of groups.values()) group.leagues.sort((a, b) => a.leagueCode.localeCompare(b.leagueCode, "de", { numeric: true }));
  return [...groups.values()].sort((a, b) => b.number - a.number);
}

export default async function SeasonArchivePage({ searchParams }: Props) {
  const user = await requirePermission(Permission.ViewChampionship);
  const canEdit = hasPermission(user.roles, Permission.ManageResults);
  const params = await searchParams;
  const [seasons, branding] = await Promise.all([listArchiveSeasons(), getTeamBranding()]);

  if (seasons.length === 0) {
    return (
      <AppLayout>
        <div className="page-stack">
          <PageHeader title="Saisonarchiv" eyebrow="Frühere Saisons" icon={Archive} />
          <EmptyState title="Noch keine alten Saisons" description="Sobald frühere Saisons im Archiv stehen, findest du hier Kalender, Ergebnisse und Endstände." />
        </div>
      </AppLayout>
    );
  }

  const groups = groupSeasons(seasons);
  // Old links used ?liga=F1&saison=<id>; new ones ?s=<season number>&liga=F1.
  const legacy = seasons.find((entry) => entry.id === Number(first(params.saison)));
  const requestedNumber = legacy?.sortOrder ?? Number(first(params.s));
  const group = groups.find((entry) => entry.number === requestedNumber) ?? groups[0];
  const requestedLeague = legacy?.leagueCode ?? first(params.liga);
  const season = group.leagues.find((entry) => entry.leagueCode === requestedLeague) ?? group.leagues[0];

  const { calendar, standings, teams } = await getArchiveSeasonDetail(season.id);
  const [champion, second, third] = standings;
  const championColor = safeColor(champion?.team ? branding.get(champion.team)?.color : null, "#3b82f6");
  const winners = new Set(calendar.map((race) => race.winner).filter(Boolean)).size;
  const mostWins = [...standings].sort((a, b) => b.wins - a.wins)[0];
  const mostPoles = [...standings].sort((a, b) => b.poles - a.poles)[0];
  const leader = Math.max(1, standings[0]?.points ?? 1);
  const teamLeader = Math.max(1, teams[0]?.points ?? 1);
  const topRows = standings.slice(0, 12);
  const restRows = standings.slice(12);
  const href = (number: number, league?: string) => `/saisonarchiv?s=${number}${league ? `&liga=${encodeURIComponent(league)}` : ""}`;

  const standingRow = (row: SeasonArchiveStanding, index: number) => (
    <li key={row.key} className="relative grid min-h-14 grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 lg:grid-cols-[2rem_auto_minmax(0,1fr)_3rem_3rem_3rem_4.5rem]">
      <span className={`grid size-7 place-items-center rounded-full text-xs font-black ${medal[index] ?? "text-[var(--color-text-muted)]"}`}>{index + 1}</span>
      <DriverAvatar imageUrl={row.imageUrl} name={row.name} size="xs" />
      <span className="min-w-0">
        <DriverName row={row} className="block truncate font-bold" />
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
          <TeamMark team={row.team} branding={branding} />
          <span className="truncate">{row.team ?? "–"}</span>
          <span className="shrink-0 lg:hidden">· {row.wins} S · {row.podiums} P</span>
        </span>
      </span>
      <span className="hidden text-center text-sm tabular-nums lg:block">{row.wins}</span>
      <span className="hidden text-center text-sm tabular-nums lg:block">{row.podiums}</span>
      <span className="hidden text-center text-sm tabular-nums lg:block">{row.poles}</span>
      <span className="text-right font-black tabular-nums">{pointsFormat.format(row.points)}</span>
      <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full">
        <span className="block h-full rounded-full opacity-60" style={{ width: `${(row.points / leader) * 100}%`, background: safeColor(row.team ? branding.get(row.team)?.color : null) }} />
      </span>
    </li>
  );

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Saisonarchiv" eyebrow="Frühere Saisons" subtitle="Jede vergangene Saison: Champions, Endstand, Teams und alle Rennen." icon={Archive}>
          {canEdit ? (
            <Link href={`/saisonarchiv/bearbeiten?s=${group.number}`} className="wizard-secondary-button">
              <PencilLine size={17} />
              Ergebnisse bearbeiten
            </Link>
          ) : null}
        </PageHeader>

        {/* 1. Season, 2. league */}
        <nav aria-label="Saison wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {groups.map((entry) => {
            const active = entry.number === group.number;
            return (
              <Link
                key={entry.number}
                href={href(entry.number, season.leagueCode)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 shrink-0 flex-col justify-center rounded-2xl border px-4 py-2 transition ${active ? "border-transparent bg-[var(--color-primary)] text-white shadow-lg" : "border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
              >
                <span className="text-base font-black leading-tight">{entry.name}</span>
                <span className={`text-[11px] ${active ? "text-white/80" : ""}`}>{entry.startsOn ? `${day(entry.startsOn, true)} – ${day(entry.endsOn)}` : `${entry.leagues.length} Ligen`}</span>
              </Link>
            );
          })}
        </nav>

        <nav aria-label="Liga wählen" className="flex flex-wrap gap-2">
          {group.leagues.map((entry) => {
            const active = entry.id === season.id;
            return (
              <Link
                key={entry.id}
                href={href(group.number, entry.leagueCode)}
                aria-current={active ? "page" : undefined}
                className={`grid min-h-11 min-w-14 place-items-center rounded-xl border px-3 text-sm font-black transition ${active ? "border-[var(--color-primary)] bg-[var(--color-primary)]/15 text-[var(--color-text)]" : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
              >
                {entry.leagueCode}
              </Link>
            );
          })}
        </nav>

        {/* Champion */}
        <section
          aria-label="Meister"
          className="relative min-w-0 overflow-hidden rounded-3xl border p-5 sm:p-7"
          style={{ borderColor: `color-mix(in srgb, ${championColor} 50%, transparent)`, background: `radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, ${championColor} 38%, transparent), transparent 60%), var(--color-card)` }}
        >
          <p className="text-sm font-bold text-[var(--color-text-muted)]">
            {season.leagueCode} · {season.name}
            {season.startsOn ? ` · ${day(season.startsOn)} – ${day(season.endsOn)}` : ""} · {calendar.length} Rennen
          </p>
          {champion ? (
            <div className="mt-4 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center">
              <div className="flex min-w-0 items-center gap-4 sm:gap-6">
                <span className="relative shrink-0">
                  <DriverAvatar imageUrl={champion.imageUrl} name={champion.name} size="profile" className="size-24! text-2xl! ring-4 ring-amber-400/70 sm:size-32! sm:text-3xl!" priority />
                  <span className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full bg-amber-400 text-amber-950 shadow-lg">
                    <Crown size={18} aria-hidden="true" />
                  </span>
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                    <Trophy size={14} aria-hidden="true" /> Meister
                  </p>
                  <DriverName row={champion} className="mt-1 block break-words text-2xl font-black leading-tight sm:text-4xl" />
                  <p className="mt-2 flex items-center gap-2 text-sm text-[var(--color-text-muted)]">
                    <TeamMark team={champion.team} branding={branding} size="md" />
                    <span className="truncate">{champion.team ?? "–"}</span>
                  </p>
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span><b className="text-lg font-black tabular-nums">{pointsFormat.format(champion.points)}</b> Punkte</span>
                    <span><b className="text-lg font-black tabular-nums">{champion.wins}</b> Siege</span>
                    <span><b className="text-lg font-black tabular-nums">{champion.podiums}</b> Podien</span>
                  </p>
                </div>
              </div>
              {second ? (
                <ol className="grid min-w-0 gap-2" aria-label="Podium">
                  {[second, third].filter(Boolean).map((row, index) => (
                    <li key={row!.key} className="flex min-h-14 min-w-0 items-center gap-3 rounded-2xl bg-black/20 px-3 py-2">
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-black ${medal[index + 1]}`}>{index + 2}</span>
                      <DriverAvatar imageUrl={row!.imageUrl} name={row!.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <DriverName row={row!} className="block truncate font-bold" />
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                          <TeamMark team={row!.team} branding={branding} />
                          <span className="truncate">{row!.team ?? "–"}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <b className="block font-black tabular-nums">{pointsFormat.format(row!.points)}</b>
                        <span className="block text-[11px] text-[var(--color-text-muted)]">−{pointsFormat.format(champion.points - row!.points)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--color-text-muted)]">Für diese Liga gibt es noch keine Ergebnisse.</p>
          )}
        </section>

        {/* Key numbers */}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)]"><CalendarDays size={14} aria-hidden="true" />Rennen</p>
            <p className="mt-1 text-2xl font-black">{calendar.length}</p>
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)]"><Flag size={14} aria-hidden="true" />Verschiedene Sieger</p>
            <p className="mt-1 text-2xl font-black">{winners}</p>
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)]"><Trophy size={14} aria-hidden="true" />Meiste Siege</p>
            <p className="mt-1 truncate text-lg font-black">{mostWins && mostWins.wins ? mostWins.name : "–"}</p>
            {mostWins && mostWins.wins ? <p className="text-xs text-[var(--color-text-muted)]">{mostWins.wins} Siege</p> : null}
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)]"><Gauge size={14} aria-hidden="true" />Meiste Poles</p>
            <p className="mt-1 truncate text-lg font-black">{mostPoles && mostPoles.poles ? mostPoles.name : "–"}</p>
            {mostPoles && mostPoles.poles ? <p className="text-xs text-[var(--color-text-muted)]">{mostPoles.poles} Poles</p> : null}
          </div>
        </div>

        {/* Side by side only from xl: with the sidebar, lg leaves too little room for the name column. */}
        <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start">
          {/* Drivers */}
          <section className="min-w-0" aria-labelledby="endstand">
            <h2 id="endstand" className="mb-3 flex items-center gap-2 text-lg font-black"><Users size={18} aria-hidden="true" />Fahrerwertung</h2>
            <div className="surface-panel min-w-0 overflow-hidden">
              <div className="hidden grid-cols-[2rem_auto_minmax(0,1fr)_3rem_3rem_3rem_4.5rem] gap-x-3 border-b border-[var(--color-border)] px-3 py-2 text-xs font-bold text-[var(--color-text-muted)] lg:grid">
                <span>Pos</span>
                <span className="w-8" />
                <span>Fahrer</span>
                <span className="text-center">Siege</span>
                <span className="text-center">Podien</span>
                <span className="text-center">Poles</span>
                <span className="text-right">Punkte</span>
              </div>
              <ol className="divide-y divide-[var(--color-border)]">{topRows.map((row, index) => standingRow(row, index))}</ol>
              {restRows.length ? (
                <details className="group border-t border-[var(--color-border)]">
                  <summary className="flex min-h-12 cursor-pointer items-center justify-center gap-2 text-sm font-bold text-[var(--color-primary)]">
                    Alle {standings.length} Fahrer zeigen <ChevronDown size={16} className="transition group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <ol start={13} className="divide-y divide-[var(--color-border)] border-t border-[var(--color-border)]">{restRows.map((row, index) => standingRow(row, index + 12))}</ol>
                </details>
              ) : null}
            </div>
          </section>

          {/* Teams */}
          <div className="grid min-w-0 gap-6">
            <section className="min-w-0" aria-labelledby="teams">
              <h2 id="teams" className="mb-3 flex items-center gap-2 text-lg font-black"><Trophy size={18} aria-hidden="true" />Teamwertung</h2>
              <ol className="surface-panel divide-y divide-[var(--color-border)] overflow-hidden">
                {teams.map((row, index) => {
                  const color = safeColor(branding.get(row.team)?.color);
                  return (
                    <li key={row.team} className="relative flex min-h-14 items-center gap-3 px-3 py-2">
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-black ${medal[index] ?? "text-[var(--color-text-muted)]"}`}>{index + 1}</span>
                      <TeamMark team={row.team} branding={branding} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{row.team}</span>
                        <span className="block text-xs text-[var(--color-text-muted)]">{row.wins} Siege · {row.podiums} Podien · {row.drivers} Fahrer</span>
                      </span>
                      <span className="shrink-0 font-black tabular-nums">{pointsFormat.format(row.points)}</span>
                      <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5">
                        <span className="block h-full rounded-full opacity-70" style={{ width: `${(row.points / teamLeader) * 100}%`, background: color }} />
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-xs text-[var(--color-text-muted)]">Punkte aller Fahrer, die zuletzt für das Team gefahren sind.</p>
            </section>

            {season.wrappedPublished ? (
              <Link href={`/wrapped/a${group.number}/saison`} className="surface-panel flex min-h-14 items-center gap-3 px-4 py-3 font-bold transition hover:border-[var(--color-primary)]">
                <Sparkles size={20} className="shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  FRL Wrapped {group.name}
                  <span className="block text-xs font-normal text-[var(--color-text-muted)]">Die ganze Saison als Story</span>
                </span>
              </Link>
            ) : null}
          </div>
        </div>

        {/* Races */}
        <section className="min-w-0" aria-labelledby="kalender">
          <h2 id="kalender" className="mb-3 flex items-center gap-2 text-lg font-black"><CalendarDays size={18} aria-hidden="true" />Alle Rennen</h2>
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {calendar.map((race) => {
              const track = archiveTrack(race.name);
              const winnerColor = safeColor(race.winnerTeam ? branding.get(race.winnerTeam)?.color : null);
              return (
                <li key={race.id} className="surface-panel min-w-0 overflow-hidden">
                  <div className="h-1" style={{ background: winnerColor }} aria-hidden="true" />
                  <div className="p-3">
                    <div className="flex items-center gap-2">
                      <CountryFlag countryCode={track.countryCode} size="sm" />
                      <p className="min-w-0 flex-1 truncate font-black">
                        <span className="text-[var(--color-text-muted)]">R{race.round}</span> {track.name}
                      </p>
                      <span className="shrink-0 text-xs font-semibold text-[var(--color-text-muted)]">{day(race.date)}</span>
                      {canEdit ? (
                        <Link href={`/saisonarchiv/bearbeiten?s=${group.number}&runde=${race.round}&liga=${encodeURIComponent(season.leagueCode)}`} aria-label={`R${race.round} ${track.name} bearbeiten`} className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]">
                          <PencilLine size={16} />
                        </Link>
                      ) : null}
                    </div>
                    {race.winner ? (
                      <div className="mt-3 flex min-w-0 items-center gap-2.5">
                        <DriverAvatar imageUrl={race.winnerImageUrl} name={race.winner} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-bold text-amber-300">Sieger</span>
                          {race.winnerDriverId ? (
                            <Link href={`/drivers/${race.winnerDriverId}`} className="block truncate font-bold hover:underline">{race.winner}</Link>
                          ) : (
                            <span className="block truncate font-bold">{race.winner}</span>
                          )}
                        </span>
                        <TeamMark team={race.winnerTeam} branding={branding} size="md" />
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-[var(--color-text-muted)]">Kein Ergebnis</p>
                    )}
                    <div className="mt-3 flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-t border-[var(--color-border)] pt-2 text-xs text-[var(--color-text-muted)]">
                      <span className="inline-flex min-w-0 items-center gap-1"><Gauge size={13} aria-label="Pole" /> <span className="truncate">{race.pole ?? "–"}</span></span>
                      <span className="inline-flex min-w-0 items-center gap-1"><Timer size={13} aria-label="Schnellste Runde" /> <span className="truncate">{race.fastestLap ?? "–"}</span></span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </AppLayout>
  );
}
