import Link from "next/link";
import { getImageProps } from "next/image";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import RaceHeroCard from "./RaceHeroCard";
import TrackLayout from "./TrackLayout";
import { leagueChipStyle } from "./LeagueBadge";
import type { RemakeLeague, RemakeRace } from "@/lib/remake/races";

const dateFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const statusLabel: Record<RemakeRace["status"], string> = { SCHEDULED: "Geplant", IN_PROGRESS: "Läuft", COMPLETED: "Gefahren", CANCELLED: "Abgesagt" };

function Thumb({ race }: { race: RemakeRace }) {
  if (race.hero) {
    const { props } = getImageProps({ src: race.hero.mobileUrl, alt: "", width: 240, height: 180, quality: 70, sizes: "120px" });
    return (
      // eslint-disable-next-line @next/next/no-img-element -- getImageProps gives an optimised src
      <img {...props} alt="" loading="lazy" className="h-full w-full object-cover" />
    );
  }
  if (race.layoutUrl) return <TrackLayout url={race.layoutUrl} className="h-full w-full p-3" />;
  return <span className="grid h-full w-full place-items-center text-3xl font-black text-white/30">{race.revealed ? race.round : "?"}</span>;
}

/** Remake calendar: league switch, the next race as a poster, every round as a picture card. */
export default function RemakeCalendar({ leagues, league, seasonName, races, next }: { leagues: RemakeLeague[]; league: RemakeLeague | null; seasonName: string | null; races: RemakeRace[]; next: RemakeRace | null }) {
  return (
    <div className="remake-page space-y-5">
      <header>
        <h1 className="text-[2.6rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">Kalender</h1>
        <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{[seasonName, league?.name].filter(Boolean).join(" · ") || "Alle Rennen der Saison"}</p>
        <nav aria-label="Liga" className="scroll-strip -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
          {leagues.map((item) => (
            <Link
              key={item.id}
              href={`/calendar?leagueId=${item.id}`}
              aria-current={item.id === league?.id ? "page" : undefined}
              className="inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-black transition hover:brightness-110"
              style={leagueChipStyle(item.code, item.id === league?.id, item.color)}
            >
              {item.code}
            </Link>
          ))}
        </nav>
      </header>

      {next ? <RaceHeroCard race={next} label="Als Nächstes" totalRounds={races.length} leagueCode={league?.code ?? null} priority /> : null}

      <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {races.map((race) => {
          const past = race.status === "COMPLETED";
          return (
            <li key={race.id}>
              <Link href={`/calendar/${race.id}`} className={`flex min-h-[6.5rem] gap-3 overflow-hidden rounded-[1.25rem] border border-[var(--color-border)] bg-[var(--color-card)] p-2.5 transition hover:border-slate-500 ${race.status === "CANCELLED" ? "opacity-55" : ""} ${race.id === next?.id ? "ring-2 ring-[#1460FF]" : ""}`}>
                <span className="relative h-[5.25rem] w-28 shrink-0 overflow-hidden rounded-xl bg-[#0B0B0C]">
                  <Thumb race={race} />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-extrabold text-white">R{race.round}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col justify-center">
                  <span className="truncate text-[17px] font-extrabold leading-tight">{race.name}</span>
                  <span className="truncate text-[13px] text-[var(--color-text-muted)]">{race.circuit ?? (race.revealed ? "" : "Strecke wird noch enthüllt")}{race.countryCode ? ` · ${race.countryCode}` : ""}</span>
                  <span className="mt-1.5 flex items-center gap-2 text-[13px]">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${past ? "bg-white/10 text-white" : race.status === "CANCELLED" ? "bg-red-500/15 text-red-200" : "bg-[#1460FF]/20 text-[#9CC2FF]"}`}>{statusLabel[race.status]}</span>
                    <span className="truncate text-[var(--color-text-muted)]">{dateFormat.format(new Date(race.scheduledAt))}</span>
                  </span>
                </span>
                {race.winner ? (
                  <span className="hidden shrink-0 flex-col items-center justify-center gap-1 pr-1 text-center min-[400px]:flex">
                    <span className="flex rounded-full border-2" style={{ borderColor: race.winner.teamColor ?? "#fff" }}><DriverAvatar imageUrl={race.winner.imageUrl} name={race.winner.name} size="sm" /></span>
                    <span className="max-w-[4.5rem] truncate text-[11px] font-semibold">{race.winner.name}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
