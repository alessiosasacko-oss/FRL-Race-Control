import Link from "next/link";
import { ChevronRight, Swords } from "lucide-react";
import Countdown from "@/components/dashboard/Countdown";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import H2HBars, { h2hRows } from "@/components/h2h/H2HBars";
import type { DashboardData } from "@/lib/dashboard/types";
import type { H2HData } from "@/lib/h2h/queries";
import type { LiveSummary } from "@/lib/twitch/live-queries";

const dateFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

/** Start page of the "neu" design: only data the app really has (calendar, standings, results, Twitch). */
export default function NeuDashboardHero({ data, h2h, live }: { data: DashboardData; h2h: H2HData | null; live: LiveSummary | null }) {
  const driver = data.identity.driver;
  const standing = data.championship.driver;
  const firstName = data.identity.displayName.split(/\s+/)[0] || data.identity.displayName;
  const race = data.nextRace;
  const leader = standing?.position === 1;
  const last = h2h?.a.lastRace ?? null;
  const teamColor = driver?.team?.color ?? "#E0453A";

  return (
    <section aria-label="Übersicht" className="space-y-3 sm:space-y-4">
      <div className="neu-hero relative overflow-hidden rounded-[1.75rem] px-5 pb-6 pt-6 text-white sm:px-8 sm:pt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
        <div className="relative z-10">
          <h1 className="text-[2.4rem] font-extrabold leading-none tracking-[-0.035em] sm:text-5xl">Hallo {firstName}</h1>
          <p className="mt-2 text-[15px] text-white/80">
            {[driver?.league?.code, driver?.team?.name, driver ? `#${driver.number}` : null, data.identity.season?.name].filter(Boolean).join(" · ") || "Willkommen bei FRL Race Control"}
          </p>
          {standing ? (
            <dl className="mt-5 grid grid-cols-3 gap-3">
              <div><dt className="text-[13px] text-white/75">WM {driver?.league?.code ?? ""}</dt><dd className="m-0 text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-4xl">P{standing.position}</dd></div>
              <div className="border-l border-white/25 pl-4"><dt className="text-[13px] text-white/75">Punkte</dt><dd className="m-0 text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-4xl">{standing.points.toLocaleString("de-DE")}</dd></div>
              <div className="border-l border-white/25 pl-4"><dt className="text-[13px] text-white/75">{leader ? "Siege" : "Zur Spitze"}</dt><dd className="m-0 text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-4xl">{leader ? standing.wins : `−${standing.gapToLeader.toLocaleString("de-DE")}`}</dd></div>
            </dl>
          ) : null}
        </div>

        <div className="relative mt-7 min-h-[11rem] lg:mt-0">
          <svg className="neu-glow pointer-events-none absolute -right-1 top-1 h-36 w-28 min-[420px]:h-44 min-[420px]:w-36 sm:h-52 sm:w-44" viewBox="0 0 120 140" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" aria-hidden="true">
            <path d="M24 128 L20 40 Q20 26 32 22 L88 8 Q102 6 104 20 L106 34 Q106 44 96 46 L64 52 Q56 54 58 62 L66 84 Q70 94 62 100 L40 118 Q32 126 24 128 Z" />
          </svg>
          {race ? (
            <div className="relative max-w-[calc(100%-6.5rem)] min-[420px]:max-w-[15rem] sm:max-w-[19rem]">
              <p className="text-[13px] text-white/80">Nächstes Rennen · Runde {race.round}</p>
              <p className="mt-1.5 text-[1.6rem] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-3xl">{race.mystery && !race.revealed ? "Mystery-Rennen" : race.name}</p>
              <p className="mt-2 text-[15px] font-semibold">{race.mystery && !race.revealed ? "Strecke wird noch enthüllt" : race.circuit ?? ""}</p>
              <p className="text-[13px] text-white/80">{dateFormat.format(new Date(race.scheduledAt))} Uhr</p>
              <p className="mt-3 inline-flex rounded-full bg-black/30 px-3 py-1.5 text-sm font-extrabold"><Countdown target={race.scheduledAt} /></p>
            </div>
          ) : (
            <div className="relative max-w-[15rem]">
              <p className="text-[13px] text-white/80">Nächstes Rennen</p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-[-0.03em]">Noch kein Termin</p>
              <Link href="/calendar" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-black/30 px-4 text-sm font-bold">Zum Kalender</Link>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Link href={last ? "/results" : "/calendar"} className="relative block min-h-[7.5rem] overflow-hidden rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
          <svg className="absolute right-0 top-0 h-full w-14 min-[420px]:w-20" viewBox="0 0 90 118" preserveAspectRatio="none" aria-hidden="true">
            <path fill={teamColor} d="M30 0 L90 0 L90 118 L18 118 L32 106 L12 96 L34 86 L10 74 L30 64 L14 52 L36 42 L16 30 L34 20 L20 10 Z" />
          </svg>
          <span className="relative block truncate pr-12 text-xs text-[var(--color-text-muted)]">Letztes Rennen{last ? ` · ${last.raceName}` : ""}</span>
          <span className="relative mt-1.5 block text-[2.5rem] font-extrabold leading-none tracking-[-0.04em]">{last ? (last.status === "FINISHED" && last.position ? `P${last.position}` : last.status) : "–"}</span>
          <span className="relative mt-1.5 block text-[13px] font-bold">{last ? `+${last.points.toLocaleString("de-DE")} Pkt` : "Noch kein Ergebnis"}</span>
        </Link>

        <Link href={h2h ? `/vergleich?a=${h2h.a.id}&b=${h2h.b.id}` : "/vergleich"} className="block min-h-[7.5rem] rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
          <span className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]"><Swords size={13} aria-hidden="true" /> Head-to-Head</span>
          {h2h ? (
            <>
              <span className="mt-2 flex items-center gap-1.5">
                <DriverAvatar imageUrl={h2h.a.imageUrl} name={h2h.a.name} size="xs" />
                <span className="text-[11px] font-extrabold text-[var(--color-text-muted)]">VS</span>
                <DriverAvatar imageUrl={h2h.b.imageUrl} name={h2h.b.name} size="xs" />
                <span className="hidden min-w-0 truncate text-xs font-semibold min-[420px]:block">{h2h.b.name}</span>
              </span>
              <span className="mt-2 block text-[1.4rem] font-extrabold tracking-[-0.02em]">{h2h.race.a} : {h2h.race.b} <span className="text-xs font-semibold text-[var(--color-text-muted)]">Rennen</span></span>
            </>
          ) : (
            <span className="mt-3 block text-sm font-semibold">Wähle einen Fahrer zum Vergleichen</span>
          )}
        </Link>

        {h2h ? (
          <div className="col-span-2 rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4 lg:col-span-1">
            <H2HBars rows={h2hRows(h2h.a.stats, h2h.b.stats, h2h.race, h2h.quali, true)} colorB={h2h.b.team?.color ?? "#FFFFFF"} />
          </div>
        ) : null}
      </div>

      {live && live.liveCount > 0 ? (
        <Link href="/live" className="flex min-h-14 items-center gap-3 rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] px-4">
          <span aria-hidden="true" className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" /><span className="relative inline-flex size-2.5 rounded-full bg-red-500" /></span>
          <span className="min-w-0 flex-1 truncate text-sm"><b>{live.names.slice(0, 2).join(" und ")}</b>{live.liveCount > 2 ? ` und ${live.liveCount - 2} weitere` : ""} {live.liveCount === 1 ? "streamt" : "streamen"} gerade</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );
}
