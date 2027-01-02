"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { isStaleBuildError, reloadForNewBuild } from "@/lib/pwa/stale-build";

/**
 * Shown instead of a white screen when a page crashes. After an app update
 * it reloads by itself (new version); otherwise it offers to try again.
 */
export default function AppErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [updating, setUpdating] = useState(false);
  useEffect(() => {
    if (isStaleBuildError(error) && reloadForNewBuild()) setUpdating(true);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-1 items-center justify-center bg-[#070709] p-6 text-white">
      <div className="w-full max-w-sm text-center">
        <p className="text-2xl font-black tracking-tight">{updating ? "Neue Version wird geladen …" : "Das hat nicht geklappt"}</p>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          {updating
            ? "FRL Race Control wurde aktualisiert. Die Seite lädt gleich neu."
            : "Die Seite konnte nicht geladen werden. Meist hilft es, es gleich noch einmal zu versuchen."}
        </p>
        {updating ? null : (
          <div className="mt-6 grid gap-2">
            <button type="button" onClick={() => reset()} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#1460FF] px-5 font-bold text-white">
              <RefreshCw size={17} aria-hidden="true" /> Nochmal versuchen
            </button>
            <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-full border border-white/15 px-5 text-sm font-semibold text-slate-200">
              Seite neu laden
            </button>
          </div>
        )}
        {error.digest ? <p className="mt-4 text-[11px] text-slate-600">Fehler-ID {error.digest}</p> : null}
      </div>
    </main>
  );
}
