"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import type { StartIntroData } from "@/lib/intro/start-intro";
import StartIntro from "./StartIntro";

/** Test page: play the start animation for any race of the season. */
export default function IntroPreview({ races, nextRace }: { races: Array<{ raceId: number; data: StartIntroData }>; nextRace: StartIntroData | null }) {
  const [playing, setPlaying] = useState<{ key: number; data: StartIntroData } | null>(null);
  const play = (data: StartIntroData) => setPlaying({ key: Date.now(), data });

  return (
    <div className="grid min-w-0 gap-4">
      {nextRace ? (
        <button type="button" onClick={() => play(nextRace)} className="wizard-primary-button inline-flex min-h-12 items-center justify-center gap-2 px-6 sm:w-fit">
          <Play size={18} />Intro für mein nächstes Rennen ({nextRace.name})
        </button>
      ) : null}
      <section className="master-card min-w-0">
        <h2 className="text-lg font-bold text-white">Jedes Rennen der Saison</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {races.map((race) => (
            <li key={race.raceId}>
              <button type="button" onClick={() => play(race.data)} className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl border border-slate-800 px-3 text-left hover:border-slate-600">
                {race.data.flagUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local SVG flag
                  <img src={race.data.flagUrl} alt="" className="h-4 w-6 shrink-0 object-cover" />
                ) : <span className="h-4 w-6 shrink-0 rounded-sm bg-slate-700" />}
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">R{race.data.round} · {race.data.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{race.data.location ? (race.data.heroMobileUrl || race.data.heroDesktopUrl ? "Foto" : "ohne Foto") : "kein Ort"}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {playing ? <StartIntro key={playing.key} data={playing.data} preview onDone={() => setPlaying(null)} /> : null}
    </div>
  );
}
