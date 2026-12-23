import type { CSSProperties } from "react";
import Image from "next/image";
import { ChevronDown, Crown, Sparkles } from "lucide-react";
import TeamLogo from "@/components/teams/TeamLogo";
import { leagueShortLabel } from "@/lib/championship/league-colors";

type Person = { id: number; displayName: string; avatarUrl: string | null } | null;

export type TeamWmStanding = {
  position: number;
  points: number;
  racePoints: number;
  sprintPoints: number;
  leagueCount: number;
  finalizedWeekendCount: number;
  jokerRounds: number[];
  adjustmentPoints: number;
  organization: {
    id: number;
    name: string;
    shortName: string;
    color: string | null;
    logoUrl: string | null;
    principal: Person;
    coPrincipal: Person;
    teams: Array<{ id: number; league: { code: string } }>;
  };
};

type TeamStyle = CSSProperties & { "--team": string };

const format = (value: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(value);

function teamColor(color: string | null | undefined): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#8A8A96";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)?.[0] ?? ""}` : parts[0]?.slice(0, 2) ?? "TC").toUpperCase();
}

/** Round profile picture of a team principal with a ring in the team colour. */
function PrincipalAvatar({ person, size }: { person: NonNullable<Person>; size: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "size-14 text-base" : size === "md" ? "size-10 text-xs" : "size-7 text-[0.6rem]";
  const pixels = size === "lg" ? 56 : size === "md" ? 40 : 28;
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-800 font-black text-white ring-2 ring-[var(--team)] ring-offset-2 ring-offset-[#0d0d12] ${box}`}>
      {person.avatarUrl ? (
        <Image src={person.avatarUrl} alt="" width={pixels} height={pixels} className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initials(person.displayName)}</span>
      )}
    </span>
  );
}

function Principals({ principal, coPrincipal, size }: { principal: Person; coPrincipal: Person; size: "md" | "lg" }) {
  if (!principal && !coPrincipal) return <span className="text-sm text-slate-500">Kein Teamchef</span>;
  const main = principal ?? coPrincipal!;
  const co = principal ? coPrincipal : null;
  return (
    <span className={`flex min-w-0 items-center ${size === "lg" ? "flex-col gap-2 text-center" : "gap-3"}`}>
      <span className={`relative shrink-0 ${co ? "mr-2" : ""}`}>
        <PrincipalAvatar person={main} size={size} />
        {co ? <span className="absolute -bottom-1 -right-2"><PrincipalAvatar person={co} size="sm" /></span> : null}
      </span>
      <span className="min-w-0 max-w-full">
        <span className="block text-[0.65rem] font-bold uppercase tracking-[0.12em] text-slate-500">Teamchef</span>
        <span className="block truncate font-bold text-white">{main.displayName}</span>
        {co ? <span className="block truncate text-xs text-slate-400">Co: {co.displayName}</span> : null}
      </span>
    </span>
  );
}

function JokerBadge({ rounds }: { rounds: number[] }) {
  if (rounds.length === 0) return null;
  return (
    <span title="Joker: Hauptrennen-Punkte dieses Wochenendes zählen doppelt" className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[0.65rem] font-black text-amber-300">
      <Sparkles size={11} aria-hidden="true" />Joker R{rounds.join(", R")}
    </span>
  );
}

function Details({ standing }: { standing: TeamWmStanding }) {
  const stats: Array<[string, string]> = [
    ["Rennpunkte", format(standing.racePoints)],
    ["Sprintpunkte", format(standing.sprintPoints)],
    ["Ligen", String(standing.leagueCount)],
    ["Rennwochenenden", String(standing.finalizedWeekendCount)],
    ...(standing.adjustmentPoints !== 0 ? [["Abzug / Korrektur", `${standing.adjustmentPoints > 0 ? "+" : ""}${format(standing.adjustmentPoints)}`] as [string, string]] : []),
    ["Joker", standing.jokerRounds.length ? `R${standing.jokerRounds.join(", R")} (Hauptrennen doppelt)` : "–"],
  ];
  return (
    <dl className="grid gap-2 border-t border-white/5 bg-black/20 p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {stats.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-3 rounded-md bg-white/[0.04] px-3 py-2">
          <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</dt>
          <dd className="m-0 truncate text-right font-bold tabular-nums text-white">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const podiumOrder = ["md:order-2", "md:order-1", "md:order-3"];

/** Podium card for P1–P3: team logo, principal's picture, points. */
function PodiumCard({ standing, leader }: { standing: TeamWmStanding; leader: number }) {
  const first = standing.position === 1;
  const color = teamColor(standing.organization.color);
  const leagues = standing.organization.teams.map((team) => leagueShortLabel(team.league.code)).join(" · ");
  return (
    <details
      style={{ "--team": color } as TeamStyle}
      className={`group relative min-w-0 overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--team)_40%,transparent)] bg-[radial-gradient(120%_90%_at_50%_0%,color-mix(in_srgb,var(--team)_26%,transparent),transparent_62%),linear-gradient(180deg,#15151c,#0d0d12)] ${podiumOrder[standing.position - 1] ?? ""} ${first ? "md:-translate-y-3" : ""}`}
    >
      <summary className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="block h-1.5 bg-[var(--team)]" />
        {/* phone: one compact row – tablet/desktop: tall podium card */}
        <span className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4 md:grid-cols-1 md:justify-items-center md:gap-4 md:p-6 md:text-center">
          <span className="flex items-center gap-3 md:flex-col md:gap-4">
            <span className={`font-black italic leading-none tracking-tight text-[var(--team)] [text-shadow:0_0_24px_color-mix(in_srgb,var(--team)_45%,transparent)] ${first ? "text-4xl md:text-7xl" : "text-3xl md:text-6xl"}`}>
              {first ? <Crown className="mb-1 hidden size-6 text-amber-300 md:mx-auto md:block" aria-hidden="true" /> : null}
              P{standing.position}
            </span>
            <span className="md:hidden"><TeamLogo logoUrl={standing.organization.logoUrl} teamName={standing.organization.name} shortName={standing.organization.shortName} primaryColor={color} size="md" /></span>
            <span className="hidden md:block"><TeamLogo logoUrl={standing.organization.logoUrl} teamName={standing.organization.name} shortName={standing.organization.shortName} primaryColor={color} size={first ? "hero" : "lg"} /></span>
          </span>
          <span className="min-w-0 md:w-full">
            <span className="flex min-w-0 items-center gap-2 md:justify-center">
              <strong className="break-words text-base font-black uppercase leading-tight tracking-[0.01em] text-white md:text-xl">{standing.organization.name}</strong>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400 md:justify-center">
              <span className="truncate">{leagues || standing.organization.shortName}</span>
              <JokerBadge rounds={standing.jokerRounds} />
            </span>
            <span className="mt-3 hidden md:flex md:justify-center">
              <Principals principal={standing.organization.principal} coPrincipal={standing.organization.coPrincipal} size="lg" />
            </span>
          </span>
          <span className="text-right md:text-center">
            <span className={`block font-black tabular-nums leading-none text-white ${first ? "text-2xl md:text-5xl" : "text-xl md:text-4xl"}`}>{format(standing.points)}</span>
            <span className="mt-1 block whitespace-nowrap text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-slate-500 md:text-xs md:tracking-[0.1em]">{first ? "Leader" : `−${format(leader - standing.points)}`}<span className="hidden md:inline"> · Punkte</span></span>
          </span>
          <span className="col-span-3 md:hidden">
            <Principals principal={standing.organization.principal} coPrincipal={standing.organization.coPrincipal} size="md" />
          </span>
        </span>
        <span className="flex min-h-11 items-center justify-center gap-1 border-t border-white/5 text-xs font-semibold text-slate-500 group-open:text-slate-300">
          Details <ChevronDown size={14} className="transition group-open:rotate-180" aria-hidden="true" />
        </span>
      </summary>
      <Details standing={standing} />
    </details>
  );
}

/** Row for P4 and below, with a points bar relative to the leader. */
function StandingRow({ standing, leader }: { standing: TeamWmStanding; leader: number }) {
  const color = teamColor(standing.organization.color);
  const leagues = standing.organization.teams.map((team) => leagueShortLabel(team.league.code)).join(" · ");
  const share = leader > 0 ? Math.max(0.02, Math.min(1, standing.points / leader)) : 0;
  const principal = standing.organization.principal ?? standing.organization.coPrincipal;
  return (
    <details style={{ "--team": color } as TeamStyle} className="group min-w-0 overflow-hidden rounded-xl border border-white/[0.06] bg-[linear-gradient(90deg,color-mix(in_srgb,var(--team)_14%,transparent),transparent_38%),#111117]">
      <summary className="grid min-h-16 cursor-pointer list-none grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-3 border-l-4 border-[var(--team)] px-3 py-2 sm:px-4 lg:grid-cols-[2.5rem_auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(6rem,0.8fr)_5.5rem] [&::-webkit-details-marker]:hidden">
        <span className="text-xl font-black italic tabular-nums text-slate-300">{standing.position}</span>
        <TeamLogo logoUrl={standing.organization.logoUrl} teamName={standing.organization.name} shortName={standing.organization.shortName} primaryColor={color} size="sm" />
        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-2">
            <strong className="truncate font-black uppercase tracking-[0.01em] text-white">{standing.organization.name}</strong>
            <JokerBadge rounds={standing.jokerRounds} />
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-slate-500">
            {principal ? <span className="shrink-0 lg:hidden"><PrincipalAvatar person={principal} size="sm" /></span> : null}
            <span className="truncate lg:hidden">{principal?.displayName ?? "Kein Teamchef"}</span>
            <span className="hidden truncate lg:inline">{leagues || standing.organization.shortName}</span>
          </span>
        </span>
        <span className="hidden min-w-0 lg:block">
          <Principals principal={standing.organization.principal} coPrincipal={standing.organization.coPrincipal} size="md" />
        </span>
        <span className="hidden lg:block" aria-hidden="true">
          <span className="block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <span className="block h-full rounded-full bg-[var(--team)]" style={{ width: `${Math.round(share * 100)}%` }} />
          </span>
          <span className="mt-1 block text-right text-[0.65rem] font-semibold tabular-nums text-slate-500">−{format(leader - standing.points)}</span>
        </span>
        <span className="text-right">
          <span className="block text-lg font-black tabular-nums text-white">{format(standing.points)}</span>
          <span className="block text-[0.65rem] font-semibold tabular-nums text-slate-500 lg:hidden">−{format(leader - standing.points)}</span>
        </span>
      </summary>
      <Details standing={standing} />
    </details>
  );
}

/** Gesamt-Team-WM: podium for the top three, rows with logo and team principal for the rest. */
export default function TeamWmStandings({ standings }: { standings: TeamWmStanding[] }) {
  const leader = standings[0]?.points ?? 0;
  const podium = standings.filter((standing) => standing.position <= 3);
  const rest = standings.filter((standing) => standing.position > 3);
  return (
    <section className="min-w-0 space-y-4" aria-label="Gesamt-Team-WM Tabelle">
      <div className="grid min-w-0 gap-3 md:grid-cols-3 md:items-end md:pt-3">
        {podium.map((standing) => <PodiumCard key={standing.organization.id} standing={standing} leader={leader} />)}
      </div>
      {rest.length ? (
        <div className="min-w-0 space-y-2">
          {rest.map((standing) => <StandingRow key={standing.organization.id} standing={standing} leader={leader} />)}
        </div>
      ) : null}
    </section>
  );
}
