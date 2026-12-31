import Link from "next/link";
import { getImageProps } from "next/image";
import { Trophy } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import type { RemakeResultEvent } from "@/lib/remake/results";
import TrackLayout from "./TrackLayout";
import LeagueBadge from "./LeagueBadge";
import { paintColor, podiumColor, teamWash } from "@/lib/design/team-paint";

function Cover({ event }: { event: RemakeResultEvent }) {
  if (event.hero) {
    const { props } = getImageProps({ src: event.hero.mobileUrl, alt: "", width: 720, height: 300, quality: 70, sizes: "(max-width: 767px) 100vw, 50vw" });
    return (
      // eslint-disable-next-line @next/next/no-img-element -- getImageProps gives an optimised src
      <img {...props} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
    );
  }
  return null;
}

/** Results in the remake: every published race weekend as a poster card with the winner of each league. */
export default function RemakeResults({ events }: { events: RemakeResultEvent[] }) {
  return (
    <div className="remake-page space-y-5">
      <header>
        <h1 className="text-[2.6rem] font-extrabold leading-none tracking-[-0.04em] sm:text-5xl">Ergebnisse</h1>
        <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">Alle veröffentlichten Rennen, neueste zuerst</p>
      </header>
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {events.map((event) => (
          <li key={event.raceId} className="overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)]">
            <div className="remake-hero relative h-40 overflow-hidden sm:h-44">
              <Cover event={event} />
              {event.hero ? <div className="remake-hero-overlay absolute inset-0" /> : null}
              {event.layoutUrl ? <TrackLayout url={event.layoutUrl} className="absolute bottom-3 right-4 top-3 w-28 sm:w-32" /> : null}
              <div className="relative flex h-full flex-col justify-end p-4 text-white">
                <p className="text-xs font-semibold text-white/80">R{event.round} · {event.seasonName} · {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: event.timezone }).format(new Date(event.scheduledAt))}</p>
                <h2 className="mt-0.5 line-clamp-2 max-w-[calc(100%-6.5rem)] text-2xl font-extrabold leading-[1.05] tracking-[-0.03em]">{event.name}</h2>
                <p className="max-w-[calc(100%-7rem)] truncate text-sm text-white/80">{event.circuit ?? "Strecke nicht verraten"}{event.countryCode ? ` · ${event.countryCode}` : ""}</p>
              </div>
            </div>
            <ul className="divide-y divide-[var(--color-border)]">
              {event.leagues.map((league) => (
                <li key={league.id}>
                  <Link
                    href={`/results/${event.raceId}?leagueId=${league.id}`}
                    className="flex min-h-14 items-center gap-3 px-4 py-2 transition hover:brightness-125"
                    // The winner's team colour runs in from the left.
                    style={league.winner ? { background: teamWash(paintColor(league.winner.teamColor), 22) } : undefined}
                  >
                    <LeagueBadge code={league.code} />
                    {league.winner ? (
                      <>
                        <span className="flex shrink-0 rounded-full p-[2px]" style={{ background: paintColor(league.winner.teamColor, "#FFFFFF") }}>
                          <DriverAvatar imageUrl={league.winner.imageUrl} name={league.winner.name} size="xs" className="!border-[var(--color-card)]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{league.winner.name}</span>
                          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-black text-[#0B0B0C]" style={{ background: podiumColor(1) ?? undefined }}><Trophy size={10} aria-hidden="true" />Sieger</span>
                        </span>
                      </>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-sm text-[var(--color-text-muted)]">{league.name} – Wertung ansehen</span>
                    )}
                    <span aria-hidden="true" className="text-[var(--color-text-muted)]">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
