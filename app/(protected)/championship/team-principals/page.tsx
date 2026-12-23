import Link from "next/link";
import type { CSSProperties } from "react";
import { Building2, Settings, Trophy } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import SectionHeader from "@/components/ui/SectionHeader";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  leagueAccentColor,
  leagueShortLabel,
} from "@/lib/championship/league-colors";
import { getTeamPrincipalChampionshipData } from "@/lib/championship/team-principal-championship";
import { entityIdSchema } from "@/lib/master-data/schemas";
import TeamWmResyncButton from "@/components/championship/TeamWmResyncButton";
import GlobalJokerPanel, { GlobalAdjustmentPanel } from "@/components/championship/GlobalJokerPanel";
import TeamWmStandings from "@/components/championship/TeamWmStandings";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type AccentStyle = CSSProperties & Record<`--${string}`, string>;



export default async function TeamPrincipalChampionshipPage({
  searchParams,
}: Props) {
  const user = await requirePermission(Permission.ViewChampionship);
  const params = await searchParams;
  const parsedSeasonId = entityIdSchema.safeParse(
    Array.isArray(params.seasonId)
      ? params.seasonId[0]
      : params.seasonId,
  );
  const data = await getTeamPrincipalChampionshipData(
    parsedSeasonId.success ? parsedSeasonId.data : undefined,
  );
  const canManage = hasPermission(
    user.roles,
    Permission.ManageMasterData,
  );
  const seasonQuery = data.selectedSeason
    ? `&seasonId=${data.selectedSeason.id}`
    : "";

  return (
    <AppLayout>
      <div
        className="page-stack"
        style={{ "--page-accent": "#FFD24A" } as AccentStyle}
      >
        <PageHeader
          title="Gesamt-Team-WM"
          eyebrow={
            data.selectedSeason
              ? `${data.selectedSeason.name} · Alle Ligen`
              : "Alle Ligen"
          }
          subtitle="Die Punkte jedes Teams aus F1 bis F6 zusammengezählt – Joker-Rennen doppelt, Abzüge eingerechnet. Jedes veröffentlichte Rennergebnis zählt sofort live mit."
          icon={Building2}
        >
          {canManage ? (
            <div className="flex flex-wrap items-start gap-2">
              {data.selectedSeason ? <TeamWmResyncButton seasonId={data.selectedSeason.id} /> : null}
              <Link href="/admin/teams" className="wizard-secondary-button min-h-11">
                <Settings size={17} />
                Teams verwalten
              </Link>
            </div>
          ) : null}
        </PageHeader>

        <nav
          aria-label="Liga auswählen"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {data.leagues.map((league, index) => (
            <Link
              key={league.id}
              href={`/championship?leagueId=${league.id}${seasonQuery}`}
              title={league.name}
              className="league-chip"
              style={
                {
                  "--chip-color": leagueAccentColor(league, index),
                } as AccentStyle
              }
            >
              {leagueShortLabel(league.code)}
            </Link>
          ))}
          <span
            aria-current="page"
            className="league-chip"
            style={{ "--chip-color": "#FFD24A" } as AccentStyle}
          >
            <Trophy size={15} aria-hidden="true" />
            Gesamt-Team-WM
          </span>
        </nav>

        <form
          action="/championship/team-principals"
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:max-w-md"
        >
          <label>
            <span className="sr-only">Saison</span>
            <select
              name="seasonId"
              defaultValue={data.selectedSeason?.id ?? ""}
              className="form-control !py-2"
            >
              {data.seasons.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                  {season.archivedAt ? " · Archiv" : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="wizard-secondary-button !px-4">Laden</button>
        </form>

        {data.standings.length > 0 ? (
          <TeamWmStandings standings={data.standings} />
        ) : (
          <EmptyState
            icon={<Trophy size={23} />}
            title="Noch keine Punkte"
            description="Sobald in einer beliebigen Liga ein Rennergebnis veröffentlicht ist, erscheint hier die Gesamt-Team-WM."
          />
        )}

        {data.weekends.length > 0 ? (
          <section>
            <SectionHeader
              title="Rennwochenenden"
              description="Welche Ligen pro Wochenende schon in die Gesamtwertung eingeflossen sind."
            />
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {data.weekends.map((weekend) => {
                const state = weekend.complete
                  ? "done"
                  : weekend.countedLeagueCount > 0
                    ? "live"
                    : undefined;
                return (
                  <article
                    key={weekend.id}
                    className="surface-panel flex items-center gap-3 p-4"
                  >
                    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-md bg-white/[0.05] text-[0.6rem] font-bold uppercase leading-none tracking-[0.1em] text-slate-400">
                      R
                      <span className="mt-0.5 text-base font-black tabular-nums tracking-normal text-white">
                        {String(weekend.round).padStart(2, "0")}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-bold uppercase text-white">
                        {weekend.name}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">
                        <span className="status-dot" data-state={state} />
                        {weekend.complete
                          ? "Komplett"
                          : weekend.countedLeagueCount > 0
                            ? "Live"
                            : "Offen"}
                        {" · "}
                        {weekend.countedLeagueCount}/{weekend.activeLeagueCount} Ligen
                      </p>
                      {weekend.jokers.length ? (
                        <p className="mt-1 truncate text-xs font-bold text-amber-300">
                          Joker: {weekend.jokers.map((joker) => joker.organizationName).join(", ")}
                        </p>
                      ) : null}
                      {weekend.status === "INVALIDATED" ||
                      (weekend.status === "PENDING" &&
                        weekend.countedLeagueCount > 0) ? (
                        <p className="mt-1 text-xs text-amber-300">
                          {weekend.reason}
                        </p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {canManage && data.selectedSeason ? (
          <GlobalJokerPanel
            weekends={data.weekends.map((weekend) => ({ id: weekend.id, round: weekend.round, name: weekend.name }))}
            organizations={data.organizations}
            jokers={data.jokers}
          />
        ) : null}
        {canManage && data.selectedSeason ? (
          <GlobalAdjustmentPanel seasonId={data.selectedSeason.id} organizations={data.organizations} adjustments={data.adjustments} />
        ) : null}
      </div>
    </AppLayout>
  );
}

