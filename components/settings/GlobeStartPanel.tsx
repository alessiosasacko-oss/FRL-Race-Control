"use client";

import { useEffect, useState } from "react";
import { Globe2 } from "lucide-react";
import { GLOBE_START_COOKIE, GLOBE_START_OFF } from "@/lib/intro/globe-start";

/** Per device: rotating earth while loading + intro to the next race, or the plain FRL loading screen. */
export default function GlobeStartPanel() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(!document.cookie.split("; ").includes(`${GLOBE_START_COOKIE}=${GLOBE_START_OFF}`));
  }, []);

  const toggle = () => {
    const next = !on;
    document.cookie = next
      ? `${GLOBE_START_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${GLOBE_START_COOKIE}=${GLOBE_START_OFF}; path=/; max-age=31536000; samesite=lax`;
    setOn(next);
  };

  return (
    <section className="master-card">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-sky-500/15 p-3 text-sky-300"><Globe2 size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold text-white">Start-Animation</h2>
          <p className="mt-1 text-sm text-slate-400">Beim Öffnen läuft die Startampel, danach fliegt die Erde zum Land deines nächsten Rennens. Ausgeschaltet kommt der normale Ladebildschirm ohne Intro. Gilt für dieses Gerät.</p>
        </div>
      </div>
      <button type="button" role="switch" aria-checked={on} onClick={toggle} className="mt-4 flex min-h-11 w-full items-center justify-between gap-4 rounded-xl border border-slate-800 px-4 text-left sm:w-auto sm:min-w-[20rem]">
        <span className="text-sm font-bold text-white">{on ? "Eingeschaltet" : "Ausgeschaltet"}</span>
        <span className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${on ? "bg-sky-500" : "bg-slate-700"}`}>
          <span className={`absolute size-5 rounded-full bg-white transition ${on ? "left-6" : "left-1"}`} />
        </span>
      </button>
    </section>
  );
}
