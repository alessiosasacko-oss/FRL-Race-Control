import Link from "next/link";
import { Search } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import TeamCarStage, { safeTeamColor } from "./TeamCarStage";
import { leagueChipStyle } from "./LeagueBadge";
import { paintColor, podiumColor, teamGlow, teamWash } from "@/lib/design/team-paint";

type Team = { id: number; name: string; shortName: string; color: string | null; logoUrl: string | null; carImageUrl?: string | null };
type DriverRow = { position: number; points: number; wins: number; podiums: number; driver: { id: number; name: string; number: number; imageUrl: string | null; team: Team | null } };
type TeamRow = { position: number; points: number; wins: number; podiums: number; team: Team };
type LeagueLink = { id: number; label: string; name: string; href: string; active: boolean };

const pts = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

function Pkt() {
  return <span className="pkt-badge ml-1 rounded-full bg-white px-1.5 py-0.5 align-middle text-[9px] font-black text-[#0A2A9E]">PKT</span>;
}

function PodiumCard({ row, leader }: { row: DriverRow; leader: boolean }) {
  const color = safeTeamColor(row.driver.team?.color, "#1460FF");
  const medal = podiumColor(row.position) ?? "#FFFFFF";
  return (
    <Link
      href={`/drivers/${row.driver.id}`}
      className={`relative flex h-full min-h-[11.5rem] flex-col overflow-hidden rounded-[1.5rem] border p-4 transition hover:-translate-y-0.5 hover:border-slate-400 motion-reduce:hover:translate-y-0 ${leader ? "remake-hero min-h-[13rem] border-transparent sm:min-h-[15rem]" : "border-[var(--color-border)] bg-[var(--color-card)]"}`}
      style={{ borderBottom: `4px solid ${medal}` }}
    >
      {leader ? (
        // The champion's card: FRL blue on the left, their team colour flooding in from the right.
        <span aria-hidden="true" className="absolute inset-0" style={{ background: `radial-gradient(85% 120% at 100% 30%, ${color} 0%, color-mix(in srgb, ${color} 55%, transparent) 35%, transparent 75%)` }} />
      ) : (
        <span aria-hidden="true" className="absolute inset-0" style={{ background: `radial-gradient(110% 95% at 100% 0%, ${color} 0%, ${color}b3 26%, ${color}40 55%, transparent 80%)` }} />
      )}
      <span className="relative flex items-start justify-between gap-2">
        <span className="rounded-full px-2.5 py-1 text-xs font-black text-[#0B0B0C] shadow-[0_4px_14px_rgb(0_0_0/0.35)]" style={{ background: medal }}>P{row.position}</span>
        <span className={`flex rounded-full border-[3px] shadow-[0_10px_30px_rgb(0_0_0/0.5)] ${leader ? "" : "mr-1"}`} style={{ borderColor: medal }}>
          <DriverAvatar imageUrl={row.driver.imageUrl} name={row.driver.name} size="lg" className={leader ? "!size-24 sm:!size-28" : "!size-[4.5rem] sm:!size-20"} priority={leader} />
        </span>
      </span>
      <span className="relative mt-auto block min-w-0 pt-3">
        <span className={`block truncate font-extrabold leading-tight tracking-[-0.02em] ${leader ? "text-2xl sm:text-3xl" : "text-lg"}`}>{row.driver.name}</span>
        <span className={`block truncate text-xs ${leader ? "text-white/80" : "text-[var(--color-text-muted)]"}`}>#{row.driver.number} · {row.driver.team?.name ?? "Ohne Team"}</span>
        <span className={`mt-1.5 block font-extrabold ${leader ? "text-3xl" : "text-xl"}`}>{pts(row.points)}<Pkt /></span>
      </span>
    </Link>
  );
}

function DriverList({ rows, leaderPoints }: { rows: DriverRow[]; leaderPoints: number | null }) {
  return (
    <ol className="grid grid-cols-1 gap-2 lg:grid-cols-2">
      {rows.map((row) => {
        const gap = leaderPoints === null ? 0 : leaderPoints - row.points;
        return (
          <li key={row.driver.id}>
            <Link
              href={`/drivers/${row.driver.id}`}
              className="relative isolate flex min-h-[4.25rem] items-center gap-3 overflow-hidden rounded-[1.25rem] border border-[var(--color-border)] bg-[var(--color-card)] py-2 pl-2 pr-4 transition hover:-translate-y-0.5 hover:border-slate-500 motion-reduce:hover:translate-y-0"
            >
              <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: teamWash(paintColor(row.driver.team?.color)) }} />
              <span className="w-8 shrink-0 text-center text-xl font-extrabold italic tabular-nums" style={podiumColor(row.position) ? { color: podiumColor(row.position) ?? undefined } : undefined}>{row.position}</span>
              <span aria-hidden="true" className="h-10 w-[5px] shrink-0 -skew-x-12 rounded-sm" style={{ background: safeTeamColor(row.driver.team?.color) }} />
              <span className="flex shrink-0 rounded-full p-[2px]" style={{ background: paintColor(row.driver.team?.color) }}>
                <DriverAvatar imageUrl={row.driver.imageUrl} name={row.driver.name} size="md" className="!border-[var(--color-card)]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{row.driver.name}</span>
                <span className="block truncate text-xs text-[var(--color-text-muted)]">#{row.driver.number} · {row.driver.team?.name ?? "Ohne Team"}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-extrabold">{pts(row.points)}<Pkt /></span>
                <span className="block text-[11px] text-[var(--color-text-muted)]">{gap > 0 ? `−${pts(gap)}` : row.wins ? `${row.wins} ${row.wins === 1 ? "Sieg" : "Siege"}` : row.position === 1 ? "Führend" : "–"}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function TeamCards({ rows, drivers }: { rows: TeamRow[]; drivers: DriverRow[] }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((row) => {
        const lineup = drivers.filter((item) => item.driver.team?.id === row.team.id).slice(0, 3);
        return (
          <li key={row.team.id}>
            <Link
              href={`/teams/${row.team.id}`}
              className="relative isolate block overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] transition hover:-translate-y-0.5 hover:border-slate-500 motion-reduce:hover:translate-y-0"
              style={{ borderTop: `4px solid ${paintColor(row.team.color)}` }}
            >
              <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: teamGlow(paintColor(row.team.color), "bottom-right", 34) }} />
              <TeamCarStage team={row.team} className="h-44 sm:h-48" badge={<span className={`rounded-full px-2.5 py-1 text-xs font-black ${podiumColor(row.position) ? "text-[#0B0B0C]" : "bg-black/60 text-white"}`} style={podiumColor(row.position) ? { background: podiumColor(row.position) ?? undefined } : undefined}>P{row.position}</span>} />
              <span className="flex items-center gap-3 px-4 pb-3 pt-1">
                <TeamLogo logoUrl={row.team.logoUrl} teamName={row.team.name} shortName={row.team.shortName} primaryColor={safeTeamColor(row.team.color)} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-extrabold leading-tight">{row.team.name}</span>
                  <span className="block truncate text-xs text-[var(--color-text-muted)]">{row.wins} {row.wins === 1 ? "Sieg" : "Siege"} · {row.podiums} Podien</span>
                </span>
                <span className="shrink-0 text-xl font-extrabold">{pts(row.points)}<Pkt /></span>
              </span>
              {lineup.length ? (
                <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 border-t border-[var(--color-border)] px-4 py-3">
                  {lineup.map((item) => (
                    <span key={item.driver.id} className="flex min-w-0 max-w-full items-center gap-2 text-sm">
                      <span className="flex shrink-0 rounded-full p-[2px]" style={{ background: paintColor(row.team.color) }}>
                        <DriverAvatar imageUrl={item.driver.imageUrl} name={item.driver.name} size="xs" className="!border-[var(--color-card)]" />
                      </span>
                      <span className="min-w-0 truncate font-semibold">{item.driver.name}</span>
                      <span className="shrink-0 text-xs text-[var(--color-text-muted)]">{pts(item.points)}</span>
                    </span>
                  ))}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** WM-Stand in the remake: podium with driver pictures, team cards with their cars. */
export default function RemakeChampionship({
  subtitle,
  leagues,
  overallHref,
  table,
  tabs,
  seasons,
  seasonId,
  leagueId,
  q,
  drivers,
  teams,
  actions,
}: {
  subtitle: string;
  leagues: LeagueLink[];
  overallHref: string;
  table: "drivers" | "teams";
  tabs: { drivers: string; teams: string };
  seasons: { id: number; name: string; archived: boolean }[];
  seasonId: number | null;
  leagueId: number | null;
  q: string;
  drivers: DriverRow[];
  teams: TeamRow[];
  actions?: React.ReactNode;
}) {
  const podium = table === "drivers" && !q && drivers.length >= 3;
  const chip = (active: boolean) => `inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-bold transition ${active ? "border-transparent bg-[#1460FF] text-white" : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-white"}`;
  return (
    <div className="remake-page space-y-5">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[2.6rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">WM-Stand</h1>
            <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{subtitle}</p>
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
        <nav aria-label="Liga" className="scroll-strip -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
          {leagues.map((league) => (
            <Link key={league.id} href={league.href} title={league.name} aria-current={league.active ? "page" : undefined} className="inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-black transition hover:brightness-110" style={leagueChipStyle(league.label, league.active)}>{league.label}</Link>
          ))}
          <Link href={overallHref} className={chip(false)}>Gesamt-Team-WM</Link>
        </nav>
        <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="tablist" aria-label="Tabelle" className="grid w-full grid-cols-2 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] p-1 md:w-72">
            {(["drivers", "teams"] as const).map((key) => (
              <Link key={key} role="tab" aria-selected={table === key} href={tabs[key]} className={`inline-flex min-h-11 items-center justify-center rounded-full text-sm font-bold transition ${table === key ? "bg-white text-black" : "text-[var(--color-text-muted)] hover:text-white"}`}>
                {key === "drivers" ? `Fahrer · ${drivers.length}` : `Teams · ${teams.length}`}
              </Link>
            ))}
          </div>
          <form action="/championship" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto] md:w-[30rem]">
            <input type="hidden" name="table" value={table} />
            {leagueId ? <input type="hidden" name="leagueId" value={leagueId} /> : null}
            <label className="col-span-2 sm:col-span-1">
              <span className="sr-only">Saison</span>
              <select name="seasonId" defaultValue={seasonId ?? ""} className="form-control min-h-11 !rounded-full !py-2">
                {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}{season.archived ? " · Archiv" : ""}</option>)}
              </select>
            </label>
            <label className="relative block min-w-0">
              <span className="sr-only">Fahrer oder Team suchen</span>
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input name="q" defaultValue={q} placeholder="Fahrer oder Team" className="form-control min-h-11 !rounded-full !py-2 pl-10" />
            </label>
            <button className="wizard-secondary-button min-h-11 !px-4">Laden</button>
          </form>
        </div>
      </header>

      {table === "drivers" && drivers.length ? (
        <>
          {podium ? (
            <ol aria-label="Podium" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:items-end">
              <li className="col-span-2 sm:order-2 sm:col-span-1"><PodiumCard row={drivers[0]} leader /></li>
              <li className="sm:order-1"><PodiumCard row={drivers[1]} leader={false} /></li>
              <li className="sm:order-3"><PodiumCard row={drivers[2]} leader={false} /></li>
            </ol>
          ) : null}
          <DriverList rows={podium ? drivers.slice(3) : drivers} leaderPoints={q ? null : drivers[0]?.points ?? 0} />
        </>
      ) : null}

      {table === "teams" && teams.length ? <TeamCards rows={teams} drivers={drivers} /> : null}
    </div>
  );
}
