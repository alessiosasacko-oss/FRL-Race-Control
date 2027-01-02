import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import TeamCarStage, { safeTeamColor } from "./TeamCarStage";
import LeagueBadge from "./LeagueBadge";
import { teamGlow, teamWash } from "@/lib/design/team-paint";

type Driver = { id: number; name: string; number: number; imageUrl: string | null };
type TeamLeague = { id: number; code: string; primaryDrivers: Driver[]; substitutes: Driver[] };
type Organization = {
  id: number;
  representativeTeamId: number | null;
  name: string;
  shortName: string;
  color: string;
  logoUrl: string | null;
  carImageUrl: string | null;
  principalName: string;
  coPrincipalName?: string | null;
  leagues: TeamLeague[];
};

/** Teams in the remake: every team with its car, chief and drivers per league. */
export default function RemakeTeams({
  organizations,
  seasons,
  seasonId,
  seasonName,
  q,
  manageHref,
}: {
  organizations: Organization[];
  seasons: { id: number; name: string }[];
  seasonId: number | null;
  seasonName: string | null;
  q: string;
  manageHref: string | null;
}) {
  return (
    <div className="remake-page space-y-5">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[2.6rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">Teams</h1>
            <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{[seasonName, `${organizations.length} Teams`].filter(Boolean).join(" · ")}</p>
          </div>
          {manageHref ? <Link href={manageHref} className="wizard-primary-button">Teams verwalten</Link> : null}
        </div>
        <form action="/teams" className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto] md:max-w-2xl">
          <label className="relative block min-w-0">
            <span className="sr-only">Team oder Fahrer suchen</span>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input name="q" defaultValue={q} placeholder="Team oder Fahrer" className="form-control min-h-11 !rounded-full !py-2 pl-10" />
          </label>
          <label className="order-3 col-span-2 sm:order-none sm:col-span-1">
            <span className="sr-only">Saison</span>
            <select name="seasonId" defaultValue={seasonId ?? ""} className="form-control min-h-11 !rounded-full !py-2">
              {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
            </select>
          </label>
          <button className="wizard-secondary-button min-h-11 !px-4">Anzeigen</button>
        </form>
      </header>

      <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {organizations.map((team) => {
          const color = safeTeamColor(team.color);
          const href = team.representativeTeamId ? `/teams/${team.representativeTeamId}` : null;
          const leagues = team.leagues.filter((league) => league.primaryDrivers.length || league.substitutes.length);
          return (
            <li key={team.id} className="relative isolate overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)]" style={{ borderTop: `4px solid ${color}` }}>
              <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: teamGlow(color, "top-left", 30) }} />
              <TeamCarStage team={team} className="h-48 sm:h-56" />
              <div className="flex items-center gap-3 px-4 pb-3 pt-1 sm:px-5" style={{ background: teamWash(color, 22) }}>
                <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={color} size="md" />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-xl font-extrabold leading-tight">{team.name}</h2>
                  <p className="truncate text-xs text-[var(--color-text-muted)]">Teamchef: {team.principalName}</p>
                  {team.coPrincipalName ? <p className="truncate text-xs text-[var(--color-text-muted)]">Co-Teamchef: {team.coPrincipalName}</p> : null}
                </div>
                {href ? (
                  <Link href={href} aria-label={`${team.name} ansehen`} className="grid size-11 shrink-0 place-items-center rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)] transition hover:text-white">
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
              <div className="border-t border-[var(--color-border)] px-2 py-2 sm:px-3">
                {leagues.length ? (
                  <ul className="divide-y divide-[var(--color-border)]">
                    {leagues.map((league) => (
                      <li key={league.id} className="flex min-w-0 items-center gap-2 py-1.5">
                        <LeagueBadge code={league.code} />
                        <span className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                          {[0, 1].map((slot) => {
                            const driver = league.primaryDrivers[slot];
                            return driver ? (
                              <Link key={driver.id} href={`/drivers/${driver.id}`} className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-1.5 transition hover:bg-white/5">
                                <span className="flex shrink-0 rounded-full p-[2px]" style={{ background: color }}>
                                  <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="xs" className="!border-[var(--color-card)]" />
                                </span>
                                <span className="min-w-0 truncate text-sm font-semibold">{driver.name}</span>
                              </Link>
                            ) : (
                              <span key={slot} className="flex min-h-11 items-center px-1.5 text-xs italic text-[var(--color-text-muted)]">Frei</span>
                            );
                          })}
                        </span>
                        {league.substitutes.length ? <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200" title="Ersatzfahrer">+{league.substitutes.length}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-2 py-3 text-sm text-[var(--color-text-muted)]">Noch keine Fahrer eingetragen.</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
