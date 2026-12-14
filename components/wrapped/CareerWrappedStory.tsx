"use client";

import Link from "next/link";
import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import CountryFlag from "@/components/ui/CountryFlag";
import StoryShell, { type StoryCard } from "./StoryShell";
import { Big, Kicker, Line, number } from "./WrappedStory";
import { CountUp } from "./effects";
import type { CareerSeason, CareerWrapped } from "@/lib/wrapped/career";

type CareerWrappedStoryProps = { data: CareerWrapped; color: string | null; preview: boolean; closeHref: string };

const short = (season: string) => season.replace(/^Saison\s*/i, "S").replace(/^Season\s*/i, "S");

/** Final position per season (lower is better, P1 on top). */
function CareerCurve({ seasons }: { seasons: CareerSeason[] }) {
  const ranked = seasons.filter((season) => season.position !== null);
  if (ranked.length < 2) return null;
  const worst = Math.max(5, ...ranked.map((season) => season.position as number));
  const width = 300;
  const height = 170;
  const x = (index: number) => 16 + (index * (width - 32)) / Math.max(1, ranked.length - 1);
  const y = (position: number) => 16 + ((position - 1) * (height - 40)) / Math.max(1, worst - 1);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-6 w-full max-w-[22rem]" role="img" aria-label="WM-Platz Saison für Saison">
      <polyline pathLength={1} className="wrapped-draw" points={ranked.map((season, index) => `${x(index)},${y(season.position as number)}`).join(" ")} fill="none" stroke="white" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {ranked.map((season, index) => (
        <g key={`${season.season}-${season.league}`} className="wrapped-dot" style={{ animationDelay: `${0.3 + (index / Math.max(1, ranked.length - 1)) * 1.1}s` }}>
          <circle cx={x(index)} cy={y(season.position as number)} r={season.position === 1 ? 7 : 5} fill={season.position === 1 ? "#facc15" : "white"} />
          <text x={x(index)} y={y(season.position as number) - 10} textAnchor="middle" fontSize="11" fontWeight="800" fill="white">P{season.position}</text>
          <text x={x(index)} y={height - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill="rgba(255,255,255,0.6)">{short(season.season)} {season.league}</text>
        </g>
      ))}
    </svg>
  );
}

function buildCards(data: CareerWrapped): StoryCard[] {
  const cards: StoryCard[] = [];
  const firstName = data.driverName.split(/\s+/)[0];

  cards.push({
    key: "intro",
    tone: "team",
    body: (
      <>
        <Kicker>FRL Wrapped · Karriere</Kicker>
        <Big className="mt-3 text-[clamp(2.75rem,13vw,4.75rem)]">{data.driverName}</Big>
        <Line>
          {firstName}, das ist deine komplette FRL-Karriere – von {data.firstSeason} bis {data.lastSeason}.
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
        <Kicker>In {data.seasonCount} {data.seasonCount === 1 ? "Saison" : "Saisons"} bist du</Kicker>
        <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.races}</Big>
        <p className="text-2xl font-black italic text-white">Rennen gefahren</p>
        <Line>
          In {data.leagues.length === 1 ? "der" : "den Ligen"} {data.leagues.join(", ")} – {number(data.points)} Punkte insgesamt.
        </Line>
      </>
    ),
  });

  cards.push({
    key: "numbers",
    tone: "ink",
    body: (
      <>
        <Kicker>Deine Bilanz</Kicker>
        <div className="wrapped-stagger mt-5 grid max-w-[22rem] grid-cols-2 gap-x-6 gap-y-5">
          {[
            ["Siege", data.wins],
            ["Podien", data.podiums],
            ["Poles", data.poles],
            ["Schnellste Runden", data.fastestLaps],
          ].map(([label, value]) => (
            <div key={label as string}>
              <p className="wrapped-big text-[clamp(3.5rem,18vw,5.5rem)] font-black italic leading-none text-white">
                <CountUp value={value as number} />
              </p>
              <p className="mt-1 text-sm font-bold text-white/70">{label}</p>
            </div>
          ))}
        </div>
        {data.bestFinish ? <Line>Bestes Ergebnis: P{data.bestFinish}.</Line> : null}
      </>
    ),
  });

  if (data.titles.length) {
    cards.push({
      key: "titles",
      tone: "team",
      celebrate: true,
      body: (
        <>
          <Kicker>{data.titles.length === 1 ? "Dein Titel" : "Deine Titel"}</Kicker>
          <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.titles.length}×</Big>
          <p className="text-2xl font-black italic text-white">Champion</p>
          <Line>{data.titles.map((title) => `${title.league} in ${title.season}`).join(", ")}.</Line>
        </>
      ),
    });
  }

  if (data.firstWin) {
    cards.push({
      key: "first-win",
      tone: "dark",
      celebrate: true,
      body: (
        <>
          <Kicker>Dein erster Sieg</Kicker>
          <Big className="mt-3 flex items-center gap-4 text-[clamp(3rem,15vw,5.5rem)]">
            {data.firstWin.countryCode ? <CountryFlag countryCode={data.firstWin.countryCode} size="lg" /> : null}
            {data.firstWin.raceName}
          </Big>
          <Line>
            {data.firstWin.league}, {data.firstWin.season}. Den vergisst man nicht.
          </Line>
        </>
      ),
    });
  } else if (data.firstRace) {
    cards.push({
      key: "first-race",
      tone: "dark",
      body: (
        <>
          <Kicker>Hier fing alles an</Kicker>
          <Big className="mt-3 flex items-center gap-4 text-[clamp(3rem,15vw,5.5rem)]">
            {data.firstRace.countryCode ? <CountryFlag countryCode={data.firstRace.countryCode} size="lg" /> : null}
            {data.firstRace.raceName}
          </Big>
          <Line>
            {data.firstRace.league}, {data.firstRace.season} – dein erstes FRL-Rennen.
          </Line>
        </>
      ),
    });
  }

  if (data.bestSeason) {
    const best = data.bestSeason;
    cards.push({
      key: "best-season",
      tone: "ink",
      body: (
        <>
          <Kicker>Deine beste Saison</Kicker>
          <Big className="mt-2 text-[clamp(4rem,22vw,7rem)]">{best.position ? `P${best.position}` : best.season}</Big>
          <Line>
            {best.season} in der {best.league}
            {best.team ? ` für ${best.team}` : ""}: {number(best.points)} Punkte{best.wins ? `, ${best.wins} ${best.wins === 1 ? "Sieg" : "Siege"}` : ""}.
          </Line>
        </>
      ),
    });
  }

  if (data.seasons.filter((season) => season.position !== null).length >= 2) {
    cards.push({
      key: "curve",
      tone: "team",
      body: (
        <>
          <Kicker>Saison für Saison</Kicker>
          <CareerCurve seasons={data.seasons} />
        </>
      ),
    });
  }

  if (data.teams.length) {
    cards.push({
      key: "teams",
      tone: "dark",
      body: (
        <>
          <Kicker>{data.teams.length === 1 ? "Dein Team" : `${data.teams.length} Teams`}</Kicker>
          <Big className="mt-3 text-[clamp(2.25rem,11vw,3.75rem)] leading-[1.02]">{data.teams.join(" → ")}</Big>
          <Line>{data.teams.length === 1 ? "Treu geblieben – eine Farbe, eine Familie." : "Dein Weg durch die Boxengasse."}</Line>
        </>
      ),
    });
  }

  cards.push({
    key: "persona",
    tone: "team",
    body: (
      <>
        <Kicker>Deine Karriere in einem Wort</Kicker>
        <Big className="mt-3 text-[clamp(3rem,14vw,5.25rem)]">{data.persona.title}</Big>
        <Line>{data.persona.text}</Line>
      </>
    ),
  });
  return cards;
}

function CareerSummary({ data, onRestart, closeHref }: { data: CareerWrapped; onRestart: () => void; closeHref: string }) {
  const rows: Array<[string, string]> = [
    ["Saisons", String(data.seasonCount)],
    ["Rennen", String(data.races)],
    ["Siege", String(data.wins)],
    ["Podien", String(data.podiums)],
    ["Poles", String(data.poles)],
    ["Titel", String(data.titles.length)],
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="wrapped-poster wrapped-poster-in relative overflow-hidden rounded-3xl border border-white/15 p-6">
        <p className="text-xs font-bold text-white/70">FRL Wrapped · Karriere</p>
        <p className="mt-3 text-[clamp(2rem,10vw,2.75rem)] font-black italic leading-[0.95] tracking-[-0.03em] text-white">{data.driverName}</p>
        <p className="mt-1 text-sm font-semibold text-white/75">
          {data.firstSeason} – {data.lastSeason} · {data.leagues.join(", ")}
        </p>
        <dl className="mt-6 grid grid-cols-3 gap-x-4 gap-y-4">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-bold text-white/60">{label}</dt>
              <dd className="text-2xl font-black italic text-white">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-lg font-black italic text-white">{data.persona.title}</p>
      </div>
      <p className="mt-4 text-center text-sm font-semibold text-white/70">Screenshot machen und in der Gruppe teilen.</p>
      <div className="mt-auto flex gap-2 pt-6">
        <button type="button" onClick={onRestart} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 text-sm font-bold text-white">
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

/** A driver's whole FRL career as a story. */
export default function CareerWrappedStory({ data, color, preview, closeHref }: CareerWrappedStoryProps) {
  const cards = useMemo(() => buildCards(data), [data]);
  return (
    <StoryShell
      cards={cards}
      summary={(restart) => <CareerSummary data={data} onRestart={restart} closeHref={closeHref} />}
      color={color}
      seasonName="Karriere"
      label={`FRL Wrapped Karriere ${data.driverName}`}
      preview={preview}
      closeHref={closeHref}
    />
  );
}
