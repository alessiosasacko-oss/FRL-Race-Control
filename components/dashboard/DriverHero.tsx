import Link from "next/link";
import { Gauge, Medal, UserRound } from "lucide-react";
import CountryFlag from "@/components/ui/CountryFlag";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import type { DashboardData } from "@/lib/dashboard/types";

export default function DriverHero({ data }: { data: DashboardData }) {
  const driver = data.identity.driver;
  const standing = data.championship.driver;
  const firstName = (driver?.name ?? data.identity.displayName).trim().split(/\s+/)[0] || "Fahrer";
  const teamColor = driver?.team?.color ?? "#2563eb";

  return (
    <section
      className="relative isolate min-h-[22rem] overflow-hidden rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)] p-5 shadow-[var(--shadow-card)] sm:p-8 lg:min-h-[25rem] lg:p-10"
      style={{ backgroundImage: `radial-gradient(circle at 86% 20%, ${teamColor}55, transparent 32%), linear-gradient(120deg, #0d0d11 0%, #15151b 58%, ${teamColor}2e 100%)` }}
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[repeating-linear-gradient(115deg,transparent_0_26px,rgba(255,255,255,0.022)_26px_28px)]" />
      <div aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: teamColor }} />
      <div className="relative z-10 max-w-full pb-52 sm:pb-56 lg:max-w-[58%] lg:pb-0">
        <p className="eyebrow">Persönliche Rennzentrale</p>
        <h1 className="mt-3 text-3xl font-black uppercase leading-[0.95] tracking-[-0.01em] text-white sm:text-4xl lg:text-5xl">Willkommen, {firstName}</h1>
        {driver ? (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-300">
              <span className="rounded-sm bg-[var(--color-primary)] px-2.5 py-1 font-black text-white">#{driver.number}</span>
              <CountryFlag countryCode={null} fallbackFlag={driver.flag} size="sm" />
              <span>{driver.league?.code ?? "Ohne aktuelle Liga"}</span>
              <span aria-hidden="true">·</span>
              {driver.team ? <TeamLogo logoUrl={driver.team.logoUrl} teamName={driver.team.name} shortName={driver.team.shortName} primaryColor={driver.team.color} size="xs" /> : null}
              <span>{driver.team?.name ?? "Ohne Team"}</span>
            </div>
            <p className="mt-3 text-sm text-slate-400">{driver.lineupStatus === "SUBSTITUTE" ? "Ersatzfahrer" : driver.lineupStatus === "RESERVE" ? "Reservefahrer" : "Stammfahrer"} {data.identity.season ? `· ${data.identity.season.name}` : ""}</p>
          </>
        ) : (
          <p className="mt-4 max-w-md text-sm leading-6 text-slate-300">Noch kein Fahrerprofil zugeordnet. Dein Dashboard bleibt trotzdem vollständig nutzbar.</p>
        )}
        <div className="mt-7 grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
          <HeroMetric label="WM-Position" value={standing ? `P${standing.position}` : "–"} gold={standing?.position === 1} />
          <HeroMetric label="Punkte" value={standing ? standing.points : "–"} />
          <HeroMetric label="Rückstand" value={standing ? (standing.gapToLeader === 0 ? "Führend" : `${standing.gapToLeader} Pkt.`) : "–"} />
        </div>
        {standing ? <p className="mt-3 text-xs font-semibold text-slate-400">{standing.wins} {standing.wins === 1 ? "Sieg" : "Siege"} · {standing.podiums} {standing.podiums === 1 ? "Podium" : "Podien"}</p> : null}
        {driver ? <Link href={`/drivers/${driver.id}`} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-600 bg-white/[0.04] px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] text-white transition hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"><UserRound size={16} /> Fahrerprofil öffnen</Link> : null}
      </div>

      <div className="absolute bottom-0 right-0 flex h-52 w-full items-end justify-end pr-4 sm:h-60 sm:pr-8 lg:right-8 lg:h-[88%] lg:w-[38%] lg:justify-center lg:pr-0">
        <div className="absolute bottom-4 size-40 rounded-full blur-3xl sm:size-56" style={{ backgroundColor: `${teamColor}44` }} />
        <DriverAvatar imageUrl={driver?.imageUrl ?? data.identity.avatarUrl} name={driver?.name ?? data.identity.displayName} size="profile" priority className="relative mb-4 drop-shadow-2xl" />
      </div>
      <div className="absolute bottom-5 right-4 z-20 flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-slate-300 backdrop-blur sm:right-8">
        {standing?.position === 1 ? <Medal size={15} className="text-amber-300" /> : <Gauge size={15} className="text-cyan-300" />}
        {standing?.position === 1 ? "WM-FÜHRENDER" : standing ? `Aktuell P${standing.position}` : "Noch keine WM-Platzierung"}
      </div>
    </section>
  );
}

function HeroMetric({ label, value, gold = false }: { label: string; value: string | number; gold?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl border bg-black/20 p-2.5 backdrop-blur sm:p-3 ${gold ? "border-amber-400/40" : "border-white/10"}`}>
      <p className="truncate text-[0.6rem] font-bold uppercase tracking-[0.1em] text-slate-500 sm:text-[0.65rem] sm:tracking-[0.14em]">{label}</p>
      <p className={`mt-1 truncate text-base font-black sm:text-lg ${gold ? "text-amber-300" : "text-white"}`}>{value}</p>
    </div>
  );
}
