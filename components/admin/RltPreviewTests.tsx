"use client";

import { ExternalLink, ImageIcon, Loader2 } from "lucide-react";
import { useState } from "react";

const GRAPHICS = [
  { type: "race", label: "Rennergebnis", demo: true },
  { type: "qualifying", label: "Qualifying", demo: true },
  { type: "pole", label: "Pole Position", demo: true },
  { type: "frontrow", label: "Erste Startreihe", demo: true },
  { type: "top3", label: "Schnellste Drei", demo: true },
  { type: "drivers", label: "Fahrer-WM", demo: false },
  { type: "teams", label: "Team-WM", demo: false },
] as const;

type League = { id: number; code: string; name: string };

/** Test buttons for every RLT graphic; the chosen one is rendered and shown right on the page. */
export default function RltPreviewTests({ leagues }: { leagues: League[] }) {
  const [leagueCode, setLeagueCode] = useState(leagues.find((league) => league.code === "F2")?.code ?? leagues[0]?.code ?? "");
  const [current, setCurrent] = useState<{ url: string; label: string } | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");

  function show(graphic: (typeof GRAPHICS)[number]) {
    const params = new URLSearchParams({ league: leagueCode, type: graphic.type });
    if (graphic.demo) params.set("demo", "1");
    // A fresh query string per click, so the browser renders again after a theme change.
    params.set("t", String(Date.now()));
    setCurrent({ url: `/api/admin/results/rlt?${params}`, label: `${graphic.label} ${leagueCode}` });
    setState("loading");
  }

  if (!leagues.length) return <p className="text-sm text-slate-400">Keine Ligen vorhanden.</p>;

  return (
    <div className="min-w-0">
      <label className="block text-sm font-bold text-slate-300" htmlFor="rlt-test-league">Liga</label>
      <select id="rlt-test-league" value={leagueCode} onChange={(event) => setLeagueCode(event.target.value)}
        className="mt-1 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-white">
        {leagues.map((league) => <option key={league.id} value={league.code}>{league.code} – {league.name}</option>)}
      </select>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {GRAPHICS.map((graphic) => (
          <button key={graphic.type} type="button" onClick={() => show(graphic)} disabled={state === "loading"}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-700 px-3 text-center text-sm font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-60">
            <ImageIcon size={16} className="shrink-0" /> <span className="min-w-0 break-words">{graphic.label}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Rennergebnis, Qualifying, Pole, Erste Startreihe und Schnellste Drei sind erfundene Testergebnisse mit den Fahrern der Liga. Die WM-Tabellen zeigen den echten Stand der letzten Saison mit veröffentlichten Rennergebnissen.
        Nichts wird gespeichert oder gepostet.
      </p>
      {current && (
        <div className="mt-4 min-w-0 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words font-bold text-white">{current.label}</span>
            <a href={current.url} target="_blank" rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold text-slate-300 hover:bg-slate-800">
              <ExternalLink size={16} className="shrink-0" /> Groß öffnen
            </a>
          </div>
          {state === "loading" && (
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Grafik wird gezeichnet … (bis zu 20 Sekunden)</p>
          )}
          {state === "error" && (
            <p className="mt-3 text-sm text-red-300">Die Grafik konnte nicht erzeugt werden. Über „Groß öffnen“ siehst du den Grund.</p>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element -- generated PNG from our own API */}
          <img key={current.url} src={current.url} alt={current.label}
            onLoad={() => setState("ready")} onError={() => setState("error")}
            className={state === "ready" ? "mt-3 block h-auto w-full max-w-full rounded-lg" : "hidden"} />
        </div>
      )}
    </div>
  );
}
