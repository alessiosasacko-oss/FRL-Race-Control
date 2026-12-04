"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RotateCcw, X } from "lucide-react";
import CountryFlag from "@/components/ui/CountryFlag";
import type { DriverWrapped, WrappedRace } from "@/lib/wrapped/compute";

type WrappedStoryProps = {
  data: DriverWrapped;
  seasonName: string;
  /** Staff preview of a season that is not published yet. */
  preview: boolean;
  closeHref: string;
};

type Card = { key: string; tone: "team" | "dark" | "ink"; body: ReactNode };

const number = (value: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-sm font-bold text-white/70">{children}</p>;
}

function Big({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={`wrapped-big font-black italic leading-[0.88] tracking-[-0.04em] text-white [overflow-wrap:break-word] ${className}`}>{children}</p>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <p className="mt-4 max-w-[22rem] text-lg font-semibold leading-snug text-white/85">{children}</p>;
}

/** Finishing position per round – lower is better, so P1 sits at the top. */
function SeasonCurve({ races }: { races: WrappedRace[] }) {
  const finished = races.filter((race) => race.position !== null && race.status === "FIN");
  const worst = Math.max(10, ...finished.map((race) => race.position as number));
  const width = 300;
  const height = 170;
  const x = (index: number) => (races.length <= 1 ? width / 2 : 12 + (index * (width - 24)) / (races.length - 1));
  const y = (position: number) => 14 + ((position - 1) * (height - 28)) / Math.max(1, worst - 1);
  const points = races
    .map((race, index) => (race.position !== null && race.status === "FIN" ? `${x(index)},${y(race.position)}` : null))
    .filter(Boolean)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-6 w-full max-w-[22rem]" role="img" aria-label="Platzierungen Rennen für Rennen">
      {[1, Math.ceil(worst / 2), worst].map((position) => (
        <g key={position}>
          <line x1="0" x2={width} y1={y(position)} y2={y(position)} stroke="rgba(255,255,255,0.15)" strokeDasharray="3 5" />
          <text x={width} y={y(position) - 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.55)" fontWeight="700">
            P{position}
          </text>
        </g>
      ))}
      <polyline points={points} fill="none" stroke="white" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {races.map((race, index) =>
        race.position !== null && race.status === "FIN" ? (
          <circle key={index} cx={x(index)} cy={y(race.position)} r={race.position <= 3 ? 6 : 4} fill={race.position === 1 ? "#facc15" : "white"} />
        ) : (
          <text key={index} x={x(index)} y={height - 2} textAnchor="middle" fontSize="10" fontWeight="800" fill="rgba(255,255,255,0.7)">
            {race.status}
          </text>
        ),
      )}
    </svg>
  );
}

function buildCards(data: DriverWrapped, seasonName: string): Card[] {
  const cards: Card[] = [];
  const firstName = data.driverName.split(/\s+/)[0];

  cards.push({
    key: "intro",
    tone: "team",
    body: (
      <>
        <Kicker>FRL Wrapped</Kicker>
        <Big className="mt-3 text-[clamp(3rem,14vw,5.25rem)]">{seasonName}</Big>
        <Line>
          {firstName}, das war deine Saison im {data.team.name} – {data.league}.
        </Line>
        <p className="mt-10 text-sm font-semibold text-white/60">Tippe, um weiterzumachen</p>
      </>
    ),
  });

  cards.push({
    key: "races",
    tone: "dark",
    body: (
      <>
        <Kicker>Du bist</Kicker>
        <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.races}</Big>
        <p className="text-2xl font-black italic text-white">Rennen gefahren</p>
        <Line>
          {data.sprints > 0 ? `Dazu ${data.sprints} ${data.sprints === 1 ? "Sprint" : "Sprints"}. ` : ""}
          Ausbeute: <span className="text-white">{number(data.points)} Punkte</span>.
        </Line>
      </>
    ),
  });

  if (data.standing) {
    cards.push({
      key: "standing",
      tone: "team",
      body: (
        <>
          <Kicker>Am Ende der Saison</Kicker>
          <Big className="mt-2 text-[clamp(6rem,40vw,12rem)]">P{data.standing.position}</Big>
          <p className="text-2xl font-black italic text-white">in der {data.league}-Fahrer-WM</p>
          {data.betterThanPercent !== null ? (
            <div className="mt-6 max-w-[22rem]">
              <div className="h-3 overflow-hidden rounded-full bg-black/30">
                <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(4, data.betterThanPercent)}%` }} />
              </div>
              <p className="mt-2 text-lg font-semibold text-white/85">
                Vor {data.betterThanPercent} % des Feldes.
              </p>
            </div>
          ) : null}
        </>
      ),
    });
  }

  cards.push({
    key: "highlights",
    tone: "ink",
    body: (
      <>
        <Kicker>Deine Highlights</Kicker>
        <dl className="mt-6 grid max-w-[22rem] grid-cols-2 gap-x-6 gap-y-7">
          {[
            ["Siege", data.wins],
            ["Podien", data.podiums],
            ["Poles", data.poles],
            ["Schnellste Runden", data.fastestLaps],
          ].map(([label, value]) => (
            <div key={label as string}>
              <dd className="wrapped-big text-[clamp(3.5rem,17vw,5rem)] font-black italic leading-none text-white">{value}</dd>
              <dt className="mt-1 text-sm font-bold text-white/70">{label}</dt>
            </div>
          ))}
        </dl>
        <Line>
          {data.pointsFinishes > 0 ? `${data.pointsFinishes} Mal in den Punkten` : "Noch ohne Punkteplatzierung"}
          {data.dnfs > 0 ? `, ${data.dnfs} ${data.dnfs === 1 ? "Ausfall" : "Ausfälle"}` : ", kein einziger Ausfall"}.
        </Line>
      </>
    ),
  });

  if (data.bestResult) {
    cards.push({
      key: "best",
      tone: "team",
      body: (
        <>
          <Kicker>Dein bestes Rennen</Kicker>
          <Big className="mt-2 text-[clamp(6rem,40vw,12rem)]">P{data.bestResult.position}</Big>
          <p className="mt-2 flex items-center gap-3 text-2xl font-black italic text-white">
            {data.bestResult.countryCode ? <CountryFlag countryCode={data.bestResult.countryCode} size="lg" /> : null}
            {data.bestResult.raceName}
          </p>
          <Line>{data.bestResult.position === 1 ? "Ganz oben auf dem Podium." : data.bestResult.position <= 3 ? "Ab aufs Podium." : "Dein stärkster Auftritt der Saison."}</Line>
        </>
      ),
    });
  }

  if (data.biggestClimb) {
    cards.push({
      key: "climb",
      tone: "dark",
      body: (
        <>
          <Kicker>Deine größte Aufholjagd</Kicker>
          <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">+{data.biggestClimb.gained}</Big>
          <p className="text-2xl font-black italic text-white">Plätze in {data.biggestClimb.raceName}</p>
          <Line>
            Von P{data.biggestClimb.from} auf P{data.biggestClimb.to}.
            {data.positionsGained > 0 ? ` Über die Saison ${data.positionsGained} Plätze gutgemacht.` : ""}
          </Line>
        </>
      ),
    });
  }

  if (data.timeline.length >= 2) {
    cards.push({
      key: "curve",
      tone: "ink",
      body: (
        <>
          <Kicker>Deine Saison, Rennen für Rennen</Kicker>
          <SeasonCurve races={data.timeline} />
          {data.avgFinish !== null ? (
            <Line>
              Im Schnitt ins Ziel auf <span className="text-white">P{number(data.avgFinish)}</span>
              {data.avgQuali !== null ? <>, im Qualifying auf P{number(data.avgQuali)}</> : null}.
            </Line>
          ) : null}
        </>
      ),
    });
  }

  if (data.teammate) {
    const { raceAhead, raceBehind, qualiAhead, qualiBehind, name } = data.teammate;
    const verdict =
      raceAhead > raceBehind ? "Das Teamduell geht an dich." : raceAhead < raceBehind ? `Diesmal hatte ${name.split(/\s+/)[0]} die Nase vorn.` : "Unentschieden – ihr wart euch ebenbürtig.";
    cards.push({
      key: "teammate",
      tone: "team",
      body: (
        <>
          <Kicker>Teamduell gegen {name}</Kicker>
          <div className="mt-5 grid max-w-[22rem] grid-cols-2 gap-6">
            <div>
              <p className="wrapped-big text-[clamp(3.5rem,18vw,5.5rem)] font-black italic leading-none text-white">
                {raceAhead}:{raceBehind}
              </p>
              <p className="mt-1 text-sm font-bold text-white/70">Rennen</p>
            </div>
            <div>
              <p className="wrapped-big text-[clamp(3.5rem,18vw,5.5rem)] font-black italic leading-none text-white">
                {qualiAhead}:{qualiBehind}
              </p>
              <p className="mt-1 text-sm font-bold text-white/70">Qualifying</p>
            </div>
          </div>
          <Line>{verdict}</Line>
        </>
      ),
    });
  }

  if (data.rival) {
    cards.push({
      key: "rival",
      tone: "dark",
      body: (
        <>
          <Kicker>Dein Rivale</Kicker>
          <Big className="mt-3 text-[clamp(2rem,9vw,3.25rem)]">{data.rival.name}</Big>
          <Line>{data.rival.battles} Mal seid ihr direkt nebeneinander über die Ziellinie gefahren.</Line>
        </>
      ),
    });
  }

  cards.push({
    key: "penalties",
    tone: "ink",
    body:
      data.penalties.count === 0 ? (
        <>
          <Kicker>Strafen</Kicker>
          <Big className="mt-2 text-[clamp(3rem,13vw,4.75rem)]">Saubere Weste</Big>
          <Line>Keine einzige Strafe in der ganzen Saison. Hart, aber fair.</Line>
        </>
      ) : (
        <>
          <Kicker>Strafen</Kicker>
          <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.penalties.count}</Big>
          <p className="text-2xl font-black italic text-white">{data.penalties.count === 1 ? "Strafe" : "Strafen"}</p>
          <Line>
            {data.penalties.seconds > 0 ? `${data.penalties.seconds} Sekunden` : "Keine Zeitstrafen"}
            {data.penalties.licensePoints > 0 ? ` und ${data.penalties.licensePoints} Strafpunkte` : ""}. Nächste Saison sauberer?
          </Line>
        </>
      ),
  });

  cards.push({
    key: "persona",
    tone: "team",
    body: (
      <>
        <Kicker>Dein Fahrertyp</Kicker>
        <Big className="mt-3 text-[clamp(2.25rem,10vw,3.5rem)]">{data.persona.title}</Big>
        <Line>{data.persona.text}</Line>
      </>
    ),
  });

  return cards;
}

function SummaryCard({ data, seasonName, onRestart, closeHref }: { data: DriverWrapped; seasonName: string; onRestart: () => void; closeHref: string }) {
  const rows: Array<[string, string]> = [
    ["WM", data.standing ? `P${data.standing.position}` : "–"],
    ["Punkte", number(data.points)],
    ["Siege", String(data.wins)],
    ["Podien", String(data.podiums)],
    ["Poles", String(data.poles)],
    ["Bestes Rennen", data.bestResult ? `P${data.bestResult.position} ${data.bestResult.raceName}` : "–"],
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="wrapped-poster relative overflow-hidden rounded-3xl border border-white/15 p-6">
        <p className="text-xs font-bold text-white/70">FRL Wrapped · {seasonName}</p>
        <p className="mt-3 text-[clamp(2rem,10vw,2.75rem)] font-black italic leading-[0.95] tracking-[-0.03em] text-white">{data.driverName}</p>
        <p className="mt-1 text-sm font-semibold text-white/75">
          {data.team.name} · {data.league}
        </p>
        <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4">
          {rows.map(([label, value]) => (
            <div key={label} className={label === "Bestes Rennen" ? "col-span-2" : ""}>
              <dt className="text-xs font-bold text-white/60">{label}</dt>
              <dd className="truncate text-2xl font-black italic text-white">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-lg font-black italic text-white">{data.persona.title}</p>
      </div>
      <p className="mt-4 text-center text-sm font-semibold text-white/70">Screenshot machen und in der Gruppe teilen.</p>
      <div className="mt-auto flex gap-2 pt-6">
        <button
          type="button"
          onClick={onRestart}
          className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 text-sm font-bold text-white"
        >
          <RotateCcw size={17} />
          Nochmal
        </button>
        <Link href={closeHref} className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-white text-sm font-bold text-black">
          Fertig
        </Link>
      </div>
    </div>
  );
}

/** Story-style season recap: tap right/left (or swipe, or arrow keys) to move between cards. */
export default function WrappedStory({ data, seasonName, preview, closeHref }: WrappedStoryProps) {
  const cards = useMemo(() => buildCards(data, seasonName), [data, seasonName]);
  const total = cards.length + 1; // + summary
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);
  const isSummary = index === cards.length;

  const next = useCallback(() => setIndex((value) => Math.min(value + 1, total - 1)), [total]);
  const back = useCallback(() => setIndex((value) => Math.max(value - 1, 0)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " ") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [next, back]);

  const card = cards[index];
  const tone = isSummary ? "dark" : card.tone;
  const teamColor = data.team.color && /^#[0-9a-f]{6}$/i.test(data.team.color) ? data.team.color : "#2563eb";
  // Light team colours (yellow, white …) get darkened more so white text stays readable.
  const luminance = (() => {
    const [r, g, b] = [1, 3, 5].map((offset) => parseInt(teamColor.slice(offset, offset + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  })();
  const strength = luminance > 0.6 ? "45%" : luminance > 0.4 ? "65%" : "85%";

  return (
    <div
      lang="de"
      className="fixed inset-0 z-[90] flex items-stretch justify-center bg-black [overflow-wrap:normal] sm:items-center sm:p-6"
      style={{ "--wrapped-color": teamColor, "--wrapped-strength": strength } as React.CSSProperties}
    >
      <section
        aria-roledescription="Story"
        aria-label={`FRL Wrapped ${seasonName}`}
        className={`wrapped-card wrapped-tone-${tone} relative flex h-[100svh] w-full max-w-[28rem] flex-col overflow-hidden text-white sm:h-[min(100svh-3rem,52rem)] sm:rounded-[2rem]`}
        onTouchStart={(event) => {
          touchX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchX.current;
          const end = event.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start === null || end === undefined || Math.abs(end - start) < 40) return;
          if (end < start) next();
          else back();
        }}
      >
        <div className="relative z-20 px-4 pt-[max(0.9rem,env(safe-area-inset-top))]">
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: total }, (_, position) => (
              <span key={position} className={`h-1 flex-1 rounded-full ${position <= index ? "bg-white" : "bg-white/25"}`} />
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-white/75">
              {preview ? "Vorschau – nur für das Team sichtbar" : `FRL Wrapped · ${seasonName}`}
            </p>
            <Link href={closeHref} aria-label="Schließen" className="-mr-2 flex size-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
              <X size={20} />
            </Link>
          </div>
        </div>

        <div
          key={index}
          className={`wrapped-step relative z-10 flex flex-1 flex-col px-7 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 ${
            isSummary ? "" : "pointer-events-none"
          }`}
        >
          {isSummary ? (
            <SummaryCard data={data} seasonName={seasonName} onRestart={() => setIndex(0)} closeHref={closeHref} />
          ) : (
            <div className="my-auto">{card.body}</div>
          )}
        </div>

        {/* Tap zones: left third back, the rest forward (not on the summary, it has its own buttons). */}
        {!isSummary ? (
          <>
            <button type="button" aria-label="Zurück" onClick={back} className="absolute bottom-0 left-0 top-24 z-0 w-1/3" />
            <button type="button" aria-label="Weiter" onClick={next} className="absolute bottom-0 right-0 top-24 z-0 w-2/3" />
          </>
        ) : null}
      </section>
    </div>
  );
}
