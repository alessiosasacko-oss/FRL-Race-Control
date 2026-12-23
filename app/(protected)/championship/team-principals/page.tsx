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

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

function points(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: 2,
  }).format(value);
}

function teamColor(color: string | null | undefined): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#55555F";
}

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
  const leaderPoints = data.standings[0]?.points ?? 0;
  const columns =
    "lg:grid-cols-[3.5rem_minmax(15rem,1.4fr)_minmax(10rem,1fr)_8rem_6.5rem]";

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
          <section className="tower">
            <div className={`tower-head text-slate-500 lg:grid ${columns}`}>
              <span>Pos</span>
              <span>Team</span>
              <span>Teamchef</span>
              <span className="text-right">Abstand</span>
              <span className="text-right">Punkte</span>
            </div>
            {data.standings.map((standing) => (
              <details
                key={standing.organization.id}
                className="border-b border-[color-mix(in_srgb,var(--color-border)_70%,transparent)] last:border-b-0"
              >
                <summary
                  data-team-color
                  style={
                    {
                      "--row-team-color": teamColor(standing.organization.color),
                    } as AccentStyle
                  }
                  className={`tower-row cursor-pointer list-none !border-b-0 grid-cols-[2.75rem_minmax(0,1fr)_auto] ${columns}`}
                >
                  <span className="pos-badge" data-pos={standing.position}>
                    {standing.position}
                  </span>
                  <span className="min-w-0">
                    <strong className="flex min-w-0 items-center gap-2 font-bold uppercase tracking-[0.01em] text-white">
                      <span className="truncate">{standing.organization.name}</span>
                      {standing.jokerRounds.length ? (
                        <span title="Joker gesetzt – Punkte dieses Wochenendes zählen doppelt" className="shrink-0 rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[0.65rem] font-black normal-case tracking-normal text-amber-300">
                          Joker R{standing.jokerRounds.join(", R")}
                        </span>
                      ) : null}
                    </strong>
                    <span className="block truncate text-xs text-slate-500">
                      {standing.organization.teams
                        .map((team) => leagueShortLabel(team.league.code))
                        .join(" · ") || standing.organization.shortName}
                    </span>
                  </span>
                  <span className="hidden truncate text-slate-400 lg:block">
                    {standing.organization.principal?.displayName ??
                      "Nicht zugewiesen"}
                  </span>
                  <span className="hidden text-right text-sm font-semibold tabular-nums text-slate-500 lg:block">
                    {standing.position === 1
                      ? "Leader"
                      : `-${points(leaderPoints - standing.points)}`}
                  </span>
                  <span className="points-pill">{points(standing.points)}</span>
                </summary>
                <div className="grid gap-2 bg-black/20 px-4 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:px-5">
                  <Stat label="Rennpunkte" value={points(standing.racePoints)} />
                  <Stat
                    label="Sprintpunkte"
                    value={points(standing.sprintPoints)}
                  />
                  <Stat label="Ligen" value={String(standing.leagueCount)} />
                  <Stat
                    label="Rennwochenenden"
                    value={String(standing.finalizedWeekendCount)}
                  />
                  {standing.adjustmentPoints !== 0 ? (
                    <Stat
                      label="Abzug / Korrektur"
                      value={`${standing.adjustmentPoints > 0 ? "+" : ""}${points(standing.adjustmentPoints)}`}
                    />
                  ) : null}
                  <Stat
                    label="Joker"
                    value={standing.jokerRounds.length ? `R${standing.jokerRounds.join(", R")} (doppelt)` : "–"}
                  />
                  <Stat
                    label="Teamchef"
                    value={
                      standing.organization.principal?.displayName ??
                      "Nicht zugewiesen"
                    }
                  />
                </div>
              </details>
            ))}
          </section>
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-center justify-between gap-3 rounded-md bg-white/[0.04] px-3 py-2">
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
        {label}
      </span>
      <strong className="truncate text-right tabular-nums text-white">
        {value || "–"}
      </strong>
    </p>
  );
}
