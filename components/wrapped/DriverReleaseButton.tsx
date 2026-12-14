"use client";

import { useActionState, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Send, Undo2 } from "lucide-react";
import { releaseDriverWrappedAction, withdrawDriverWrappedAction, type WrappedActionState } from "@/lib/wrapped/actions";

const initial: WrappedActionState = { status: "idle", message: "" };

type DriverReleaseButtonProps = {
  seasonId: string;
  driverId: number;
  driverName: string;
  released: boolean;
};

/**
 * Releases one driver's Wrapped. First tap asks, second tap releases and notifies –
 * so a stray tap on the phone never sends a notification.
 */
export default function DriverReleaseButton({ seasonId, driverId, driverName, released }: DriverReleaseButtonProps) {
  const [releaseState, release, releasing] = useActionState(releaseDriverWrappedAction, initial);
  const [withdrawState, withdraw, withdrawing] = useActionState(withdrawDriverWrappedAction, initial);
  const [asking, setAsking] = useState(false);
  const state = releaseState.status !== "idle" ? releaseState : withdrawState;
  const busy = releasing || withdrawing;

  // The question closes by itself if nobody confirms.
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 5000);
    return () => window.clearTimeout(timer);
  }, [asking]);

  const base = "flex min-h-16 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-sm font-bold transition";

  return (
    <>
      {released ? (
        <form action={withdraw} onSubmit={() => setAsking(false)}>
          <input type="hidden" name="seasonId" value={seasonId} />
          <input type="hidden" name="driverId" value={driverId} />
          {asking ? (
            <button className={`${base} w-28 border-amber-500/60 bg-amber-500/15 px-2 text-amber-100`} disabled={busy}>
              {withdrawing ? <Loader2 size={16} className="animate-spin" /> : <Undo2 size={16} />}
              Zurückziehen?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              aria-label={`${driverName}: freigegeben – tippen zum Zurückziehen`}
              title="Freigegeben – tippen zum Zurückziehen"
              className={`${base} w-12 border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:border-emerald-400`}
            >
              <CheckCircle2 size={18} />
            </button>
          )}
        </form>
      ) : (
        <form action={release} onSubmit={() => setAsking(false)}>
          <input type="hidden" name="seasonId" value={seasonId} />
          <input type="hidden" name="driverId" value={driverId} />
          {asking ? (
            <button className={`${base} w-28 border-[var(--color-primary)] bg-[var(--color-primary)] px-2 text-white`} disabled={busy}>
              {releasing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Freigeben?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              aria-label={`Wrapped von ${driverName} einzeln freigeben`}
              title="Einzeln freigeben"
              className={`${base} w-12 border-slate-800 bg-[var(--color-card)] text-slate-400 hover:border-slate-600 hover:text-white`}
            >
              <Send size={18} />
            </button>
          )}
        </form>
      )}
      {state.status === "error" ? (
        <p role="alert" className="basis-full text-sm text-red-300">
          {state.message}
        </p>
      ) : null}
    </>
  );
}
