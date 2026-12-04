import Link from "next/link";
import type { CSSProperties } from "react";
import { Suspense } from "react";
import AppLayout from "@/components/layout/AppLayout";
import ResultsEditor from "@/components/championship/ResultsEditor";
import ScreenshotImportPanel from "@/components/championship/ScreenshotImportPanel";
import ResultFinancePanel from "@/components/finance/ResultFinancePanel";
import PageHeader from "@/components/ui/PageHeader";
import { CalendarSearch, CheckCircle2, Flag, Trophy } from "lucide-react";
import {
  ResultSession,
  resultSessionLabels,
} from "@/domain";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  leagueAccentColor,
  leagueShortLabel,
} from "@/lib/championship/league-colors";
import {
  getResultAdminData,
  parseSportsListQuery,
} from "@/lib/championship/queries";
import {
  resultWorkspaceStatus,
  type ResultWorkspaceStatus,
} from "@/lib/championship/result-workspace";
import { resultSessionInputSchema } from "@/lib/championship/schemas";
import { getMasterDataFilterOptions } from "@/lib/master-data/queries";
import { getResultFinancePanelData } from "@/lib/finance/queries";
import { visionConfigured } from "@/lib/archive/vision";

type ResultsAdminPageProps = {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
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

export default async function ResultsAdminPage({
  searchParams,
}: ResultsAdminPageProps) {
  await requirePermission(Permission.ManageResults);
  const rawParams = await searchParams;
  const query = parseSportsListQuery(rawParams);
  const rawSession = Array.isArray(rawParams.session)
    ? rawParams.session[0]
    : rawParams.session;
  const session =
    resultSessionInputSchema.catch(ResultSession.Race).parse(rawSession);
  // Set after "Screenshot einlesen": opens the editor fresh with the new draft.
  const rawImport = Array.isArray(rawParams.import) ? rawParams.import[0] : rawParams.import;
  const importStamp = rawImport && /^\d{1,15}$/.test(rawImport) ? rawImport : "";
  const [dataResult, filterOptionsResult] = await Promise.allSettled([
    getResultAdminData(
      query.raceId,
      query.leagueId,
      query.seasonId,
    ),
    getMasterDataFilterOptions(),
  ]);
  if (dataResult.status === "rejected") {
    throw dataResult.reason;
  }
  if (filterOptionsResult.status === "rejected") {
    console.error(
      "[results] Unable to load filter options.",
      filterOptionsResult.reason,
    );
  }
  const data = dataResult.value;
  const filterOptions =
    filterOptionsResult.status === "fulfilled"
      ? filterOptionsResult.value
      : { leagues: [], seasons: [] };
  const selected = data.selected;
  const sessionOptions = selected
    ? [ResultSession.Qualifying, ...(selected.race.sprint ? [ResultSession.Sprint] : []), ResultSession.Race]
    : [];
  const activeLeagueId = selected?.race.season.league.id ?? null;
  const completeLeagues = data.weekendLeagueResults.filter(({ sessions }) =>
    sessionOptions.every(
      (option) => resultWorkspaceStatus(sessions, option) === "PUBLISHED",
    ),
  ).length;
  const editorHref = (leagueId: number, option: ResultSession) =>
    selected
      ? `/admin/results?seasonId=${selected.race.season.id}&raceId=${selected.race.id}&leagueId=${leagueId}&session=${option}`
      : "/admin/results";

  return (
    <AppLayout>
      <div className="page-stack page-accent-results">
        <PageHeader
          title="Ergebnis-Center"
          eyebrow={
            selected
              ? `Round ${String(selected.race.round).padStart(2, "0")} · ${selected.race.name}`
              : "Timing & classification"
          }
          subtitle="Event wählen, Liga und Session antippen, Fahrer eintragen, veröffentlichen. Fahrer-WM, Team-WM und Gesamt-Team-WM rechnen sich danach automatisch neu."
          icon={Flag}
        >
          <Link href="/championship" className="wizard-secondary-button">
            <Trophy size={17} />
            WM ansehen
          </Link>
        </PageHeader>

        <ol className="grid gap-2 sm:grid-cols-3" aria-label="Ablauf">
          {[
            ["1", "Event wählen", "Saison & Rennwochenende"],
            ["2", "Liga & Session", "F1 – F6 · Qualifying / Rennen"],
            ["3", "Eintragen & veröffentlichen", "WM wird automatisch aktualisiert"],
          ].map(([step, title, detail]) => (
            <li
              key={step}
              className="flex items-center gap-3 rounded-md border border-slate-800 bg-white/[0.02] px-3 py-2.5"
            >
              <span className="pos-badge !h-8 !w-9 !text-sm">{step}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold uppercase tracking-[0.04em] text-white">
                  {title}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {detail}
                </span>
              </span>
            </li>
          ))}
        </ol>

        <form
          action="/admin/results"
          data-tour="results-event"
          className="surface-panel grid gap-3 p-4 md:grid-cols-[13rem_minmax(0,1fr)_auto] md:items-end"
        >
          {activeLeagueId ? (
            <input type="hidden" name="leagueId" value={activeLeagueId} />
          ) : null}
          <input type="hidden" name="session" value={session} />
          <label className="master-label">
            Saison
            <select
              name="seasonId"
              defaultValue={data.selected?.race.season.id ?? ""}
              className="form-control mt-2"
            >
              {filterOptions.seasons
                .filter(
                  (season) =>
                    !query.leagueId ||
                    season.participatingLeagueIds.includes(
                      query.leagueId,
                    ),
                )
                .map((season) => (
                  <option key={season.id} value={season.id}>
                    {season.name}
                    {season.archived ? " · Archiv" : ""}
                  </option>
                ))}
            </select>
          </label>
          <label className="master-label">
            Rennwochenende
            <select
              name="raceId"
              defaultValue={data.selected?.race.id ?? ""}
              className="form-control mt-2"
            >
              {data.races.map((race) => (
                <option key={race.id} value={race.id}>
                  R{String(race.round).padStart(2, "0")} · {race.name}{race.circuit ? ` · ${race.circuit}` : ""} · {new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: race.timezone }).format(new Date(race.scheduledAt))}
                </option>
              ))}
            </select>
          </label>
          <button className="wizard-primary-button">
            <CalendarSearch size={17} />
            Event öffnen
          </button>
        </form>

        {selected && data.weekendLeagueResults.length > 0 ? (
          <section aria-labelledby="weekend-board-heading" data-tour="results-sessions">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <h2
                id="weekend-board-heading"
                className="flex items-center gap-2.5 text-lg font-black uppercase tracking-[0.02em] text-white"
              >
                <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-[var(--page-accent,var(--color-primary))]" />
                Liga & Session wählen
              </h2>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                <CheckCircle2 size={15} className="text-emerald-400" />
                {completeLeagues}/{data.weekendLeagueResults.length} Ligen komplett
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {data.weekendLeagueResults.map(({ league, sessions }, index) => {
                const active = league.id === activeLeagueId;
                return (
                  <article
                    key={league.id}
                    className={`relative overflow-hidden rounded-[var(--radius-card)] border bg-[var(--color-card)] p-3 transition ${
                      active
                        ? "border-[var(--league-color)] shadow-[0_0_0_1px_var(--league-color)]"
                        : "border-slate-800"
                    }`}
                    style={
                      {
                        "--league-color": leagueAccentColor(league, index),
                      } as AccentStyle
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-1 bg-[var(--league-color)]"
                    />
                    <div className="mb-2.5 flex items-center justify-between gap-2 pl-2">
                      <p className="min-w-0">
                        <span className="text-xl font-black uppercase leading-none text-white">
                          {leagueShortLabel(league.code)}
                        </span>
                        <span className="ml-2 truncate text-xs text-slate-500">
                          {league.name}
                        </span>
                      </p>
                      {active ? (
                        <span className="rounded-sm bg-[var(--league-color)] px-1.5 py-0.5 text-[0.6rem] font-black uppercase tracking-[0.1em] text-white">
                          Offen
                        </span>
                      ) : null}
                    </div>
                    <div
                      className="grid gap-1.5 pl-2"
                      style={{ gridTemplateColumns: `repeat(${sessionOptions.length}, minmax(0, 1fr))` }}
                    >
                      {sessionOptions.map((option) => {
                        const status = resultWorkspaceStatus(sessions, option);
                        const current = active && option === session;
                        return (
                          <Link
                            key={option}
                            href={editorHref(league.id, option)}
                            aria-current={current ? "page" : undefined}
                            className={`flex min-h-12 flex-col justify-center rounded-md border px-2.5 py-1.5 transition ${
                              current
                                ? "border-[var(--league-color)] bg-[color-mix(in_srgb,var(--league-color)_18%,transparent)]"
                                : "border-slate-800 bg-white/[0.02] hover:border-slate-600"
                            }`}
                          >
                            <span className="truncate text-[0.7rem] font-black uppercase tracking-[0.08em] text-white">
                              {resultSessionLabels[option]}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] font-semibold text-slate-400">
                              <span className="status-dot" data-state={statusDot[status]} />
                              {statusLabels[status]}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {selected ? (
          <section className="min-w-0">
            <ResultsEditor
              key={`${selected.race.id}:${selected.race.season.league.id}:${session}:${importStamp}`}
              data={data}
              session={session}
              importPanel={activeLeagueId ? (
                <ScreenshotImportPanel
                  raceId={selected.race.id}
                  leagueId={activeLeagueId}
                  seasonId={selected.race.season.id}
                  leagueLabel={leagueShortLabel(selected.race.season.league.code)}
                  accent={leagueAccentColor(selected.race.season.league, Math.max(0, data.weekendLeagueResults.findIndex(({ league }) => league.id === activeLeagueId)))}
                  hasSprint={selected.race.sprint}
                  visionReady={visionConfigured()}
                  session={session}
                />
              ) : null}
            />
            {session === ResultSession.Race ? (
              <details className="mt-5 rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)]">
                <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-bold uppercase tracking-[0.06em] text-slate-300">Zusatzdaten · Schäden und Finanzen</summary>
                <div className="border-t border-slate-800 p-4"><Suspense fallback={<div className="text-sm text-slate-400">Finanzvorschau wird geladen…</div>}><ResultFinanceSection raceId={selected.race.id} leagueId={selected.race.season.league.id} /></Suspense></div>
              </details>
            ) : null}
          </section>
        ) : (
          <div className="master-card text-center text-slate-400">
            Noch keine Rennen vorhanden. Lege zuerst unter Administration → Rennen ein Rennwochenende an.
          </div>
        )}
      </div>
    </AppLayout>
  );
}

async function ResultFinanceSection({
  raceId,
  leagueId,
}: {
  raceId: number;
  leagueId: number;
}) {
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
