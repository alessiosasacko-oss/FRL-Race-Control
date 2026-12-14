"use client";

import Link from "next/link";
import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import StoryShell, { type StoryCard } from "./StoryShell";
import { Big, Kicker, Line, number } from "./WrappedStory";
import type { SeasonWrapped } from "@/lib/wrapped/season";
import type { SeasonFinanceHighlights } from "@/lib/wrapped/archive";

type SeasonWrappedStoryProps = {
  data: SeasonWrapped;
  finance: SeasonFinanceHighlights | null;
  seasonName: string;
  preview: boolean;
  closeHref: string;
};

const millions = (value: number) => `${value < 0 ? "−" : ""}${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(Math.abs(value) / 1_000_000)} Mio. €`;

function Row({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/15 py-2.5 last:border-0">
      <span className="min-w-0">
        <span className="block text-xs font-bold text-white/60">{label}</span>
        <span className="block truncate text-lg font-black italic text-white">{name}</span>
      </span>
      <span className="shrink-0 text-2xl font-black italic text-white">{value}</span>
    </div>
  );
}

function buildCards(data: SeasonWrapped, finance: SeasonFinanceHighlights | null, seasonName: string): StoryCard[] {
  const cards: StoryCard[] = [];
  cards.push({
    key: "intro",
    tone: "team",
    body: (
      <>
        <Kicker>FRL Wrapped · Die Saison</Kicker>
        <Big className="mt-3 text-[clamp(3rem,14vw,5.25rem)]">{seasonName}</Big>
        <Line>Alle Ligen, alle Rennen – so war die Saison.</Line>
        <p className="mt-10 text-sm font-semibold text-white/60">Tippe, um weiterzumachen</p>
      </>
    ),
  });

  cards.push({
    key: "numbers",
    tone: "dark",
    body: (
      <>
        <Kicker>Gefahren wurden</Kicker>
        <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.races}</Big>
        <p className="text-2xl font-black italic text-white">Rennen</p>
        <Line>
          {data.drivers} Fahrer in {data.leagues.length} {data.leagues.length === 1 ? "Liga" : "Ligen"} ({data.leagues.join(", ")}). {data.winners} verschiedene Sieger.
        </Line>
      </>
    ),
  });

  if (data.champions.length) {
    cards.push({
      key: "champions",
      tone: "ink",
      celebrate: true,
      body: (
        <>
          <Kicker>Die Champions</Kicker>
          <div className="wrapped-stagger mt-4">
            {data.champions.map((champion) => (
              <Row key={champion.league} label={`${champion.league}${champion.team ? ` · ${champion.team}` : ""}`} name={champion.name} value={`${number(champion.points)}`} />
            ))}
          </div>
          <p className="mt-3 text-sm font-semibold text-white/60">Punkte im Endstand</p>
        </>
      ),
    });
  }

  if (data.closest && data.closest.gap !== null) {
    cards.push({
      key: "closest",
      tone: "team",
      body: (
        <>
          <Kicker>Das engste Titelrennen</Kicker>
          <Big className="mt-2 text-[clamp(4.5rem,26vw,8rem)]">{number(data.closest.gap)}</Big>
          <p className="text-2xl font-black italic text-white">{data.closest.gap === 1 ? "Punkt" : "Punkte"} Vorsprung</p>
          <Line>
            {data.closest.league}: {data.closest.name} vor {data.closest.runnerUp}. Knapper ging es in keiner Liga.
          </Line>
        </>
      ),
    });
  }

  if (data.dominant && data.dominant.gap !== null) {
    cards.push({
      key: "dominant",
      tone: "dark",
      body: (
        <>
          <Kicker>Die Machtdemonstration</Kicker>
          <Big className="mt-2 text-[clamp(4.5rem,26vw,8rem)]">+{number(data.dominant.gap)}</Big>
          <Line>
            {data.dominant.name} holt die {data.dominant.league} mit {number(data.dominant.gap)} Punkten Vorsprung{data.dominant.wins ? ` und ${data.dominant.wins} Siegen` : ""}.
          </Line>
        </>
      ),
    });
  }

  if (data.mostWins) {
    cards.push({
      key: "wins",
      tone: "ink",
      celebrate: true,
      body: (
        <>
          <Kicker>Siegkönig der Saison</Kicker>
          <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.mostWins.value}</Big>
          <p className="text-2xl font-black italic text-white">Siege</p>
          <Line>
            {data.mostWins.name} ({data.mostWins.league}) – niemand hat öfter gewonnen.
          </Line>
        </>
      ),
    });
  }

  const records = [
    data.mostPoles ? { label: `Die meisten Poles · ${data.mostPoles.league}`, name: data.mostPoles.name, value: String(data.mostPoles.value) } : null,
    data.mostPodiums ? { label: `Die meisten Podien · ${data.mostPodiums.league}`, name: data.mostPodiums.name, value: String(data.mostPodiums.value) } : null,
    data.mostFastestLaps ? { label: `Die meisten schnellsten Runden · ${data.mostFastestLaps.league}`, name: data.mostFastestLaps.name, value: String(data.mostFastestLaps.value) } : null,
    data.mostPoints ? { label: `Die meisten Punkte · ${data.mostPoints.league}`, name: data.mostPoints.name, value: number(data.mostPoints.value) } : null,
  ].filter((entry): entry is { label: string; name: string; value: string } => entry !== null);
  if (records.length) {
    cards.push({
      key: "records",
      tone: "dark",
      body: (
        <>
          <Kicker>Die Rekordhalter</Kicker>
          <div className="wrapped-stagger mt-4">{records.map((entry) => <Row key={entry.label} {...entry} />)}</div>
        </>
      ),
    });
  }

  if (data.teams.length) {
    cards.push({
      key: "teams",
      tone: "team",
      body: (
        <>
          <Kicker>Team der Saison</Kicker>
          <Big className="mt-2 text-[clamp(3rem,15vw,5.5rem)]">{data.teams[0].name}</Big>
          <Line>
            {number(data.teams[0].points)} Punkte über alle Ligen{data.teams[0].wins ? `, ${data.teams[0].wins} Siege` : ""}.
          </Line>
          {data.teams.length > 1 ? (
            <div className="wrapped-stagger mt-5">
              {data.teams.slice(1).map((team, index) => (
                <Row key={team.name} label={`Platz ${index + 2}`} name={team.name} value={number(team.points)} />
              ))}
            </div>
          ) : null}
        </>
      ),
    });
  }

  cards.push({
    key: "chaos",
    tone: "ink",
    body: (
      <>
        <Kicker>Chaos-Faktor</Kicker>
        <Big className="mt-2 text-[clamp(6rem,38vw,11rem)]">{data.dnfs}</Big>
        <p className="text-2xl font-black italic text-white">Ausfälle</p>
        <Line>
          {data.mostDifferentWinners && data.mostDifferentWinners.winners > 1
            ? `In der ${data.mostDifferentWinners.league} gab es ${data.mostDifferentWinners.winners} verschiedene Sieger. `
            : ""}
          {data.mostDnfs ? `Pechvogel: ${data.mostDnfs.name} mit ${data.mostDnfs.value} ${data.mostDnfs.value === 1 ? "Ausfall" : "Ausfällen"}.` : ""}
        </Line>
      </>
    ),
  });

  if (finance) {
    cards.push({
      key: "finance",
      tone: "dark",
      body: (
        <>
          <Kicker>Ums Geld ging es auch</Kicker>
          <Big className="mt-2 text-[clamp(3rem,14vw,5rem)]">{finance.richest.team}</Big>
          <Line>
            Höchster Kontostand ({finance.checkpoint}): {millions(finance.richest.amount)}.
          </Line>
          <div className="wrapped-stagger mt-5">
            {finance.transferSpender ? <Row label="Größter Einkäufer (Transfers)" name={finance.transferSpender.team} value={millions(finance.transferSpender.amount)} /> : null}
            {finance.transferEarner ? <Row label="Bester Verkäufer (Transfers)" name={finance.transferEarner.team} value={millions(finance.transferEarner.amount)} /> : null}
            <Row label="Tiefster Kontostand" name={finance.poorest.team} value={millions(finance.poorest.amount)} />
          </div>
        </>
      ),
    });
  }
  return cards;
}

function SeasonSummary({ data, seasonName, onRestart, closeHref, driverHref }: { data: SeasonWrapped; seasonName: string; onRestart: () => void; closeHref: string; driverHref: string | null }) {
  return (
    <div className="flex h-full flex-col">
      <div className="wrapped-poster wrapped-poster-in relative overflow-hidden rounded-3xl border border-white/15 p-6">
        <p className="text-xs font-bold text-white/70">FRL Wrapped · {seasonName}</p>
        <p className="mt-3 text-[clamp(2rem,10vw,2.75rem)] font-black italic leading-[0.95] tracking-[-0.03em] text-white">Die Saison</p>
        <p className="mt-1 text-sm font-semibold text-white/75">
          {data.races} Rennen · {data.drivers} Fahrer · {data.leagues.length} Ligen
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3">
          {data.champions.map((champion) => (
            <div key={champion.league} className="min-w-0">
              <dt className="text-xs font-bold text-white/60">Champion {champion.league}</dt>
              <dd className="truncate text-lg font-black italic text-white">{champion.name}</dd>
            </div>
          ))}
          {data.teams[0] ? (
            <div className="col-span-2 min-w-0">
              <dt className="text-xs font-bold text-white/60">Team der Saison</dt>
              <dd className="truncate text-lg font-black italic text-white">{data.teams[0].name}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <p className="mt-4 text-center text-sm font-semibold text-white/70">Screenshot machen und in der Gruppe teilen.</p>
      <div className="mt-auto grid gap-2 pt-6">
        {driverHref ? (
          <Link href={driverHref} className="flex min-h-12 items-center justify-center rounded-xl bg-white text-sm font-bold text-black">
            Mein Wrapped ansehen
          </Link>
        ) : null}
        <div className="flex gap-2">
          <button type="button" onClick={onRestart} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 text-sm font-bold text-white">
            <RotateCcw size={17} />
            Nochmal
          </button>
          <Link href={closeHref} className={`flex min-h-12 flex-1 items-center justify-center rounded-xl text-sm font-bold ${driverHref ? "border border-white/20 text-white" : "bg-white text-black"}`}>
            Fertig
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The whole season (all leagues) as a story. */
export default function SeasonWrappedStory({ data, finance, seasonName, preview, closeHref, driverHref = null }: SeasonWrappedStoryProps & { driverHref?: string | null }) {
  const cards = useMemo(() => buildCards(data, finance, seasonName), [data, finance, seasonName]);
  return (
    <StoryShell
      cards={cards}
      summary={(restart) => <SeasonSummary data={data} seasonName={seasonName} onRestart={restart} closeHref={closeHref} driverHref={driverHref} />}
      color="#7c3aed"
      seasonName={seasonName}
      label={`FRL Wrapped ${seasonName} – die Saison`}
      preview={preview}
      closeHref={closeHref}
    />
  );
}
