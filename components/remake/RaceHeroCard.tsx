import Link from "next/link";
import { Play } from "lucide-react";
import Countdown from "@/components/dashboard/Countdown";
import RaceHeroMedia from "@/components/races/RaceHeroMedia";
import TrackLayout from "./TrackLayout";
import type { RemakeRace } from "@/lib/remake/races";

const dayFormat = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const shortStart = new Intl.DateTimeFormat("de-DE", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

/** Big race poster: track photo under the red-orange wash, glowing layout, round / countdown / circuit. */
export default function RaceHeroCard({ race, label, totalRounds, leagueCode, priority = false, action }: { race: RemakeRace; label: string; totalRounds: number; leagueCode: string | null; priority?: boolean; action?: { href: string; label: string } | null }) {
  const start = new Date(race.scheduledAt);
  return (
    <section aria-label={label} className="remake-bleed relative isolate overflow-hidden sm:rounded-[1.75rem]">
      {race.hero ? <RaceHeroMedia hero={race.hero} priority={priority} /> : null}
      <div aria-hidden="true" className={`absolute inset-0 z-0 ${race.hero ? "remake-hero-overlay" : "remake-hero"}`} />
      {race.layoutUrl ? <TrackLayout url={race.layoutUrl} className="absolute right-8 top-10 z-10 hidden h-60 w-60 lg:block" /> : null}
      <div className="relative z-10 flex min-h-[27rem] flex-col px-5 pb-6 pt-7 sm:min-h-[24rem] sm:px-8 sm:pt-9">
        <p className="text-[13px] font-semibold text-white/85">{label}{leagueCode ? ` · ${leagueCode}` : ""}{race.sprint ? " · Sprint" : ""}{race.doublePoints ? " · Doppelte Punkte" : ""}</p>
        <h2 className="mt-2 max-w-[22rem] text-[2.4rem] font-extrabold leading-[1.02] tracking-[-0.04em] text-white sm:max-w-[30rem] sm:text-6xl">{race.name}</h2>
        <dl className="mt-6 grid max-w-[34rem] grid-cols-[auto_auto_minmax(0,1fr)] gap-x-4 text-white">
          <div><dt className="text-[13px] text-white/75">Runde</dt><dd className="m-0 text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">{totalRounds ? `${race.round}/${Math.max(totalRounds, race.round)}` : race.round}</dd></div>
          <div className="border-l border-white/25 pl-4"><dt className="text-[13px] text-white/75">Start</dt><dd className="m-0 text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">{shortStart.format(start)}</dd></div>
          <div className="min-w-0 border-l border-white/25 pl-4"><dt className="text-[13px] text-white/75">Strecke</dt><dd className="m-0 truncate text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">{race.circuit ?? (race.revealed ? "–" : "???")}{race.countryCode ? ` [${race.countryCode}]` : ""}</dd></div>
        </dl>
        <div className="mb-5 mt-5 flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white/85">{dayFormat.format(start)}</p>
            {race.lengthKm || race.lapCount ? <p className="text-sm text-white/85">{[race.lengthKm ? `${race.lengthKm.toLocaleString("de-DE")} km` : null, race.lapCount ? `${race.lapCount} Runden` : null].filter(Boolean).join(" · ")}</p> : null}
            {race.status === "COMPLETED" || race.status === "CANCELLED" ? null : (
              <p className="mt-3 inline-flex whitespace-nowrap rounded-full bg-black/35 px-3 py-1.5 text-[13px] font-extrabold text-white sm:text-sm">Start in&#160;<Countdown target={race.scheduledAt} /></p>
            )}
          </div>
          {race.layoutUrl ? <TrackLayout url={race.layoutUrl} className="h-28 w-28 shrink-0 min-[400px]:h-36 min-[400px]:w-36 lg:hidden" /> : null}
        </div>
        {action === null ? null : <Link href={action?.href ?? `/calendar/${race.id}`} className="mt-auto flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-white/25 bg-black/35 px-6 text-base font-semibold text-white backdrop-blur-sm transition hover:bg-black/50 sm:mt-8 sm:w-auto sm:self-start">
          <Play size={14} fill="currentColor" aria-hidden="true" /> {action?.label ?? "Rennwochenende ansehen"}
        </Link>}
      </div>
    </section>
  );
}
