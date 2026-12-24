"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { StartIntroData } from "@/lib/intro/start-intro";

const SESSION_KEY = "frl-start-intro";
/** Total length; the last 450 ms fade out. */
const DURATION_MS = 4900;

/**
 * Hides the intro before the first paint when it already ran in this app session
 * or the device asks for reduced motion (no flash of the overlay).
 */
const guard = `try{var e=document.getElementById("frl-intro");if(e&&(sessionStorage.getItem("${SESSION_KEY}")||matchMedia("(prefers-reduced-motion: reduce)").matches)){e.setAttribute("data-skip","1")}}catch(_){}`;

const css = `
#frl-intro[data-skip="1"]{display:none}
#frl-intro{position:fixed;inset:0;z-index:200;background:#000;overflow:hidden;color:#fff;-webkit-user-select:none;user-select:none;touch-action:none}
#frl-intro.frl-out{animation:frl-out .45s ease-in forwards}
#frl-intro .frl-flagscene{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;animation:frl-push .6s 1.45s cubic-bezier(.55,0,.9,.35) forwards;background:radial-gradient(ellipse at 50% 45%,#16181d 0%,#000 70%)}
#frl-intro .frl-flag{position:relative;width:min(84vw,640px);aspect-ratio:3/2;transform:perspective(900px) rotateY(-14deg) rotateX(4deg);animation:frl-flagin 1.2s cubic-bezier(.2,.8,.2,1) both}
#frl-intro .frl-cloth{position:absolute;inset:0;overflow:hidden;filter:url(#frl-cloth-filter);border-radius:1px}
#frl-intro .frl-cloth img{width:100%;height:100%;object-fit:cover;display:block}
#frl-intro .frl-shade{position:absolute;inset:0;background:repeating-linear-gradient(100deg,rgba(0,0,0,.34) 0%,rgba(0,0,0,0) 9%,rgba(255,255,255,.16) 15%,rgba(0,0,0,0) 22%,rgba(0,0,0,.3) 30%);background-size:220% 100%;mix-blend-mode:multiply;animation:frl-wave 1.6s linear infinite}
#frl-intro .frl-gloss{position:absolute;inset:0;background:repeating-linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.18) 13%,rgba(255,255,255,0) 24%);background-size:220% 100%;mix-blend-mode:screen;animation:frl-wave 1.6s linear infinite}
#frl-intro .frl-checker{width:100%;height:100%;background-color:#fff;background-image:conic-gradient(#111 25%,transparent 0 50%,#111 0 75%,transparent 0);background-size:16.666% 25%}
#frl-intro .frl-cap{opacity:0;animation:frl-up .5s .35s ease-out forwards;text-align:center}
#frl-intro .frl-board{position:absolute;inset:0;opacity:0;transform:scale(2.6);animation:frl-flyin .75s 1.5s cubic-bezier(.16,.84,.3,1) forwards}
#frl-intro .frl-world{position:absolute;inset:-4%;animation:frl-speed 2.4s 1.5s linear forwards}
#frl-intro .frl-world img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#frl-intro .frl-blur{filter:blur(9px) brightness(.9);-webkit-mask-image:radial-gradient(ellipse 38% 34% at 50% 42%,transparent 40%,#000 100%);mask-image:radial-gradient(ellipse 38% 34% at 50% 42%,transparent 40%,#000 100%)}
#frl-intro .frl-asphalt{position:absolute;inset:0;background:linear-gradient(#0e1116 0 42%,#1b1d21 42% 100%)}
#frl-intro .frl-shake{position:absolute;inset:0;animation:frl-shake .09s linear infinite}
#frl-intro .frl-led{opacity:.14;animation:frl-led .08s forwards}
#frl-intro .frl-gear span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0}
#frl-intro .frl-title{position:absolute;inset:0;opacity:0;animation:frl-fade .35s 3.55s forwards;background:linear-gradient(180deg,rgba(0,0,0,.1) 30%,rgba(0,0,0,.86) 78%)}
#frl-intro .frl-title-in{transform:translateX(-24px);opacity:0;animation:frl-slide .45s 3.65s cubic-bezier(.2,.8,.2,1) forwards}
#frl-intro .frl-bar{transform-origin:left;transform:scaleX(0);animation:frl-bar .4s 3.6s cubic-bezier(.7,0,.2,1) forwards}
@keyframes frl-out{to{opacity:0}}
@keyframes frl-flagin{from{opacity:0;transform:perspective(900px) rotateY(-30deg) rotateX(8deg) scale(.86)}}
@keyframes frl-wave{to{background-position:-220% 0}}
@keyframes frl-push{to{transform:scale(5);opacity:0;filter:blur(6px)}}
@keyframes frl-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes frl-flyin{to{opacity:1;transform:scale(1)}}
@keyframes frl-speed{from{transform:scale(1.04)}to{transform:scale(1.34) translateY(1.5%)}}
@keyframes frl-shake{0%{transform:translate(0,0)}25%{transform:translate(.6px,.9px)}50%{transform:translate(-.5px,0)}75%{transform:translate(.3px,-.8px)}}
@keyframes frl-led{to{opacity:1}}
@keyframes frl-gear{0%{opacity:0}8%{opacity:1}92%{opacity:1}100%{opacity:0}}
@keyframes frl-gearlast{0%{opacity:0}8%,100%{opacity:1}}
@keyframes frl-fade{to{opacity:1}}
@keyframes frl-slide{to{opacity:1;transform:none}}
@keyframes frl-bar{to{transform:scaleX(1)}}
`;

/** 15 rev lights: 5 green, 5 red, 5 blue, lit one after another while accelerating. */
const LEDS = Array.from({ length: 15 }, (_, index) => ({
  color: index < 5 ? "#22e36b" : index < 10 ? "#ff2a2a" : "#3d7bff",
  delay: 1.95 + index * 0.085,
}));

const GEARS = [
  { gear: "5", from: 1.6, length: 0.55 },
  { gear: "6", from: 2.15, length: 0.6 },
  { gear: "7", from: 2.75, length: 2 },
];

function Flag({ url }: { url: string | null }) {
  return (
    <div className="frl-flag">
      <div className="frl-cloth">
        {/* eslint-disable-next-line @next/next/no-img-element -- local SVG flag */}
        {url ? <img src={url} alt="" draggable={false} /> : <div className="frl-checker" />}
        <div className="frl-shade" />
        <div className="frl-gloss" />
      </div>
    </div>
  );
}

/** Driver's-eye view: halo with centre pillar, cockpit rim in the team colour, steering wheel with rev lights. */
function Cockpit({ teamColor }: { teamColor: string }) {
  return (
    <>
      <svg viewBox="0 0 1000 360" preserveAspectRatio="xMidYMin slice" className="absolute inset-x-0 top-0 h-[34%] w-full" aria-hidden="true">
        <defs>
          <linearGradient id="frl-halo" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#050506" />
            <stop offset=".7" stopColor="#141518" />
            <stop offset="1" stopColor="#222428" />
          </linearGradient>
        </defs>
        <path d="M-40 360 C 40 120 220 44 500 40 C 780 44 960 120 1040 360 L 1040 0 L -40 0 Z" fill="url(#frl-halo)" />
        <path d="M-40 360 C 40 120 220 44 500 40 C 780 44 960 120 1040 360" fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="3" />
      </svg>
      <div className="absolute left-1/2 top-[8%] h-[54%] w-[clamp(22px,4.6vw,46px)] -translate-x-1/2" style={{ background: "linear-gradient(90deg,#050506,#1d1f23 45%,#0b0c0e)", clipPath: "polygon(30% 0,70% 0,100% 100%,0 100%)" }} />
      <svg viewBox="0 0 1000 420" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 h-[46%] w-full" aria-hidden="true">
        <defs>
          <linearGradient id="frl-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={teamColor} />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <linearGradient id="frl-carbon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1a1b1e" />
            <stop offset=".5" stopColor="#0c0d0f" />
            <stop offset="1" stopColor="#202226" />
          </linearGradient>
        </defs>
        <path d="M-20 420 L-20 150 C 120 170 250 220 340 300 L 380 420 Z" fill="url(#frl-body)" />
        <path d="M1020 420 L1020 150 C 880 170 750 220 660 300 L 620 420 Z" fill="url(#frl-body)" />
        <path d="M440 420 L 470 96 Q 500 70 530 96 L 560 420 Z" fill="url(#frl-carbon)" />
        <path d="M-20 150 C 120 170 250 220 340 300" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="3" />
        <path d="M1020 150 C 880 170 750 220 660 300" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="3" />
      </svg>
      <svg viewBox="0 0 640 300" className="absolute bottom-[-2%] left-1/2 w-[min(96vw,600px)] -translate-x-1/2" aria-hidden="true">
        <defs>
          <linearGradient id="frl-wheel" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a2c31" />
            <stop offset="1" stopColor="#0a0b0d" />
          </linearGradient>
          <linearGradient id="frl-grip" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#0d0e10" />
            <stop offset=".5" stopColor="#25272b" />
            <stop offset="1" stopColor="#0d0e10" />
          </linearGradient>
        </defs>
        <path d="M70 120 Q 70 70 120 66 L 520 66 Q 570 70 570 120 L 580 300 L 60 300 Z" fill="url(#frl-wheel)" />
        <path d="M18 150 Q 10 92 62 84 L 92 84 L 104 300 L 36 300 Q 22 230 18 150 Z" fill="url(#frl-grip)" />
        <path d="M622 150 Q 630 92 578 84 L 548 84 L 536 300 L 604 300 Q 618 230 622 150 Z" fill="url(#frl-grip)" />
        <path d="M120 67 L 520 67" stroke="rgba(255,255,255,.14)" strokeWidth="2" />
        {LEDS.map((led, index) => (
          <circle key={index} cx={152 + index * 24} cy="88" r="7" fill={led.color} className="frl-led" style={{ animationDelay: `${led.delay}s`, filter: `drop-shadow(0 0 6px ${led.color})` } as CSSProperties} />
        ))}
        <rect x="222" y="108" width="196" height="96" rx="8" fill="#050607" stroke="#2c2f34" strokeWidth="2" />
        <foreignObject x="222" y="108" width="196" height="96">
          <div className="frl-gear relative h-full w-full font-mono text-[56px] font-bold leading-none text-[#e8ff5a]">
            {GEARS.map((gear, index) => (
              <span key={gear.gear} style={{ animation: `${index === GEARS.length - 1 ? "frl-gearlast" : "frl-gear"} ${gear.length}s ${gear.from}s linear forwards` }}>{gear.gear}</span>
            ))}
          </div>
        </foreignObject>
        <circle cx="168" cy="140" r="15" fill="#c1121f" /><circle cx="168" cy="186" r="12" fill="#f2b705" />
        <circle cx="472" cy="140" r="15" fill="#1d4ed8" /><circle cx="472" cy="186" r="12" fill="#e5e7eb" />
        <rect x="140" y="222" width="60" height="18" rx="9" fill="#1f2125" /><rect x="440" y="222" width="60" height="18" rx="9" fill="#1f2125" />
      </svg>
    </>
  );
}

export default function StartIntro({ data }: { data: StartIntroData }) {
  const [state, setState] = useState<"play" | "out" | "done">("play");

  useEffect(() => {
    const element = document.getElementById("frl-intro");
    let seen = false;
    try { seen = Boolean(sessionStorage.getItem(SESSION_KEY)); } catch { /* private mode */ }
    if (element?.getAttribute("data-skip") === "1" || seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setState("done");
      return;
    }
    try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* private mode */ }
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const fade = window.setTimeout(() => setState("out"), DURATION_MS - 450);
    const end = window.setTimeout(() => setState("done"), DURATION_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(end);
      document.documentElement.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (state === "done") document.documentElement.style.overflow = "";
  }, [state]);

  if (state === "done") return null;

  const skip = () => setState("done");
  const teamColor = data.teamColor ?? "#2b2d31";

  return (
    <div id="frl-intro" role="dialog" aria-modal="true" aria-label={`Nächstes Rennen: ${data.name}`} className={state === "out" ? "frl-out" : undefined} onClick={skip} suppressHydrationWarning>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <script dangerouslySetInnerHTML={{ __html: guard }} />
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="frl-cloth-filter" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.006 0.018" numOctaves="2" seed="4" result="noise">
            <animate attributeName="baseFrequency" dur="1.6s" values="0.006 0.018;0.008 0.024;0.006 0.018" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="16" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      <div className="frl-board">
        <div className="frl-shake">
          <div className="frl-world">
            {data.heroMobileUrl || data.heroDesktopUrl ? (
              <>
                <picture>
                  {data.heroDesktopUrl ? <source media="(min-aspect-ratio: 1/1)" srcSet={data.heroDesktopUrl} /> : null}
                  {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed photo, preloaded during the flag */}
                  <img src={data.heroMobileUrl ?? data.heroDesktopUrl ?? ""} alt="" draggable={false} />
                </picture>
                <picture className="frl-blur absolute inset-0">
                  {data.heroDesktopUrl ? <source media="(min-aspect-ratio: 1/1)" srcSet={data.heroDesktopUrl} /> : null}
                  {/* eslint-disable-next-line @next/next/no-img-element -- blurred copy for the speed effect */}
                  <img src={data.heroMobileUrl ?? data.heroDesktopUrl ?? ""} alt="" draggable={false} />
                </picture>
              </>
            ) : (
              <div className="frl-asphalt" />
            )}
          </div>
          <Cockpit teamColor={teamColor} />
        </div>
      </div>

      <div className="frl-flagscene">
        <Flag url={data.flagUrl} />
        <div className="frl-cap">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/60">Runde {data.round}</p>
          <p className="mt-1 text-xl font-black uppercase italic tracking-tight">{data.name}</p>
        </div>
      </div>

      <div className="frl-title flex flex-col justify-end px-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:px-16 lg:pb-16">
        <div className="frl-title-in max-w-3xl">
          <div className="frl-bar mb-3 h-1.5 w-16" style={{ background: data.teamColor ?? "#e10600" }} />
          <div className="flex items-center gap-3">
            {data.flagUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local SVG flag
              <img src={data.flagUrl} alt="" className="h-5 w-[30px] object-cover ring-1 ring-white/30" draggable={false} />
            ) : null}
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-white/70">Runde {data.round}{data.leagueCode ? ` · ${data.leagueCode}` : ""}</p>
          </div>
          <h2 className="mt-2 text-[clamp(2rem,9vw,4.5rem)] font-black uppercase italic leading-[0.92] tracking-tight">{data.name}</h2>
          <p className="mt-2 text-sm text-white/80 lg:text-base">{[data.circuit, data.dateLabel].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); skip(); }}
        className="absolute right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-10 min-h-11 min-w-11 rounded-full px-4 text-sm font-semibold text-white/70 hover:text-white"
      >
        Überspringen
      </button>
    </div>
  );
}
