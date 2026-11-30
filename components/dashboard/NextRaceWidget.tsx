import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Clock3,
  EyeOff,
  MapPin,
} from "lucide-react";
import type { DashboardData } from "@/lib/dashboard/types";
import RaceHeroMedia from "@/components/races/RaceHeroMedia";
import CountryFlag from "@/components/ui/CountryFlag";
import Countdown from "./Countdown";

export default function NextRaceWidget({
  race,
  league,
}: {
  race: DashboardData["nextRace"];
  league: string | null;
}) {
  if (!race) {
    return (
      <section className="race-hero relative overflow-hidden rounded-[var(--radius-card)] border p-5 sm:p-8 lg:p-10">
        <p className="eyebrow">Nächstes Rennen</p>
        <h2 className="mt-3 text-3xl font-bold text-white">
          Kein Renntermin geplant
        </h2>
        <p className="mt-3 max-w-xl text-slate-400">
          Sobald ein Rennen terminiert ist, erscheinen Countdown und alle
          wichtigen Renninformationen hier.
        </p>
        <Link href="/calendar" className="wizard-primary-button mt-6 w-full sm:w-auto">
          Kalender öffnen
        </Link>
      </section>
    );
  }

  return (
    <section className="race-hero relative isolate overflow-hidden rounded-[var(--radius-card)] border shadow-[var(--shadow-card)] lg:min-h-[25rem]">
      {race.hero ? <RaceHeroMedia hero={race.hero} priority /> : null}
      <div
        aria-hidden="true"
        className={`absolute inset-0 z-[1] ${race.hero ? "bg-[linear-gradient(90deg,rgba(7,7,9,.94)_0%,rgba(7,7,9,.78)_48%,rgba(7,7,9,.34)_100%),linear-gradient(0deg,rgba(7,7,9,.72),transparent_55%)]" : "bg-[radial-gradient(circle_at_18%_12%,color-mix(in_srgb,var(--color-primary)_38%,transparent),transparent_33%),linear-gradient(115deg,transparent_0_70%,rgba(255,255,255,0.035)_70%_71%,transparent_71%_100%)]"}`}
      />
      <div
        aria-hidden="true"
        className="absolute right-[-3rem] top-[-3rem] z-[2] select-none text-[13rem] font-black italic leading-none text-white/[0.05] sm:text-[18rem]"
      >
        {String(race.round).padStart(2, "0")}
      </div>

      <div className="grid gap-6 p-5 sm:gap-8 sm:p-8 lg:min-h-[25rem] lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end lg:p-10">
        <div className="relative z-10 flex min-w-0 flex-col justify-between self-stretch">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-sm bg-[var(--color-primary)] px-2.5 py-1 text-xs font-black uppercase tracking-[0.12em] text-white">
                Runde {race.round}
              </span>
              {league ? (
                <span className="rounded-sm border border-slate-600/70 bg-black/30 px-2.5 py-1 text-xs font-semibold text-slate-300">
                  {league}
                </span>
              ) : null}
              {race.sprint ? (
                <span className="rounded-sm border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-200">
                  Sprint
                </span>
              ) : null}
              {race.mystery && !race.revealed ? (
                <span className="rounded-sm border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
                  <EyeOff className="mr-1 inline" size={13} />
                  Mystery Track
                </span>
              ) : null}
            </div>
            <p className="eyebrow mt-7 !text-white">
              Next up
            </p>
            <h2 className="mt-2 max-w-4xl break-words text-3xl font-black uppercase leading-[0.95] tracking-[-0.01em] text-white sm:text-4xl lg:text-6xl">
              {race.name}
            </h2>
            <p className="mt-4 flex items-center gap-2 text-sm text-slate-200 sm:text-base">
              <MapPin size={18} className="text-blue-300" />
              {race.countryCode ? <CountryFlag countryCode={race.countryCode} size="sm" /> : null}
              {race.circuit}
            </p>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href={`/calendar/${race.id}`} className="wizard-primary-button w-full sm:w-auto">
              Rennwochenende öffnen
              <ArrowRight size={17} />
            </Link>
            <Link href="/calendar" className="wizard-secondary-button w-full sm:w-auto">
              Gesamten Kalender ansehen
            </Link>
          </div>
        </div>

        <aside className="relative z-10 overflow-hidden rounded-[var(--radius-card)] border border-white/10 bg-black/45 p-5 backdrop-blur-md sm:p-6">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[var(--color-primary)]" />
          <p className="text-[0.66rem] font-bold uppercase tracking-[0.2em] text-slate-400">
            Start in
          </p>
          <div className="mt-2 text-3xl font-black tabular-nums text-white">
            <Countdown target={race.scheduledAt} />
          </div>
          <div className="mt-5 space-y-3 border-t border-white/10 pt-5 text-sm text-slate-300">
            <p className="flex items-center gap-2">
              <CalendarDays size={17} className="text-blue-300" />
              {new Intl.DateTimeFormat("de-DE", {
                dateStyle: "full",
                timeZone: race.timezone,
              }).format(new Date(race.scheduledAt))}
            </p>
            <p className="flex items-center gap-2">
              <Clock3 size={17} className="text-blue-300" />
              {new Intl.DateTimeFormat("de-DE", {
                timeStyle: "short",
                timeZone: race.timezone,
              }).format(new Date(race.scheduledAt))}{" "}
              · {race.timezone}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
