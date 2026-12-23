"use client";

import { useActionState } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import { resyncTeamPrincipalChampionshipAction, type TeamWmResyncState } from "@/lib/championship/team-principal-actions";

const initial: TeamWmResyncState = { status: "idle", message: "" };

/** Admin: recount the Gesamt-Team-WM of the shown season from all published results. */
export default function TeamWmResyncButton({ seasonId }: { seasonId: number }) {
  const [state, action, pending] = useActionState(resyncTeamPrincipalChampionshipAction, initial);
  return (
    <form action={action} className="flex min-w-0 flex-col gap-1">
      <input type="hidden" name="seasonId" value={seasonId} />
      <button disabled={pending} className="wizard-secondary-button min-h-11" title="Zählt alle veröffentlichten Ergebnisse dieser Saison neu – ohne Benachrichtigungen">
        {pending ? <Loader2 size={17} className="animate-spin" /> : <RefreshCcw size={17} />}
        Neu berechnen
      </button>
      {state.status !== "idle" ? <p role="status" className={`max-w-xs text-xs ${state.status === "success" ? "text-emerald-300" : "text-rose-300"}`}>{state.message}</p> : null}
    </form>
  );
}
