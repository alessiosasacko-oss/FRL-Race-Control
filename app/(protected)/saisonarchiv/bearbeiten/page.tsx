import Link from "next/link";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, Archive, ChevronRight } from "lucide-react";
import ArchiveRaceEditor from "@/components/archive/ArchiveRaceEditor";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { knownDriverNames } from "@/lib/archive/archive";
import { archiveSeasonTeams, getArchiveEditRace, getArchiveEditRounds, listArchiveEditSeasons, type ArchiveEditRound } from "@/lib/archive/edit";
import { displayDriverName } from "@/lib/archive/rows";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { leagueAccentColor } from "@/lib/championship/league-colors";
import { archiveTrack } from "@/lib/wrapped/archive";

export const metadata = { title: "Saisonarchiv bearbeiten" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type AccentStyle = CSSProperties & Record<`--${string}`, string>;

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function day(iso: string | null) {
  return iso ? dateFormat.format(new Date(`${iso}T00:00:00.000Z`)) : "Datum unbekannt";
}

/**
 * Former seasons, edited like the Ergebnis-Center: season → race → league → Qualifying / Rennen.
 * The archive only counts for statistics and careers; nothing here touches WM tables or finances.
 */
export default async function ArchiveEditPage({ searchParams }: Props) {
  await requirePermission(Permission.ManageResults);
  const params = await searchParams;
  const seasons = await listArchiveEditSeasons();
  if (!seasons.length) {
    return (
      <AppLayout>
        <div className="page-stack">
          <PageHeader title="Saisonarchiv bearbeiten" eyebrow="Frühere Saisons" icon={Archive} backHref="/saisonarchiv" backLabel="Zurück zum Saisonarchiv" />
          <EmptyState title="Noch keine alten Saisons" description="Alte Saisons kommen über Administration → Archiv in die App." />
        </div>
      </AppLayout>
    );
  }
  const season = seasons.find((entry) => entry.number === Number(first(params.s))) ?? seasons[0];
  const rounds = await getArchiveEditRounds(season.number);
  const round = rounds.find((entry) => entry.round === Number(first(params.runde))) ?? null;
  const leagueEntry = round?.leagues.find((entry) => entry.leagueCode === first(params.liga)) ?? null;
  const href = (query: { s: number; runde?: number; liga?: string }) =>
    `/saisonarchiv/bearbeiten?s=${query.s}${query.runde ? `&runde=${query.runde}` : ""}${query.liga ? `&liga=${encodeURIComponent(query.liga)}` : ""}`;

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Saisonarchiv bearbeiten"
          eyebrow={season.name}
          subtitle={round ? undefined : "Rennen wählen, dann die Liga, dann Qualifying und Rennen bearbeiten. Zählt nur für Statistiken und Karrieren – WM-Tabellen und Finanzen bleiben unberührt."}
          icon={Archive}
          backHref="/saisonarchiv"
          backLabel="Zurück zum Saisonarchiv"
        />

        <nav aria-label="Saison wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {seasons.map((entry) => {
            const active = entry.number === season.number;
            return (
              <Link
                key={entry.number}
                href={href({ s: entry.number })}
                aria-current={active ? "page" : undefined}
                className={`grid min-h-11 shrink-0 place-items-center rounded-xl border px-4 text-sm font-black transition ${active ? "border-transparent bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
              >
                {entry.name}
              </Link>
            );
          })}
        </nav>

        <nav aria-label="Schritte" className="min-w-0">
          <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            {[
              { label: "Rennen", href: round ? href({ s: season.number }) : null },
              { label: round ? `R${round.round} ${archiveTrack(round.name).name}` : "Liga", href: round && leagueEntry ? href({ s: season.number, runde: round.round }) : null },
              { label: leagueEntry ? leagueEntry.leagueCode : round ? "Liga wählen" : "Ergebnis", href: null },
            ].map((item, index, items) => (
              <li key={index} className="flex min-w-0 items-center gap-1">
                {index ? <ChevronRight size={15} className="shrink-0 text-slate-600" aria-hidden="true" /> : null}
                {item.href ? (
                  <Link href={item.href} className="inline-flex min-h-11 min-w-0 items-center rounded-lg px-2 font-bold text-[var(--color-primary)] hover:bg-white/5"><span className="truncate">{item.label}</span></Link>
                ) : (
                  <span aria-current={index === items.length - 1 ? "step" : undefined} className={`inline-flex min-h-11 min-w-0 items-center px-2 font-bold ${index === items.length - 1 ? "text-white" : "text-slate-500"}`}><span className="truncate">{item.label}</span></span>
                )}
              </li>
            ))}
          </ol>
        </nav>

        {!round ? (
          <RoundPicker rounds={rounds} href={(runde) => href({ s: season.number, runde })} />
        ) : !leagueEntry ? (
          <LeaguePicker round={round} href={(liga) => href({ s: season.number, runde: round.round, liga })} />
        ) : (
          <RaceEditor raceId={leagueEntry.raceId} backHref={href({ s: season.number, runde: round.round })} />
        )}
      </div>
    </AppLayout>
  );
}

function RoundPicker({ rounds, href }: { rounds: ArchiveEditRound[]; href: (round: number) => string }) {
  if (!rounds.length) return <p className="master-card text-center text-slate-400">In dieser Saison sind keine Rennen im Archiv.</p>;
  return (
    <ol className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rounds.map((round) => {
        const track = archiveTrack(round.name);
        return (
          <li key={round.round} className="min-w-0">
            <Link href={href(round.round)} className="group flex h-full min-h-24 min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)] p-4 transition hover:border-slate-500">
              <div className="flex min-w-0 items-center gap-3">
                <span className="pos-badge !h-9 !w-12 shrink-0 !text-sm">R{String(round.round).padStart(2, "0")}</span>
                <CountryFlag countryCode={track.countryCode} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-black text-white">{track.name}</span>
                  <span className="block truncate text-xs text-slate-400">{day(round.date)}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <ul className="mt-auto flex flex-wrap gap-1.5" aria-label="Ligen">
                {round.leagues.map((league, index) => (
                  <li key={league.raceId} className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-white/[0.03] px-1.5 py-0.5 text-[0.7rem] font-black text-slate-200" style={{ "--league-color": leagueAccentColor({ code: league.leagueCode }, index) } as AccentStyle}>
                    <span aria-hidden="true" className="h-2.5 w-1 rounded-sm bg-[var(--league-color)]" />
                    {league.leagueCode}
                    <span className="font-semibold text-slate-500">{league.results}</span>
                  </li>
                ))}
              </ul>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function LeaguePicker({ round, href }: { round: ArchiveEditRound; href: (league: string) => string }) {
  return (
    <ol className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {round.leagues.map((league, index) => (
        <li key={league.raceId} className="min-w-0" style={{ "--league-color": leagueAccentColor({ code: league.leagueCode }, index) } as AccentStyle}>
          <Link href={href(league.leagueCode)} className="group relative flex h-full min-h-24 min-w-0 items-center gap-3 overflow-hidden rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)] p-4 pl-5 transition hover:border-[var(--league-color)]">
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[var(--league-color)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-3xl font-black leading-none text-white">{league.leagueCode}</span>
              <span className="mt-1 block truncate text-xs text-slate-400">
                {league.results} Ergebnisse{league.winner ? ` · Sieger ${displayDriverName(league.winner)}` : ""}
              </span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ol>
  );
}

async function RaceEditor({ raceId, backHref }: { raceId: number; backHref: string }) {
  const race = await getArchiveEditRace(raceId);
  if (!race) notFound();
  const [drivers, teams] = await Promise.all([knownDriverNames(600), archiveSeasonTeams(race.seasonNumber, race.leagueCode)]);
  const track = archiveTrack(race.name);
  const accent = leagueAccentColor({ code: race.leagueCode });
  return (
    <section className="min-w-0" style={{ "--league-color": accent } as AccentStyle}>
      <div className="surface-panel mb-5 flex min-w-0 items-center gap-3 p-3 sm:p-4">
        <Link href={backHref} aria-label="Zurück zur Ligawahl" className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-200 hover:bg-white/5">
          <ArrowLeft size={18} />
        </Link>
        <span className="grid h-11 min-w-14 shrink-0 place-items-center rounded-xl bg-[var(--league-color)] px-2 text-lg font-black text-black">{race.leagueCode}</span>
        <div className="min-w-0">
          <p className="truncate font-black text-white">R{String(race.round).padStart(2, "0")} · {track.name}</p>
          <p className="truncate text-xs text-slate-400">{race.seasonName} · {day(race.date)}</p>
        </div>
      </div>
      <ArchiveRaceEditor key={race.id} race={race} drivers={drivers} teams={teams} accent={accent} />
    </section>
  );
}
