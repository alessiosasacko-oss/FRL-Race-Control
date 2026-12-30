import type { CSSProperties } from "react";
import Link from "next/link";
import { getImageProps } from "next/image";
import { Check } from "lucide-react";
import RaceHeroCard from "./RaceHeroCard";
import TrackLayout from "./TrackLayout";
import { countryFlagPath } from "@/lib/countries";
import { formatRaceWeek, posterRound, type RaceWeek } from "@/lib/remake/race-week";
import type { RemakeLeague, RemakeRace } from "@/lib/remake/races";

const POSTER_WASH =
  "linear-gradient(160deg, rgb(3 19 92 / 0.94) 0%, rgb(10 63 214 / 0.8) 42%, rgb(20 96 255 / 0.62) 68%, rgb(2 10 46 / 0.96) 100%)";

function FlagDisc({ race }: { race: RemakeRace }) {
  const flag = race.revealed ? countryFlagPath(race.countryCode) : null;
  return (
    <span className="relative size-12 shrink-0 overflow-hidden rounded-full bg-[#9A9AA3] shadow-[0_6px_18px_rgb(0_0_0/0.45)] ring-2 ring-white/85 sm:size-16">
      {flag ? (
        // eslint-disable-next-line @next/next/no-img-element -- local SVG flag, cropped into the disc
        <img src={flag} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center text-2xl font-black italic text-white sm:text-3xl">?</span>
      )}
    </span>
  );
}

function PosterRow({ race, position, week, isNext }: { race: RemakeRace; position: number; week: RaceWeek | undefined; isNext: boolean }) {
  const done = race.status === "COMPLETED";
  const cancelled = race.status === "CANCELLED";
  const place = race.revealed ? race.circuit || race.name : "Mystery Track";
  const tags = [race.sprint ? "Sprint" : null, race.doublePoints ? "Doppelte Punkte" : null].filter(Boolean);
  return (
    <li>
      <Link
        href={`/calendar/${race.id}`}
        aria-label={`Runde ${position}: ${race.revealed ? race.name : "Mystery Track"}`}
        className={`flex min-h-[5.5rem] items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-white/10 sm:min-h-[6.5rem] sm:gap-4 sm:px-3 ${isNext ? "bg-white/10 ring-2 ring-white/80" : ""} ${done || cancelled ? "opacity-60 hover:opacity-100" : ""}`}
      >
        <FlagDisc race={race} />
        <span className="min-w-0 flex-1 text-center">
          <span className="block text-[11px] font-extrabold tabular-nums tracking-[0.08em] text-white/85 sm:text-xs">
            {week ? formatRaceWeek(week) : ""}
            {isNext ? <span className="ml-1.5 rounded-full bg-white px-1.5 py-px text-[10px] font-black tracking-normal text-[#0628a8]">Als Nächstes</span> : null}
          </span>
          <span aria-hidden="true" className={`block text-[2.15rem] font-black italic leading-[0.95] tracking-[-0.02em] text-white [text-shadow:0_2px_14px_rgb(0_40_255/0.65)] sm:text-[2.75rem] ${cancelled ? "line-through decoration-2" : ""}`}>
            {posterRound(position)}
          </span>
          <span className="mt-0.5 block truncate text-[12px] font-bold text-white sm:text-[13px]">{place}</span>
          {tags.length || done || cancelled ? (
            <span className="mt-0.5 flex items-center justify-center gap-1 text-[11px] font-semibold text-white/75">
              {done ? <Check size={12} aria-hidden="true" /> : null}
              {[done ? "Gefahren" : null, cancelled ? "Abgesagt" : null, ...tags].filter(Boolean).map((tag) => `(${tag})`).join(" ")}
            </span>
          ) : null}
        </span>
        <span className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden min-[400px]:w-24 sm:h-20 sm:w-32">
          {race.layoutUrl ? (
            <TrackLayout url={race.layoutUrl} className="h-full w-full" />
          ) : (
            <span aria-hidden="true" className="text-4xl font-black italic text-white/90 sm:text-5xl">?</span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** One calendar for all leagues, laid out like the FRL season graphic: flag disc, week, round, circuit and layout per round. */
export default function RemakeCalendar({
  seasonName,
  ownLeague,
  races,
  weeks,
  next,
}: {
  seasonName: string | null;
  ownLeague: RemakeLeague | null;
  races: RemakeRace[];
  weeks: Record<number, RaceWeek>;
  next: RemakeRace | null;
}) {
  const backdrop = next?.hero ?? races.find((race) => race.hero)?.hero ?? null;
  const backdropProps = backdrop ? getImageProps({ src: backdrop.desktopUrl, alt: "", width: 1600, height: 900, quality: 60, sizes: "100vw" }).props : null;
  const rows = Math.max(1, Math.ceil(races.length / 2));
  return (
    <div className="remake-page space-y-5">
      <header>
        <h1 className="text-[2.6rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">Kalender</h1>
        <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">
          {[seasonName, "ein Kalender für alle Ligen"].filter(Boolean).join(" · ")}
        </p>
      </header>

      {next ? <RaceHeroCard race={next} label="Als Nächstes" leagueCode={ownLeague?.code ?? null} priority /> : null}

      <section aria-label="Rennkalender" className="keep-dark remake-bleed relative isolate overflow-hidden bg-[#03135c] sm:rounded-[1.75rem]">
        {backdropProps ? (
          // eslint-disable-next-line @next/next/no-img-element -- getImageProps gives an optimised src
          <img {...backdropProps} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45" />
        ) : null}
        <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: POSTER_WASH }} />
        <div className="px-3 pb-7 pt-7 sm:px-8 sm:pt-9 lg:px-10">
          <h2 className="text-center text-[1.65rem] font-black uppercase italic leading-none tracking-[-0.01em] text-white [text-shadow:0_3px_20px_rgb(0_40_255/0.7)] min-[400px]:text-[1.9rem] sm:text-5xl lg:text-6xl">
            {seasonName ? `${seasonName} ` : ""}Rennkalender
          </h2>
          {races.length ? (
            <ol
              className="mt-6 grid grid-cols-1 gap-1.5 sm:mt-8 lg:grid-flow-col lg:grid-cols-2 lg:gap-x-10 lg:[grid-template-rows:repeat(var(--rows),auto)]"
              style={{ "--rows": rows } as CSSProperties}
            >
              {races.map((race, index) => (
                <PosterRow key={race.id} race={race} position={index + 1} week={weeks[race.id]} isNext={race.id === next?.id} />
              ))}
            </ol>
          ) : (
            <p className="mt-8 text-center text-sm font-semibold text-white/80">Für diese Saison sind noch keine Rennen eingetragen.</p>
          )}
          {races.length ? <p aria-hidden="true" className="mt-7 text-center text-2xl font-black uppercase italic tracking-[0.12em] text-white/90 sm:text-3xl">— Ende —</p> : null}
        </div>
      </section>
    </div>
  );
}
