"use client";

import { useEffect, useRef, useState } from "react";
import type { StartIntroData } from "@/lib/intro/start-intro";
import SpinningGlobe from "./SpinningGlobe";
import { loadGlobe, type GlobeInstance } from "@/lib/intro/load-globe";
import { NIGHT_SKY } from "@/lib/intro/globe-start";

const SESSION_KEY = "frl-start-intro";
const STARS = NIGHT_SKY;
/** NASA Blue Marble (public domain) as map tiles: sharp down to ~500 m per pixel. */
const tileUrl = (x: number, y: number, level: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${level}/${y}/${x}.jpeg`;

/** Timeline in ms. */
const T = { spin: 1400, turn: 1900, zoom: 2300, photo: 5600, out: 8100, end: 8600 };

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
[data-frl-intro] .frl-standin{position:absolute;inset:0;display:grid;place-items:center;background-color:#000;background-size:cover;background-position:center;transition:opacity .8s ease-out}
[data-frl-intro] .frl-standin.off{opacity:0}
[data-frl-intro] .frl-photo{position:absolute;inset:0;opacity:0;transition:opacity .9s ease-in-out}
[data-frl-intro] .frl-photo.on{opacity:1}
[data-frl-intro] .frl-photo img{width:100%;height:100%;object-fit:cover;transform:scale(1.18);transition:transform 3s cubic-bezier(.2,.7,.3,1)}
[data-frl-intro] .frl-photo.on img{transform:scale(1.02)}
[data-frl-intro] .frl-card{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;opacity:0;transition:opacity .5s;background:linear-gradient(180deg,rgba(0,0,0,0) 40%,rgba(0,0,0,.85) 82%)}
[data-frl-intro] .frl-card.on{opacity:1}
[data-frl-intro] .frl-card-in{transform:translateX(-22px);opacity:0;transition:transform .55s cubic-bezier(.2,.8,.2,1) .1s,opacity .55s .1s}
[data-frl-intro] .frl-card.on .frl-card-in{transform:none;opacity:1}
[data-frl-intro] .frl-bar{transform-origin:left;transform:scaleX(0);transition:transform .45s cubic-bezier(.7,0,.2,1) .05s}
[data-frl-intro] .frl-card.on .frl-bar{transform:scaleX(1)}
`;

/**
 * Start animation: the earth spins in space, turns to the country of the next
 * race and zooms in on the circuit (NASA satellite tiles), then the track photo
 * and the race card. Tap anywhere or "Überspringen" to close.
 *
 * preview: for the test page – no session check, calls onDone at the end.
 */
export default function StartIntro({ data, preview = false, onDone }: { data: StartIntroData; preview?: boolean; onDone?: () => void }) {
  const [state, setState] = useState<"play" | "out" | "done">("play");
  const [phase, setPhase] = useState<"load" | "globe" | "photo">("load");
  const [card, setCard] = useState(false);
  const globeRef = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const finish = () => {
      if (finished.current) return;
      finished.current = true;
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
    const at = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
    let globe: GlobeInstance | null = null;
    let cancelled = false;
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const container = globeRef.current;

    // Without the 3D library (offline, blocked) the intro ends after a while; meanwhile the stand-in earth spins.
    const giveUp = window.setTimeout(() => { if (!globe) finish(); }, 8000);

    loadGlobe().then((Globe) => {
      if (cancelled || !container) return;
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
      controls.autoRotateSpeed = 5;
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
      at(T.photo, () => {
        if (data.heroMobileUrl || data.heroDesktopUrl) setPhase("photo");
        setCard(true);
      });
      at(T.out, () => setState("out"));
      at(T.end, finish);
    }).catch(() => finish());

    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
      timers.forEach((timer) => window.clearTimeout(timer));
      document.documentElement.style.overflow = overflow;
      try { globe?._destructor?.(); } catch { /* already gone */ }
      if (container) container.innerHTML = "";
    };
    // Runs once per mount; the test page remounts with a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "done") return null;
  const close = () => {
    if (finished.current) return;
    finished.current = true;
    setState("done");
    onDone?.();
  };
  const accent = data.teamColor ?? "#e10600";
  const photo = data.heroMobileUrl ?? data.heroDesktopUrl;

  return (
    <div id={preview ? undefined : "frl-intro"} data-frl-intro="" role="dialog" aria-modal="true" aria-label={`Nächstes Rennen: ${data.name}`} className={state === "out" ? "frl-out" : undefined} onClick={close} suppressHydrationWarning>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {preview ? null : <script dangerouslySetInnerHTML={{ __html: guard }} />}

      {/* Until the 3D earth is ready: the same rotating earth as the loading screen, never black. */}
      <div className={`frl-standin${phase === "load" ? "" : " off"}`} style={{ backgroundImage: `url(${NIGHT_SKY})` }}>
        <SpinningGlobe className="size-[min(78vw,46vh)]" />
      </div>
      <div ref={globeRef} className={`frl-globe${phase !== "load" ? " on" : ""}`} />

      {photo ? (
        <div className={`frl-photo${phase === "photo" ? " on" : ""}`}>
          <picture>
            {data.heroDesktopUrl ? <source media="(min-aspect-ratio: 1/1)" srcSet={data.heroDesktopUrl} /> : null}
            {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed track photo, loads while the globe turns */}
            <img src={photo} alt="" draggable={false} />
          </picture>
        </div>
      ) : null}

      <div className={`frl-card px-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:px-16 lg:pb-16${card ? " on" : ""}`}>
        <div className="frl-card-in max-w-3xl">
          <div className="frl-bar mb-3 h-1.5 w-16" style={{ background: accent }} />
          <div className="flex items-center gap-3">
            {data.flagUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local SVG flag
              <img src={data.flagUrl} alt="" className="h-5 w-[30px] object-cover ring-1 ring-white/30" draggable={false} />
            ) : null}
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-white/75">Runde {data.round}{data.leagueCode ? ` · ${data.leagueCode}` : ""}</p>
          </div>
          <h2 className="mt-2 text-[clamp(2rem,9vw,4.5rem)] font-black uppercase italic leading-[0.92] tracking-tight">{data.name}</h2>
          <p className="mt-2 text-sm text-white/80 lg:text-base">{[data.circuit, data.dateLabel].filter(Boolean).join(" · ")}</p>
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
