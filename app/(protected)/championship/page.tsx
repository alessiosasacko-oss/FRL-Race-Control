import Link from "next/link";
import type { CSSProperties } from "react";
import { ClipboardPen, Search, Settings, Trophy } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import CountryFlag from "@/components/ui/CountryFlag";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import RemakeChampionship from "@/components/remake/RemakeChampionship";
import { getAppDesign } from "@/lib/design/app-design-server";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  leagueAccentColor,
  leagueShortLabel,
} from "@/lib/championship/league-colors";
import {
  getChampionshipPageData,
  parseSportsListQuery,
} from "@/lib/championship/queries";

type ChampionshipPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type PageData = Awaited<ReturnType<typeof getChampionshipPageData>>;
type AccentStyle = CSSProperties & Record<`--${string}`, string>;

function points(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: 2,
  }).format(value);
}

function teamColor(color: string | null | undefined): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#55555F";
}

export default async function ChampionshipPage({
  searchParams,
}: ChampionshipPageProps) {
  const user = await requirePermission(Permission.ViewChampionship);
  const query = parseSportsListQuery(await searchParams);
  const [data, design] = await Promise.all([getChampionshipPageData(query), getAppDesign()]);
  const neu = design === "remake";
  const canManage = hasPermission(user.roles, Permission.ManageScoring);
  const canEnterResults = hasPermission(user.roles, Permission.ManageResults);
  const selectedLeagueId = data.selectedSeason?.league.id ?? null;
  const selectedLeague =
    data.leagues.find((league) => league.id === selectedLeagueId) ?? null;
  const selectedLeagueIndex = selectedLeague
    ? data.leagues.indexOf(selectedLeague)
    : 0;
  const accent = selectedLeague
    ? leagueAccentColor(selectedLeague, selectedLeagueIndex)
    : "var(--color-primary)";

  const href = (overrides: Record<string, string | number | null>) => {
    const params = new URLSearchParams();
    if (selectedLeagueId) params.set("leagueId", String(selectedLeagueId));
    if (data.selectedSeason) {
      params.set("seasonId", String(data.selectedSeason.id));
    }
    params.set("table", query.table);
    if (query.q) params.set("q", query.q);
    for (const [key, value] of Object.entries(overrides)) {
      if (value === null) params.delete(key);
      else params.set(key, String(value));
    }
    return `/championship?${params.toString()}`;
  };
  const teamPrincipalHref = data.selectedSeason
    ? `/championship/team-principals?seasonId=${data.selectedSeason.id}`
    : "/championship/team-principals";
  const rows =
    query.table === "drivers" ? data.drivers.length : data.teams.length;

  const empty = rows === 0 ? (
          <EmptyState
            icon={<Trophy size={23} />}
            title={query.q ? "Keine Treffer" : "Noch keine Wertung vorhanden"}
            description={
              query.q
                ? "Für diese Suche gibt es in der gewählten Liga keinen Eintrag."
                : "Sobald das erste Rennergebnis dieser Liga veröffentlicht ist, erscheint hier automatisch die Tabelle."
            }
            action={
              canEnterResults && !query.q ? (
                <Link href="/admin/results" className="wizard-primary-button">
                  <ClipboardPen size={17} />
                  Ergebnis eintragen
                </Link>
              ) : undefined
            }
          />
        ) : null;

  if (neu) {
    const stand = data.updatedAt
      ? `Stand ${new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(data.updatedAt))}`
      : "Noch nicht berechnet";
    return (
      <AppLayout>
        <div className="page-stack">
          <RemakeChampionship
            subtitle={[data.selectedSeason?.name, selectedLeague?.name ?? data.selectedSeason?.league.name, stand].filter(Boolean).join(" · ")}
            leagues={data.leagues.map((league) => ({ id: league.id, label: leagueShortLabel(league.code), name: league.name, href: href({ leagueId: league.id }), active: league.id === selectedLeagueId }))}
            overallHref={teamPrincipalHref}
            table={query.table === "teams" ? "teams" : "drivers"}
            tabs={{ drivers: href({ table: "drivers" }), teams: href({ table: "teams" }) }}
            seasons={data.seasons}
            seasonId={data.selectedSeason?.id ?? null}
            leagueId={selectedLeagueId}
            q={query.q}
            drivers={data.drivers}
            teams={data.teams}
            actions={canEnterResults || canManage ? (
              <>
                {canEnterResults ? <Link href="/admin/results" className="wizard-primary-button"><ClipboardPen size={17} /> Ergebnis eintragen</Link> : null}
                {canManage ? <Link href="/admin/championship" className="wizard-secondary-button"><Settings size={17} /> Wertung verwalten</Link> : null}
              </>
            ) : undefined}
          />
          {empty}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div
        className="page-stack page-accent-championship"
        style={{ "--page-accent": accent } as AccentStyle}
      >
        <PageHeader
          title="Meisterschaft"
          eyebrow={
            data.selectedSeason
              ? `${data.selectedSeason.name} · ${selectedLeague?.name ?? data.selectedSeason.league.name}`
              : "Championship standings"
          }
          subtitle="Fahrer- und Team-WM jeder Liga. Die Tabellen aktualisieren sich automatisch, sobald ein Ergebnis veröffentlicht wird."
          icon={Trophy}
        >
          {canEnterResults ? (
            <Link href="/admin/results" data-tour="enter-results" className="wizard-primary-button">
              <ClipboardPen size={17} />
              Ergebnis eintragen
            </Link>
          ) : null}
          {canManage ? (
            <Link href="/admin/championship" className="wizard-secondary-button">
              <Settings size={17} />
              Wertung verwalten
            </Link>
          ) : null}
        </PageHeader>

        <nav
          aria-label="Liga auswählen"
          className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {data.leagues.map((league, index) => (
            <Link
              key={league.id}
              href={href({ leagueId: league.id })}
              aria-current={league.id === selectedLeagueId ? "page" : undefined}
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
          <Link
            href={teamPrincipalHref}
            className="league-chip"
            style={{ "--chip-color": "#FFD24A" } as AccentStyle}
          >
            <Trophy size={15} aria-hidden="true" />
            Gesamt-Team-WM
          </Link>
        </nav>

        <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Tabs
              items={[
                {
                  label: "Fahrer-WM",
                  href: href({ table: "drivers" }),
                  active: query.table === "drivers",
                  count: data.drivers.length,
                },
                {
                  label: "Team-WM",
                  href: href({ table: "teams" }),
                  active: query.table === "teams",
                  count: data.teams.length,
                },
              ]}
              label="Meisterschaftstabelle"
            />
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
              <span
                className="status-dot"
                data-state={data.updatedAt ? "live" : undefined}
              />
              {data.updatedAt
                ? `Stand ${new Intl.DateTimeFormat("de-DE", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(data.updatedAt))}`
                : "Noch nicht berechnet"}
            </p>
          </div>
          <form
            action="/championship"
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[11rem_minmax(0,14rem)_auto]"
          >
            <input type="hidden" name="table" value={query.table} />
            {selectedLeagueId ? (
              <input type="hidden" name="leagueId" value={selectedLeagueId} />
            ) : null}
            <label className="col-span-2 sm:col-span-1">
              <span className="sr-only">Saison</span>
              <select
                name="seasonId"
                defaultValue={data.selectedSeason?.id ?? ""}
                className="form-control !py-2"
              >
                {data.seasons.map((season) => (
                  <option key={season.id} value={season.id}>
                    {season.name}
                    {season.archived ? " · Archiv" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="relative block">
              <span className="sr-only">Fahrer oder Team suchen</span>
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-3.5 text-slate-500"
              />
              <input
                name="q"
                defaultValue={query.q}
                className="form-control !py-2 pl-9"
                placeholder="Fahrer oder Team"
              />
            </label>
            <button className="wizard-secondary-button !px-4">Laden</button>
          </form>
        </section>

        {query.table === "drivers" && data.drivers.length > 0 ? (
          <section className="space-y-4">
            {!query.q ? <Podium standings={data.drivers.slice(0, 3)} /> : null}
            <DriverStandings standings={data.drivers} />
          </section>
        ) : null}

        {query.table === "teams" && data.teams.length > 0 ? (
          <TeamStandings standings={data.teams} />
        ) : null}

        {empty}
      </div>
    </AppLayout>
  );
}

function Podium({ standings }: { standings: PageData["drivers"] }) {
  // Broadcast order: P2 – P1 – P3 on wide screens, P1 first on phones.
  const order = ["lg:order-2", "lg:order-1", "lg:order-3"];

  return (
    <div className="grid gap-3 lg:grid-cols-3 lg:items-end">
      {standings.map((standing, index) => (
        <Link
          key={standing.driver.id}
          href={`/drivers/${standing.driver.id}`}
          className={`surface-panel group relative flex items-center gap-4 overflow-hidden p-4 transition hover:border-slate-500 lg:flex-col lg:items-start lg:p-5 ${order[index]} ${
            index === 0 ? "lg:min-h-[17rem]" : "lg:min-h-[15rem]"
          }`}
          style={
            {
              "--row-team-color": teamColor(standing.driver.team?.color),
            } as AccentStyle
          }
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-[var(--row-team-color)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -top-6 text-[7.5rem] font-black italic leading-none text-white/[0.04]"
          >
            {standing.position}
          </span>
          <span className="pos-badge" data-pos={standing.position}>
            {standing.position}
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-3 lg:w-full lg:flex-col lg:items-start">
            <div className="flex shrink-0 items-end justify-center overflow-hidden lg:h-24">
              <DriverAvatar
                imageUrl={standing.driver.imageUrl}
                name={standing.driver.name}
                size="lg"
              />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-2 truncate text-lg font-black uppercase leading-tight text-white">
                <CountryFlag
                  countryCode={null}
                  fallbackFlag={standing.driver.flag}
                  size="sm"
                />
                <span className="truncate">{standing.driver.name}</span>
              </p>
              <p className="mt-1 flex items-center gap-2 truncate text-sm text-slate-400">
                {standing.driver.team ? (
                  <TeamLogo
                    logoUrl={standing.driver.team.logoUrl}
                    teamName={standing.driver.team.name}
                    shortName={standing.driver.team.shortName}
                    primaryColor={standing.driver.team.color}
                    size="xs"
                  />
                ) : null}
                <span className="truncate">
                  {standing.driver.team?.name ?? "Ohne Team"}
                </span>
              </p>
            </div>
          </div>
          <p className="points-pill shrink-0 lg:mt-auto lg:text-3xl">
            {points(standing.points)}
            <small>Pkt.</small>
          </p>
        </Link>
      ))}
    </div>
  );
}

function DriverStandings({ standings }: { standings: PageData["drivers"] }) {
  const leaderPoints = standings[0]?.points ?? 0;
  const columns =
    "lg:grid-cols-[3.5rem_minmax(13rem,1.5fr)_minmax(9rem,1fr)_6.5rem_6.5rem_4.5rem]";

  return (
    <div className="tower">
      <div className={`tower-head text-slate-500 lg:grid ${columns}`}>
        <span>Pos</span>
        <span>Fahrer</span>
        <span>Team</span>
        <span className="text-right">Abstand</span>
        <span className="text-right">Punkte</span>
        <span className="text-right">Siege</span>
      </div>
      {standings.map((standing) => (
        <details
          key={standing.driver.id}
          className="group border-b border-[color-mix(in_srgb,var(--color-border)_70%,transparent)] last:border-b-0"
        >
          <summary
            data-team-color
            style={
              {
                "--row-team-color": teamColor(standing.driver.team?.color),
              } as AccentStyle
            }
            className={`tower-row cursor-pointer list-none !border-b-0 grid-cols-[2.75rem_minmax(0,1fr)_auto] ${columns}`}
          >
            <span className="pos-badge" data-pos={standing.position}>
              {standing.position}
            </span>
            <span className="flex min-w-0 items-center gap-2.5">
              <DriverAvatar
                imageUrl={standing.driver.imageUrl}
                name={standing.driver.name}
                size="sm"
              />
              <span className="min-w-0">
                <Link
                  href={`/drivers/${standing.driver.id}`}
                  className="flex min-w-0 items-center gap-2 font-bold uppercase tracking-[0.01em] text-white hover:text-blue-300"
                >
                  <CountryFlag
                    countryCode={null}
                    fallbackFlag={standing.driver.flag}
                    size="sm"
                  />
                  <span className="truncate">{standing.driver.name}</span>
                </Link>
                <span className="block truncate text-xs text-slate-500 lg:hidden">
                  #{standing.driver.number} ·{" "}
                  {standing.driver.team?.name ?? "Ohne Team"}
                </span>
                <span className="hidden text-xs font-semibold text-slate-500 lg:block">
                  #{standing.driver.number}
                </span>
              </span>
            </span>
            <span className="hidden min-w-0 items-center gap-2 lg:flex">
              {standing.driver.team ? (
                <TeamLogo
                  logoUrl={standing.driver.team.logoUrl}
                  teamName={standing.driver.team.name}
                  shortName={standing.driver.team.shortName}
                  primaryColor={standing.driver.team.color}
                  size="xs"
                />
              ) : null}
              <span className="truncate text-slate-400 lg:block">
                {standing.driver.team?.name ?? "Ohne Team"}
              </span>
            </span>
            <span className="hidden text-right text-sm font-semibold tabular-nums text-slate-500 lg:block">
              {standing.position === 1
                ? "Leader"
                : `-${points(leaderPoints - standing.points)}`}
            </span>
            <span className="points-pill">{points(standing.points)}</span>
            <span className="hidden text-right font-bold tabular-nums text-slate-300 lg:block">
              {standing.wins}
            </span>
          </summary>
          <div className="grid gap-2 bg-black/20 px-4 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:px-5">
            <Stat label="Rennpunkte" value={standing.racePoints} />
            <Stat label="Sprintpunkte" value={standing.sprintPoints} />
            <Stat label="Bonus" value={standing.bonusPoints} />
            <Stat label="Anpassungen" value={standing.adjustments} />
            <Stat label="Starts" value={standing.starts} />
            <Stat label="Podien" value={standing.podiums} />
            <Stat label="DNF / DSQ" value={`${standing.dnfs} / ${standing.dsqs}`} />
            <Stat label="Tie-Break" value={standing.tieBreakSummary} />
          </div>
        </details>
      ))}
    </div>
  );
}

function TeamStandings({ standings }: { standings: PageData["teams"] }) {
  const leaderPoints = standings[0]?.points ?? 0;
  const columns =
    "lg:grid-cols-[3.5rem_minmax(14rem,1fr)_6.5rem_6.5rem_4.5rem]";

  return (
    <div className="tower">
      <div className={`tower-head text-slate-500 lg:grid ${columns}`}>
        <span>Pos</span>
        <span>Team</span>
        <span className="text-right">Abstand</span>
        <span className="text-right">Punkte</span>
        <span className="text-right">Siege</span>
      </div>
      {standings.map((standing) => (
        <details
          key={standing.team.id}
          className="group border-b border-[color-mix(in_srgb,var(--color-border)_70%,transparent)] last:border-b-0"
        >
          <summary
            data-team-color
            style={
              { "--row-team-color": teamColor(standing.team.color) } as AccentStyle
            }
            className={`tower-row cursor-pointer list-none !border-b-0 grid-cols-[2.75rem_minmax(0,1fr)_auto] ${columns}`}
          >
            <span className="pos-badge" data-pos={standing.position}>
              {standing.position}
            </span>
            <Link
              href={`/teams/${standing.team.id}`}
              className="flex min-w-0 items-center gap-3 font-bold uppercase tracking-[0.01em] text-white hover:text-blue-300"
            >
              <TeamLogo
                logoUrl={standing.team.logoUrl}
                teamName={standing.team.name}
                shortName={standing.team.shortName}
                primaryColor={standing.team.color}
                size="sm"
              />
              <span className="truncate">{standing.team.name}</span>
            </Link>
            <span className="hidden text-right text-sm font-semibold tabular-nums text-slate-500 lg:block">
              {standing.position === 1
                ? "Leader"
                : `-${points(leaderPoints - standing.points)}`}
            </span>
            <span className="points-pill">{points(standing.points)}</span>
            <span className="hidden text-right font-bold tabular-nums text-slate-300 lg:block">
              {standing.wins}
            </span>
          </summary>
          <div className="grid gap-2 bg-black/20 px-4 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:px-5">
            <Stat label="Rennpunkte" value={standing.racePoints} />
            <Stat label="Sprintpunkte" value={standing.sprintPoints} />
            <Stat label="Bonus" value={standing.bonusPoints} />
            <Stat label="Anpassungen" value={standing.adjustments} />
            <Stat label="Podien" value={standing.podiums} />
            <Stat label="Tie-Break" value={standing.tieBreakSummary} />
          </div>
        </details>
      ))}
    </div>
  );
}

function Stat({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <p className="flex items-center justify-between gap-3 rounded-md bg-white/[0.04] px-3 py-2">
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
        {label}
      </span>
      <strong className="text-right tabular-nums text-white">
        {typeof value === "number" ? points(value) : value}
      </strong>
    </p>
  );
}
