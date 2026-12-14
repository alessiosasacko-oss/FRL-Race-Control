"use client";

import { useActionState } from "react";
import { EyeOff, Loader2, Send } from "lucide-react";
import { publishWrappedAction, unpublishWrappedAction, type WrappedActionState } from "@/lib/wrapped/actions";

const initial: WrappedActionState = { status: "idle", message: "" };

type WrappedPublishPanelProps = {
  seasonId: string;
  seasonName: string;
  published: boolean;
  finished: boolean;
  driverCount: number;
  /** Drivers already released one by one. */
  releasedCount?: number;
};

export default function WrappedPublishPanel({ seasonId, seasonName, published, finished, driverCount, releasedCount = 0 }: WrappedPublishPanelProps) {
  const [publishState, publish, publishing] = useActionState(publishWrappedAction, initial);
  const [unpublishState, unpublish, unpublishing] = useActionState(unpublishWrappedAction, initial);
  const state = publishState.status !== "idle" ? publishState : unpublishState;

  return (
    <section className="surface-panel p-5">
      {published ? (
        <>
          <h2 className="text-lg font-black text-white">Veröffentlicht</h2>
          <p className="mt-1 text-sm text-slate-400">
            Alle Fahrer von {seasonName} sehen ihr FRL Wrapped im Profil und wurden benachrichtigt. Den Rückblick auf die ganze Saison sehen alle unter „FRL Wrapped“.
          </p>
          <form action={unpublish} className="mt-4">
            <input type="hidden" name="seasonId" value={seasonId} />
            <button className="wizard-secondary-button" disabled={unpublishing}>
              {unpublishing ? <Loader2 size={17} className="animate-spin" /> : <EyeOff size={17} />}
              Wieder verbergen
            </button>
          </form>
        </>
      ) : (
        <>
          <h2 className="text-lg font-black text-white">Noch nicht veröffentlicht</h2>
          <p className="mt-1 text-sm text-slate-400">
            Gerade sieht nur das Team die Vorschau. Mit „Veröffentlichen“ bekommen alle {driverCount} Fahrer ihr Wrapped (Fahrer mit App-Konto auch eine
            Benachrichtigung), und der Rückblick auf die ganze Saison wird für alle sichtbar.
            {releasedCount > 0 ? ` ${releasedCount} ${releasedCount === 1 ? "Fahrer ist" : "Fahrer sind"} schon einzeln freigegeben und werden nicht doppelt benachrichtigt.` : ""}
          </p>
          {!finished ? (
            <p className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              Die Saison läuft laut Kalender noch. Veröffentliche erst, wenn alle Rennen gewertet sind.
            </p>
          ) : null}
          <form action={publish} className="mt-4 space-y-3">
            <input type="hidden" name="seasonId" value={seasonId} />
            <label className="flex cursor-pointer gap-3 text-sm text-slate-200">
              <input type="checkbox" name="confirm" required className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]" />
              Alle Ergebnisse von {seasonName} sind veröffentlicht und korrekt.
            </label>
            <button className="wizard-primary-button" disabled={publishing}>
              {publishing ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
              Veröffentlichen
            </button>
          </form>
        </>
      )}
      {state.status !== "idle" ? (
        <p
          role="status"
          className={`mt-4 text-sm ${state.status === "success" ? "text-emerald-300" : "text-red-300"}`}
        >
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
