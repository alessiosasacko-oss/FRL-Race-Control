"use client";

import { useEffect, useRef, useState } from "react";
import type { StartIntroData } from "@/lib/intro/start-intro";
import StartLights from "./StartLights";
import { loadGlobe, type GlobeInstance } from "@/lib/intro/load-globe";
import { NIGHT_SKY } from "@/lib/intro/globe-start";

const SESSION_KEY = "frl-start-intro";
const STARS = NIGHT_SKY;
/** NASA Blue Marble (public domain) as map tiles: sharp down to ~500 m per pixel. */
const tileUrl = (x: number, y: number, level: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${level}/${y}/${x}.jpeg`;

/** Timeline in ms. */
const T = { spin: 700, turn: 1200, zoom: 1500, card: 3200, out: 5600, end: 6000 };

/**
 * Hides the intro before the first paint when it already ran in this app session
 * or the device asks for reduced motion (no flash of the overlay).
 */
const guard = `try{var e=document.getElementById("frl-intro");if(e&&(sessionStorage.getItem("${SESSION_KEY}")||matchMedia("(prefers-reduced-motion: reduce)").matches)){e.setAttribute("data-skip","1")}}catch(_){}`;

const css = `
[data-frl-intro][data-skip="1"]{display:none}
[data-frl-intro]{position:fixed;inset:0;z-index:200;background:#000;overflow:hidden;color:#fff;-webkit-user-select:none;user-select:none;touch-action:none;transition:opacity .5s ease-in}
[data-frl-intro].frl-out{opacity:0}
[data-frl-intro] .frl-globe{position:absolute;inset:0;opacity:0;transition:opacity .8s ease-out}
[data-frl-intro] .frl-globe.on{opacity:1}
[data-frl-intro] .frl-standin{position:absolute;inset:0;display:grid;place-items:center;background-color:#000;transition:opacity .6s ease-out}
[data-frl-intro] .frl-standin.off{opacity:0}
[data-frl-intro] .frl-card{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;opacity:0;transition:opacity .5s;background:linear-gradient(180deg,rgba(0,0,0,.15) 0%,rgba(0,0,0,.72) 45%,rgba(0,0,0,.9) 100%)}
[data-frl-intro] .frl-card.on{opacity:1}
[data-frl-intro] .frl-card-in{transform:translateY(18px) scale(.96);opacity:0;transition:transform .55s cubic-bezier(.2,.8,.2,1) .1s,opacity .55s .1s}
[data-frl-intro] .frl-card.on .frl-card-in{transform:none;opacity:1}
[data-frl-intro] .frl-bar{transform-origin:left;transform:scaleX(0);transition:transform .45s cubic-bezier(.7,0,.2,1) .05s}
[data-frl-intro] .frl-card.on .frl-bar{transform:scaleX(1)}
`;

/**
 * Start animation: the earth spins in space, turns to the country of the next
 * race and zooms in on the circuit (NASA satellite tiles), then the big flag
 * with the race card (GP, league, start time). Tap anywhere or "Überspringen" to close.
 *
 * preview: for the test page – no session check, calls onDone at the end.
 */
export default function StartIntro({ data, preview = false, onDone }: { data: StartIntroData; preview?: boolean; onDone?: () => void }) {
  const [state, setState] = useState<"play" | "out" | "done">("play");
  const [phase, setPhase] = useState<"load" | "globe">("load");
  const [card, setCard] = useState(false);
  const globeRef = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  /** Page scroll is locked while the intro plays; null = not locked by us. */
  const savedOverflow = useRef<string | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  /** Stops everything the intro started (timers, 3D earth, scroll lock). */
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const finish = () => {
      if (finished.current) return;
      finished.current = true;
      stopRef.current();
      setState("done");
      onDoneRef.current?.();
    };
    if (!preview) {
      const element = document.getElementById("frl-intro");
      let seen = false;
      try { seen = Boolean(sessionStorage.getItem(SESSION_KEY)); } catch { /* private mode */ }
      if (element?.getAttribute("data-skip") === "1" || seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        finished.current = true;
        setState("done");
        return;
      }
      try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* private mode */ }
    }

    const timers: number[] = [];
    // Nothing may run after the intro ended – a late timer would bring back an invisible overlay.
    const at = (ms: number, run: () => void) => { timers.push(window.setTimeout(() => { if (!finished.current) run(); }, ms)); };
    let globe: GlobeInstance | null = null;
    let cancelled = false;
    savedOverflow.current = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const container = globeRef.current;

    // Without the 3D library (offline, blocked) the intro ends after a while; meanwhile the stand-in earth spins.
    const giveUp = window.setTimeout(() => { if (!globe) finish(); }, 8000);

    loadGlobe().then((Globe) => {
      if (cancelled || finished.current || !container) return;
      window.clearTimeout(giveUp);
      const target = data.location;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const instance = Globe()(container);
      globe = instance;
      instance
        .width(width as never).height(height as never)
        .backgroundColor("#000000" as never)
        .backgroundImageUrl(STARS as never)
        .globeTileEngineUrl(tileUrl as never)
        .globeTileEngineMaxLevel(8 as never)
        .showAtmosphere(true as never).atmosphereColor("#8fd3ff" as never).atmosphereAltitude(0.18 as never)
        .enablePointerInteraction(false as never)
        .ringColor((() => (t: number) => `rgba(255,40,30,${1 - t})`) as never)
        .ringMaxRadius(1.6 as never).ringPropagationSpeed(1.2 as never).ringRepeatPeriod(900 as never);
      const controls = instance.controls();
      controls.enableZoom = false;
      controls.enableRotate = false;
      controls.enablePan = false;
      instance.pointOfView({ lat: 12, lng: (target?.lng ?? 0) - 160, altitude: width < height ? 3.6 : 2.6 }, 0);
      controls.autoRotate = true;
      controls.autoRotateSpeed = 14;
      setPhase("globe");

      if (target) {
        at(T.spin, () => {
          controls.autoRotate = false;
          instance.pointOfView({ lat: target.lat, lng: target.lng, altitude: 1.7 }, T.turn);
        });
        at(T.spin + T.turn, () => {
          instance.ringsData([{ lat: target.lat, lng: target.lng }] as never);
          instance.pointOfView({ lat: target.lat, lng: target.lng, altitude: 0.05 }, T.zoom);
        });
      }
      at(T.card, () => setCard(true));
      at(T.out, () => setState((current) => (current === "done" ? current : "out")));
      at(T.end, finish);
    }).catch(() => finish());

    const stop = () => {
      cancelled = true;
      window.clearTimeout(giveUp);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.length = 0;
      if (savedOverflow.current !== null) document.documentElement.style.overflow = savedOverflow.current;
      savedOverflow.current = null;
      try { globe?._destructor?.(); } catch { /* already gone */ }
      globe = null;
      if (container) container.innerHTML = "";
    };
    stopRef.current = stop;
    return stop;
    // Runs once per mount; the test page remounts with a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The intro ends while the component stays mounted: give the page its scrolling back right away.
  useEffect(() => {
    if (state !== "done" || savedOverflow.current === null) return;
    document.documentElement.style.overflow = savedOverflow.current;
    savedOverflow.current = null;
  }, [state]);

  if (state === "done") return null;
  const close = () => {
    if (finished.current) return;
    finished.current = true;
    stopRef.current();
    setState("done");
    onDone?.();
  };
  const accent = data.teamColor ?? "#e10600";

  return (
    <div id={preview ? undefined : "frl-intro"} data-frl-intro="" role="dialog" aria-modal="true" aria-label={`Nächstes Rennen: ${data.name}`} className={state === "out" ? "frl-out" : undefined} onClick={close} suppressHydrationWarning>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {preview ? null : <script dangerouslySetInnerHTML={{ __html: guard }} />}

      {/* Until the 3D earth is ready: the start lights, never a black screen. */}
      <div className={`frl-standin${phase === "load" ? "" : " off"}`}>
        <StartLights />
      </div>
      <div ref={globeRef} className={`frl-globe${phase !== "load" ? " on" : ""}`} />

      <div className={`frl-card items-center px-6 pb-[calc(3rem+env(safe-area-inset-bottom))] text-center lg:pb-20${card ? " on" : ""}`}>
        <div className="frl-card-in flex w-full max-w-3xl flex-col items-center">
          {data.layoutUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- uploaded circuit outline, drawn white with a glow
            <img src={data.layoutUrl} alt="" className="aspect-[4/3] w-[min(72vw,380px)] object-contain" style={{ filter: "brightness(0) invert(1) drop-shadow(0 0 3px #fff) drop-shadow(0 0 14px rgba(255,255,255,.55))" }} draggable={false} />
          ) : data.flagUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local SVG flag
            <img src={data.flagUrl} alt="" className="aspect-[3/2] w-[min(62vw,340px)] object-cover shadow-[0_18px_50px_-12px_rgba(0,0,0,.9)] ring-1 ring-white/25" draggable={false} />
          ) : (
            <span className="grid aspect-[3/2] w-[min(62vw,340px)] place-items-center bg-slate-900 text-7xl font-black text-white/80 ring-1 ring-white/25">?</span>
          )}
          <div className="frl-bar mt-6 h-1.5 w-16" style={{ background: accent }} />
          <div className="mt-4 flex items-center justify-center gap-3">
            {data.layoutUrl && data.flagUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local SVG flag
              <img src={data.flagUrl} alt="" className="h-6 w-9 object-cover ring-1 ring-white/30" draggable={false} />
            ) : null}
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-white/75 sm:text-sm">Runde {data.round}{data.leagueCode ? ` · FRL ${data.leagueCode}` : ""}</p>
          </div>
          <h2 className="mt-2 text-[clamp(2rem,9vw,4.5rem)] font-black uppercase italic leading-[0.92] tracking-tight">{data.name}</h2>
          {data.circuit ? <p className="mt-3 text-sm text-white/80 lg:text-base">{data.circuit}</p> : null}
          {data.dateLabel ? <p className="mt-1 text-base font-bold text-white lg:text-lg">Start: {data.dateLabel}</p> : null}
        </div>
      </div>

      <p className="pointer-events-none absolute bottom-[calc(0.5rem+env(safe-area-inset-bottom))] right-3 text-[10px] text-white/40">Erdbild: NASA</p>
      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); close(); }}
        className="absolute right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-10 min-h-11 min-w-11 rounded-full px-4 text-sm font-semibold text-white/75 hover:text-white"
      >
        Überspringen
      </button>
    </div>
  );
}
