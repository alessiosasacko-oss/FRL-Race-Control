import Link from "next/link";
import { ChevronRight, Swords } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import H2HBars, { h2hRows } from "@/components/h2h/H2HBars";
import RaceHeroCard from "./RaceHeroCard";
import type { DashboardData } from "@/lib/dashboard/types";
import { duelColors } from "@/lib/h2h/duel-colors";
import type { H2HData } from "@/lib/h2h/queries";
import type { RemakeRace } from "@/lib/remake/races";
import type { RemakeStandingRow } from "@/lib/remake/standings";
import type { LiveSummary } from "@/lib/twitch/live-queries";

const pts = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const color = (value: string | null | undefined, fallback = "#6B7280") => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

type Props = {
  data: DashboardData;
  next: RemakeRace | null;
  last: RemakeRace | null;
  totalRounds: number;
  top: RemakeStandingRow[];
  h2h: H2HData | null;
  live: LiveSummary | null;
};

/** Remake start page: race poster first, then you, the standings, your last race, your rival and who is live. */
export default function RemakeStart({ data, next, last, totalRounds, top, h2h, live }: Props) {
  const driver = data.identity.driver;
  const standing = data.championship.driver;
  const league = driver?.league?.code ?? null;
  const firstName = data.identity.displayName.split(/\s+/)[0] || data.identity.displayName;
  const myLast = h2h?.a.lastRace ?? null;
  const poster = next ?? last;
  const duel = duelColors(h2h?.a.team?.color, h2h?.b.team?.color);
  const ownColor = color(driver?.team?.color, "#1460FF");

  return (
    <div className="remake-page space-y-4 sm:space-y-5">
      {poster ? (
        <RaceHeroCard race={poster} label={next ? `Nächstes Rennen` : "Letztes Rennen"} totalRounds={totalRounds} leagueCode={league} priority />
      ) : (
        <section className="remake-bleed remake-hero px-5 pb-8 pt-8 sm:rounded-[1.75rem] sm:px-8">
          <h2 className="text-4xl font-extrabold tracking-[-0.04em] text-white">Noch kein Rennen geplant</h2>
          <Link href="/calendar" className="mt-5 inline-flex min-h-12 items-center rounded-full bg-black/35 px-6 font-semibold text-white">Zum Kalender</Link>
        </section>
      )}

      <section aria-label="Deine Saison" className="relative overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        {driver ? (
          // Soft wash in the team colour from the right edge, behind the driver picture.
          <span aria-hidden="true" className="absolute inset-y-0 right-0 w-[85%] sm:w-[60%]" style={{ background: `radial-gradient(120% 150% at 100% 50%, ${color(driver.team?.color, "#1460FF")} 0%, ${color(driver.team?.color, "#1460FF")}b3 28%, ${color(driver.team?.color, "#1460FF")}40 58%, transparent 82%)` }} />
        ) : null}
        {driver ? (
          <span className="absolute right-5 top-1/2 -translate-y-1/2 flex rounded-full border-[3px] border-white/90 shadow-[0_10px_30px_rgb(0_0_0/0.5)]">
            <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="lg" className="!size-20 sm:!size-24" />
          </span>
        ) : null}
        <div className="relative max-w-[calc(100%-7.5rem)]">
          <h1 className="text-3xl font-extrabold leading-none tracking-[-0.035em] sm:text-4xl">Hallo {firstName}</h1>
          <p className="mt-1.5 truncate text-sm text-[var(--color-text-muted)]">{[league, driver?.team?.name, driver ? `#${driver.number}` : null].filter(Boolean).join(" · ") || "FRL Race Control"}</p>
          {standing ? (
            <dl className="mt-4 flex gap-5">
              <div><dt className="text-xs text-[var(--color-text-muted)]">WM</dt><dd className="m-0 text-2xl font-extrabold">P{standing.position}</dd></div>
              <div><dt className="text-xs text-[var(--color-text-muted)]">Punkte</dt><dd className="m-0 text-2xl font-extrabold">{pts(standing.points)}</dd></div>
              <div><dt className="text-xs text-[var(--color-text-muted)]">Siege</dt><dd className="m-0 text-2xl font-extrabold">{standing.wins}</dd></div>
            </dl>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {top.length ? (
          <section aria-labelledby="remake-top" className="rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] p-5">
            <div className="flex items-center justify-between">
              <h2 id="remake-top" className="text-xl font-extrabold">WM-Stand{league ? ` ${league}` : ""}</h2>
              <Link href="/championship" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--color-text-muted)] hover:text-white">Alle <ChevronRight size={15} aria-hidden="true" /></Link>
            </div>
            <ol className="mt-2 space-y-1.5">
              {top.map((row) => (
                <li key={row.driver.id}>
                  <Link
                    href={`/drivers/${row.driver.id}`}
                    className={`relative flex min-h-14 items-center gap-3 overflow-hidden rounded-2xl px-2 py-1.5 ${row.driver.id === driver?.id ? "ring-1 ring-white/25" : ""}`}
                    // Each row is washed in its team colour from the left.
                    style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${color(row.driver.teamColor)} ${row.driver.id === driver?.id ? 42 : 28}%, transparent) 0%, color-mix(in srgb, ${color(row.driver.teamColor)} 8%, transparent) 55%, transparent 100%)` }}
                  >
                    <span aria-hidden="true" className="h-9 w-[5px] -skew-x-12 rounded-sm" style={{ background: color(row.driver.teamColor) }} />
                    <span className="w-5 text-lg font-extrabold italic">{row.position}</span>
                    <span className="flex shrink-0 rounded-full p-[2px]" style={{ background: color(row.driver.teamColor) }}>
                      <DriverAvatar imageUrl={row.driver.imageUrl} name={row.driver.name} size="sm" className="!border-[var(--color-card)]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{row.driver.name}</span>
                      <span className="block truncate text-xs text-[var(--color-text-muted)]">{row.driver.teamName ?? "Ohne Team"}</span>
                    </span>
                    <span className="shrink-0 font-extrabold">{pts(row.points)} <span className="pkt-badge ml-0.5 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-black text-[#0A2A9E]">PKT</span></span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <div className="grid min-w-0 grid-cols-2 gap-4">
          <Link href={last ? `/calendar/${last.id}` : "/calendar"} className="relative isolate block min-h-[9rem] overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `radial-gradient(130% 120% at 100% 100%, color-mix(in srgb, ${ownColor} 55%, transparent) 0%, color-mix(in srgb, ${ownColor} 18%, transparent) 45%, transparent 75%)` }} />
            <span className="block truncate text-xs text-[var(--color-text-muted)]">Dein letztes Rennen{myLast ? ` · ${myLast.raceName}` : ""}</span>
            <span className="mt-2 block text-[2.6rem] font-extrabold leading-none tracking-[-0.04em]">{myLast ? (myLast.status === "FINISHED" && myLast.position ? `P${myLast.position}` : myLast.status) : "–"}</span>
            <span className="mt-2 block text-sm font-bold">{myLast ? `+${pts(myLast.points)} Punkte` : "Noch kein Ergebnis"}</span>
            {last?.winner ? <span className="mt-1 block truncate text-xs text-[var(--color-text-muted)]">Sieger: {last.winner.name}</span> : null}
          </Link>
          <Link href={h2h ? `/vergleich?a=${h2h.a.id}&b=${h2h.b.id}` : "/vergleich"} className="relative isolate block min-h-[9rem] overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            {h2h ? (
              <>
                {/* Mini duel poster: both team colours meet in a slanted seam. */}
                <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-70 [clip-path:polygon(0_0,62%_0,38%_100%,0_100%)]" style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${duel.a} 70%, transparent), transparent 85%)` }} />
                <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-70 [clip-path:polygon(62%_0,100%_0,100%_100%,38%_100%)]" style={{ background: `linear-gradient(200deg, color-mix(in srgb, ${duel.b} 70%, transparent), transparent 85%)` }} />
                <svg aria-hidden="true" className="absolute inset-0 -z-10 size-full" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="62" y1="0" x2="38" y2="100" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.7" /></svg>
              </>
            ) : null}
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]"><Swords size={13} aria-hidden="true" /> Head-to-Head</span>
            {h2h ? (
              <>
                <span className="mt-2 flex items-center gap-1.5">
                  <span className="flex rounded-full p-[2px]" style={{ background: duel.a }}><DriverAvatar imageUrl={h2h.a.imageUrl} name={h2h.a.name} size="sm" className="!size-9 !border-[var(--color-card)]" /></span>
                  <span className="text-[11px] font-black italic">VS</span>
                  <span className="flex rounded-full p-[2px]" style={{ background: duel.b }}><DriverAvatar imageUrl={h2h.b.imageUrl} name={h2h.b.name} size="sm" className="!size-9 !border-[var(--color-card)]" /></span>
                </span>
                <span className="mt-2 block truncate text-sm font-semibold">{h2h.b.name}</span>
                <span className="block text-2xl font-extrabold tracking-[-0.02em]">
                  <span className={h2h.race.a >= h2h.race.b ? "" : "opacity-60"}>{h2h.race.a}</span>
                  <span className="px-1 opacity-50">:</span>
                  <span className={h2h.race.b >= h2h.race.a ? "" : "opacity-60"}>{h2h.race.b}</span>
                </span>
              </>
            ) : (
              <span className="mt-3 block text-sm font-semibold">Fahrer zum Vergleichen wählen</span>
            )}
          </Link>
          {h2h ? (
            <div className="col-span-2 rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
              <H2HBars rows={h2hRows(h2h.a.stats, h2h.b.stats, h2h.race, h2h.quali, true)} colorA={duel.a} colorB={duel.b} />
            </div>
          ) : null}
        </div>
      </div>

      {live && live.liveCount > 0 ? (
        <Link href="/live" className="flex min-h-14 items-center gap-3 rounded-[1.5rem] border border-[var(--color-border)] bg-[var(--color-card)] px-5">
          <span aria-hidden="true" className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" /><span className="relative inline-flex size-2.5 rounded-full bg-red-500" /></span>
          <span className="min-w-0 flex-1 truncate text-sm"><b>{live.names.slice(0, 2).join(" und ")}</b>{live.liveCount > 2 ? ` und ${live.liveCount - 2} weitere` : ""} {live.liveCount === 1 ? "streamt" : "streamen"} gerade</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}
