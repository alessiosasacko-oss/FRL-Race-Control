"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import StoryShell, { type StoryCard } from "./StoryShell";
import CountryFlag from "@/components/ui/CountryFlag";
import { CountUp, countable } from "./effects";
import type { DriverWrapped, WrappedRace } from "@/lib/wrapped/compute";

type WrappedStoryProps = {
  data: DriverWrapped;
  seasonName: string;
  /** Staff preview of a season that is not published yet. */
  preview: boolean;
  closeHref: string;
};

type Card = StoryCard;

export const number = (value: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(value);

export function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-sm font-bold text-white/70">{children}</p>;
}

/** The hero value of a card. Plain numbers ("12", "P1", "+74", "3×") count up. */
export function Big({ children, className = "" }: { children: ReactNode; className?: string }) {
  const count = countable(children);
  return (
    <p className={`wrapped-big wrapped-slam font-black italic leading-[0.88] tracking-[-0.04em] text-white [overflow-wrap:break-word] ${className}`}>
      {count ? <CountUp {...count} /> : children}
    </p>
  );
}

export function Line({ children }: { children: ReactNode }) {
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
      <polyline pathLength={1} className="wrapped-draw" points={points} fill="none" stroke="white" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {races.map((race, index) =>
        race.position !== null && race.status === "FIN" ? (
          <circle
            key={index}
            className="wrapped-dot"
            style={{ animationDelay: `${0.3 + (index / Math.max(1, races.length - 1)) * 1.1}s` }}
            cx={x(index)}
            cy={y(race.position)} r={race.position <= 3 ? 6 : 4} fill={race.position === 1 ? "#facc15" : "white"} />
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
      celebrate: data.standing.position === 1,
      body: (
        <>
          <Kicker>Am Ende der Saison</Kicker>
          <Big className="mt-2 text-[clamp(6rem,40vw,12rem)]">P{data.standing.position}</Big>
          <p className="text-2xl font-black italic text-white">in der {data.league}-Fahrer-WM</p>
          {data.betterThanPercent !== null ? (
            <div className="mt-6 max-w-[22rem]">
              <div className="h-3 overflow-hidden rounded-full bg-black/30">
                <div className="wrapped-fill h-full rounded-full bg-white" style={{ width: `${Math.max(4, data.betterThanPercent)}%` }} />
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
        <dl className="wrapped-stagger mt-6 grid max-w-[22rem] grid-cols-2 gap-x-6 gap-y-7">
          {[
            ["Siege", data.wins],
            ["Podien", data.podiums],
            ["Poles", data.poles],
            ["Schnellste Runden", data.fastestLaps],
          ].map(([label, value]) => (
            <div key={label as string}>
              <dd className="wrapped-big text-[clamp(3.5rem,17vw,5rem)] font-black italic leading-none text-white">
                <CountUp value={value as number} />
              </dd>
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
      celebrate: data.bestResult.position === 1,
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
          <div className="wrapped-stagger mt-5 grid max-w-[22rem] grid-cols-2 gap-6">
            <div>
              <p className="wrapped-big text-[clamp(3.5rem,18vw,5.5rem)] font-black italic leading-none text-white">
                <CountUp value={raceAhead} />:<CountUp value={raceBehind} />
              </p>
              <p className="mt-1 text-sm font-bold text-white/70">Rennen</p>
            </div>
            {qualiAhead + qualiBehind > 0 ? <div>
              <p className="wrapped-big text-[clamp(3.5rem,18vw,5.5rem)] font-black italic leading-none text-white">
                <CountUp value={qualiAhead} />:<CountUp value={qualiBehind} />
              </p>
              <p className="mt-1 text-sm font-bold text-white/70">Qualifying</p>
            </div> : null}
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

  if (data.penalties) cards.push({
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
      <div className="wrapped-poster wrapped-poster-in relative overflow-hidden rounded-3xl border border-white/15 p-6">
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

/** The driver's season recap as a story. */
export default function WrappedStory({ data, seasonName, preview, closeHref }: WrappedStoryProps) {
  const cards = useMemo(() => buildCards(data, seasonName), [data, seasonName]);
  return (
    <StoryShell
      cards={cards}
      summary={(restart) => <SummaryCard data={data} seasonName={seasonName} onRestart={restart} closeHref={closeHref} />}
      color={data.team.color}
      seasonName={seasonName}
      label={`FRL Wrapped ${seasonName}`}
      preview={preview}
      closeHref={closeHref}
    />
  );
}
