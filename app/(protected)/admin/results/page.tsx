import Link from "next/link";
import type { CSSProperties } from "react";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, Flag, Trophy } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import ResultsEditor from "@/components/championship/ResultsEditor";
import ScreenshotImportPanel from "@/components/championship/ScreenshotImportPanel";
import ResultFinancePanel from "@/components/finance/ResultFinancePanel";
import CountryFlag from "@/components/ui/CountryFlag";
import PageHeader from "@/components/ui/PageHeader";
import { ResultSession } from "@/domain";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { leagueAccentColor, leagueShortLabel } from "@/lib/championship/league-colors";
import { getResultAdminData } from "@/lib/championship/queries";
import {
  combinedStatus,
  getResultCenterRaces,
  getResultCenterSeason,
  type ResultCenterLeague,
  type ResultCenterRace,
} from "@/lib/championship/result-center";
import type { ResultWorkspaceStatus } from "@/lib/championship/result-workspace";
import { resultSessionInputSchema } from "@/lib/championship/schemas";
import { getResultFinancePanelData } from "@/lib/finance/queries";
import { visionConfigured } from "@/lib/archive/vision";

type ResultsAdminPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

const statusLabels: Record<ResultWorkspaceStatus, string> = {
  PUBLISHED: "Live",
  DRAFT: "Entwurf",
  NOT_STARTED: "Offen",
};

const statusDot: Record<ResultWorkspaceStatus, string | undefined> = {
  PUBLISHED: "done",
  DRAFT: "draft",
  NOT_STARTED: undefined,
};

/** Short session names for the switch, so three buttons fit next to each other on a phone. */
const sessionShort: Record<ResultSession, string> = {
  [ResultSession.Qualifying]: "Qualifying",
  [ResultSession.Sprint]: "Sprint",
  [ResultSession.Race]: "Rennen",
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function positiveInt(value: string | string[] | undefined) {
  const number = Number(first(value));
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

function roundLabel(round: number) {
  return `R${String(round).padStart(2, "0")}`;
}

function raceDate(race: ResultCenterRace) {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: race.timezone }).format(new Date(race.scheduledAt));
}

/**
 * Ergebnis-Center in three steps, one screen each:
 * 1. race weekend of the active season, 2. league (F1–F7), 3. the results with a
 * Qualifying / (Sprint) / Rennen switch and the editor across the full width.
 * Older seasons are opened from the season archive with the same steps (?seasonId=…).
 */
export default async function ResultsAdminPage({ searchParams }: ResultsAdminPageProps) {
  await requirePermission(Permission.ManageResults);
  const params = await searchParams;
  const season = await getResultCenterSeason(positiveInt(params.seasonId));
  const races = season ? await getResultCenterRaces(season.id) : [];
  const race = races.find((entry) => entry.id === positiveInt(params.raceId)) ?? null;
  const league = race?.leagues.find((entry) => entry.id === positiveInt(params.leagueId)) ?? null;
  // Links keep the season only when it is not the active one (archive deep links).
  const seasonParam = season && positiveInt(params.seasonId) === season.id ? `seasonId=${season.id}&` : "";
  const base = "/admin/results";
  const raceHref = (raceId: number) => `${base}?${seasonParam}raceId=${raceId}`;
  const leagueHref = (raceId: number, leagueId: number, session: ResultSession) => `${base}?${seasonParam}raceId=${raceId}&leagueId=${leagueId}&session=${session}`;

  return (
    <AppLayout>
      <div className="page-stack page-accent-results min-w-0">
        <PageHeader
          title="Ergebnis-Center"
          eyebrow={season ? `${season.name}${season.archived ? " · Archiv" : " · aktive Saison"}` : "Timing & classification"}
          subtitle={race ? undefined : "Rennen wählen, dann die Liga, dann Qualifying und Rennen eintragen. Fahrer-WM, Team-WM und Gesamt-Team-WM rechnen sich danach automatisch neu."}
          icon={Flag}
        >
          <Link href="/championship" className="wizard-secondary-button">
            <Trophy size={17} />
            WM ansehen
          </Link>
        </PageHeader>

        <Steps race={race} league={league} base={`${base}${seasonParam ? `?${seasonParam.slice(0, -1)}` : ""}`} raceHref={raceHref} />

        {!season || races.length === 0 ? (
          <div className="master-card text-center text-slate-400">
            Für die aktive Saison sind noch keine Rennen angelegt. Lege zuerst unter Administration → Rennen ein Rennwochenende an.
          </div>
        ) : !race ? (
          <RacePicker races={races} raceHref={raceHref} />
        ) : !league ? (
          <LeaguePicker race={race} leagueHref={leagueHref} />
        ) : (
          <ResultWorkspace
            race={race}
            league={league}
            seasonId={season.id}
            session={resultSessionInputSchema.catch(ResultSession.Qualifying).parse(first(params.session))}
            importStamp={/^\d{1,15}$/.test(first(params.import) ?? "") ? first(params.import)! : ""}
            leagueHref={leagueHref}
            backHref={raceHref(race.id)}
          />
        )}
      </div>
    </AppLayout>
  );
}

/** Where you are: Rennen › R07 Miami › F2 – each step links back. */
function Steps({ race, league, base, raceHref }: { race: ResultCenterRace | null; league: ResultCenterLeague | null; base: string; raceHref: (id: number) => string }) {
  const items = [
    { label: "Rennen", href: race ? base : null },
    ...(race ? [{ label: `${roundLabel(race.round)} ${race.name}`, href: league ? raceHref(race.id) : null }] : [{ label: "Liga", href: null }]),
    ...(league ? [{ label: leagueShortLabel(league.code), href: null }] : race ? [{ label: "Liga wählen", href: null }] : [{ label: "Ergebnis", href: null }]),
  ];
  return (
    <nav aria-label="Schritte" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
        {items.map((item, index) => (
          <li key={index} className="flex min-w-0 items-center gap-1">
            {index ? <ChevronRight size={15} className="shrink-0 text-slate-600" aria-hidden="true" /> : null}
            {item.href ? (
              <Link href={item.href} className="inline-flex min-h-11 min-w-0 items-center rounded-lg px-2 font-bold text-[var(--page-accent,var(--color-primary))] hover:bg-white/5">
                <span className="truncate">{item.label}</span>
              </Link>
            ) : (
              <span aria-current={index === items.length - 1 ? "step" : undefined} className={`inline-flex min-h-11 min-w-0 items-center px-2 font-bold ${index === items.length - 1 ? "text-white" : "text-slate-500"}`}>
                <span className="truncate">{item.label}</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function LeagueChips({ race }: { race: ResultCenterRace }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Stand der Ligen">
      {race.leagues.map((league, index) => {
        const status = combinedStatus(league.sessions.map((entry) => entry.status));
        return (
          <li
            key={league.id}
            title={`${leagueShortLabel(league.code)}: ${statusLabels[status]}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-white/[0.03] px-1.5 py-0.5 text-[0.7rem] font-black text-slate-200"
            style={{ "--league-color": leagueAccentColor(league, index) } as AccentStyle}
          >
            <span aria-hidden="true" className="h-2.5 w-1 rounded-sm bg-[var(--league-color)]" />
            {leagueShortLabel(league.code)}
            <span className="status-dot" data-state={statusDot[status]} />
            <span className="sr-only">{statusLabels[status]}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Step 1: every race weekend of the season as a card. */
function RacePicker({ races, raceHref }: { races: ResultCenterRace[]; raceHref: (id: number) => string }) {
  const now = Date.now();
  // The weekend to work on: the latest one already driven that is not fully live.
  const due = [...races].reverse().find((race) => new Date(race.scheduledAt).getTime() <= now
    && race.leagues.some((league) => league.sessions.some((entry) => entry.status !== "PUBLISHED")));
  return (
    <section aria-labelledby="race-picker-heading" data-tour="results-event" className="min-w-0">
      <h2 id="race-picker-heading" className="mb-3 flex items-center gap-2.5 text-lg font-black uppercase tracking-[0.02em] text-white">
        <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-[var(--page-accent,var(--color-primary))]" />
        Rennen wählen
      </h2>
      <ol className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {races.map((race) => {
          const statuses = race.leagues.map((league) => combinedStatus(league.sessions.map((entry) => entry.status)));
          const done = statuses.filter((status) => status === "PUBLISHED").length;
          const isDue = race.id === due?.id;
          return (
            <li key={race.id} className="min-w-0">
              <Link
                href={raceHref(race.id)}
                className={`group flex h-full min-h-28 min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border bg-[var(--color-card)] p-4 transition hover:border-slate-500 ${isDue ? "border-[var(--page-accent,var(--color-primary))] shadow-[0_0_0_1px_var(--page-accent,var(--color-primary))]" : "border-slate-800"}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="pos-badge !h-9 !w-12 shrink-0 !text-sm">{roundLabel(race.round)}</span>
                  <CountryFlag countryCode={race.countryCode} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-black text-white">{race.name}</span>
                    <span className="block truncate text-xs text-slate-400">
                      {race.circuit ? `${race.circuit} · ` : ""}{raceDate(race)}{race.sprint ? " · Sprint" : ""}
                    </span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
                <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <LeagueChips race={race} />
                  <span className={`text-xs font-bold ${done === statuses.length && statuses.length ? "text-emerald-400" : "text-slate-400"}`}>
                    {isDue ? "Jetzt eintragen · " : ""}{done}/{statuses.length} fertig
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Step 2: the leagues of the weekend, each with its sessions. */
function LeaguePicker({ race, leagueHref }: { race: ResultCenterRace; leagueHref: (raceId: number, leagueId: number, session: ResultSession) => string }) {
  const complete = race.leagues.filter((league) => league.sessions.every((entry) => entry.status === "PUBLISHED")).length;
  return (
    <section aria-labelledby="league-picker-heading" data-tour="results-sessions" className="min-w-0">
      <div className="surface-panel mb-4 flex min-w-0 items-center gap-3 p-4">
        <span className="pos-badge !h-10 !w-14 shrink-0">{roundLabel(race.round)}</span>
        <CountryFlag countryCode={race.countryCode} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-black text-white">{race.name}</p>
          <p className="truncate text-sm text-slate-400">{race.circuit ? `${race.circuit} · ` : ""}{raceDate(race)}</p>
        </div>
      </div>
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <h2 id="league-picker-heading" className="flex items-center gap-2.5 text-lg font-black uppercase tracking-[0.02em] text-white">
          <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-[var(--page-accent,var(--color-primary))]" />
          Liga wählen
        </h2>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
          <CheckCircle2 size={15} className="text-emerald-400" />
          {complete}/{race.leagues.length} Ligen komplett
        </p>
      </div>
      <ol className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {race.leagues.map((league, index) => {
          // Opens where work is left: the first session that is not live yet.
          const next = league.sessions.find((entry) => entry.status !== "PUBLISHED")?.session ?? ResultSession.Qualifying;
          return (
            <li key={league.id} className="min-w-0" style={{ "--league-color": leagueAccentColor(league, index) } as AccentStyle}>
              <Link
                href={leagueHref(race.id, league.id, next)}
                className="group relative flex h-full min-w-0 flex-col gap-3 overflow-hidden rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)] p-4 pl-5 transition hover:border-[var(--league-color)]"
              >
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[var(--league-color)]" />
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <p className="min-w-0">
                    <span className="block text-3xl font-black uppercase leading-none text-white">{leagueShortLabel(league.code)}</span>
                    <span className="mt-1 block truncate text-xs text-slate-500">{league.name}</span>
                  </p>
                  <ChevronRight size={20} className="shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
                <ul className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${league.sessions.length}, minmax(0, 1fr))` }}>
                  {league.sessions.map((entry) => (
                    <li key={entry.session} className="min-w-0 rounded-md border border-slate-800 bg-white/[0.02] px-2 py-1.5">
                      <span className="block truncate text-[0.68rem] font-black uppercase tracking-[0.06em] text-white">{sessionShort[entry.session]}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] font-semibold text-slate-400">
                        <span className="status-dot" data-state={statusDot[entry.status]} />
                        {statusLabels[entry.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Step 3: one league of one weekend – session switch on top, the editor across the full width. */
async function ResultWorkspace({ race, league, seasonId, session: requested, importStamp, leagueHref, backHref }: {
  race: ResultCenterRace;
  league: ResultCenterLeague;
  seasonId: number;
  session: ResultSession;
  importStamp: string;
  leagueHref: (raceId: number, leagueId: number, session: ResultSession) => string;
  backHref: string;
}) {
  const session = league.sessions.some((entry) => entry.session === requested) ? requested : ResultSession.Qualifying;
  const data = await getResultAdminData(race.id, league.id, seasonId);
  const selected = data.selected;
  if (!selected) notFound();
  const index = Math.max(0, data.weekendLeagueResults.findIndex((entry) => entry.league.id === league.id));
  const accent = leagueAccentColor(league, index);
  return (
    <section className="min-w-0" style={{ "--league-color": accent } as AccentStyle}>
      <div className="surface-panel mb-5 grid min-w-0 gap-3 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={backHref} aria-label="Zurück zur Ligawahl" className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-200 hover:bg-white/5">
            <ArrowLeft size={18} />
          </Link>
          <span className="grid h-11 min-w-14 shrink-0 place-items-center rounded-xl bg-[var(--league-color)] px-2 text-lg font-black text-black">
            {leagueShortLabel(league.code)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-black text-white">{roundLabel(race.round)} · {race.name}</p>
            <p className="flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-400">
              <CalendarDays size={13} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{raceDate(race)}</span>
            </p>
          </div>
        </div>
        <nav aria-label="Session wählen" className="grid min-w-0 gap-1.5 rounded-2xl border border-slate-800 bg-black/20 p-1.5" style={{ gridTemplateColumns: `repeat(${league.sessions.length}, minmax(0, 1fr))` }}>
          {league.sessions.map((entry) => {
            const current = entry.session === session;
            return (
              <Link
                key={entry.session}
                href={leagueHref(race.id, league.id, entry.session)}
                aria-current={current ? "page" : undefined}
                className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl px-2 text-center transition ${current ? "bg-[var(--league-color)] text-black shadow" : "text-slate-200 hover:bg-white/5"}`}
              >
                <span className="max-w-full truncate text-sm font-black">{sessionShort[entry.session]}</span>
                <span className={`flex items-center gap-1 text-[0.68rem] font-semibold ${current ? "text-black/70" : "text-slate-400"}`}>
                  {current ? null : <span className="status-dot" data-state={statusDot[entry.status]} />}
                  {statusLabels[entry.status]}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <ResultsEditor
        key={`${race.id}:${league.id}:${session}:${importStamp}`}
        data={data}
        session={session}
        importPanel={
          <ScreenshotImportPanel
            raceId={race.id}
            leagueId={league.id}
            seasonId={seasonId}
            leagueLabel={leagueShortLabel(league.code)}
            accent={accent}
            hasSprint={race.sprint}
            visionReady={visionConfigured()}
            session={session}
          />
        }
      />
      {session === ResultSession.Race ? (
        <details className="mt-5 rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)]">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-bold uppercase tracking-[0.06em] text-slate-300">Zusatzdaten · Schäden und Finanzen</summary>
          <div className="border-t border-slate-800 p-4">
            <Suspense fallback={<div className="text-sm text-slate-400">Finanzvorschau wird geladen…</div>}>
              <ResultFinanceSection raceId={race.id} leagueId={league.id} />
            </Suspense>
          </div>
        </details>
      ) : null}
    </section>
  );
}

async function ResultFinanceSection({ raceId, leagueId }: { raceId: number; leagueId: number }) {
  const financePanel = await getResultFinancePanelData(raceId, leagueId);
  return (
    <ResultFinancePanel
      raceId={raceId}
      leagueId={leagueId}
      publicationStatus={financePanel.session?.publicationStatus ?? null}
      results={financePanel.session?.results ?? []}
      preview={financePanel.preview}
    />
  );
}
