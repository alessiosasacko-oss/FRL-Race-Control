"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import { RefreshCw } from "lucide-react";
import { runDiscordSyncAction, type DiscordSyncActionState } from "@/lib/discord/member-sync-actions";

const initialState: DiscordSyncActionState = { status: "idle", message: "" };

/**
 * Small top-bar button for admins: asks Discord again for every member and updates
 * everything – roles, leagues, teams, cockpits, team principals, names and avatars.
 */
export default function DiscordRefreshButton() {
  const [state, action, pending] = useActionState(runDiscordSyncAction, initialState);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (state.status === "idle") return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 8_000);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <form action={action} className="relative">
      <button
        type="submit"
        disabled={pending}
        aria-label="Alle Discord-Rollen neu abfragen und aktualisieren"
        title="Alle Discord-Rollen neu abfragen und aktualisieren"
        className="topbar-action flex size-11 items-center justify-center rounded-md border transition disabled:opacity-70"
      >
        <RefreshCw size={18} className={pending ? "animate-spin" : undefined} />
      </button>
      {pending ? (
        <p role="status" className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-64 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-300 shadow-2xl">Frage alle Discord-Rollen ab …</p>
      ) : visible && state.message ? (
        <p role="status" onClick={() => setVisible(false)} className={`absolute right-0 top-[calc(100%+0.5rem)] z-50 w-72 cursor-pointer rounded-xl border bg-slate-950 p-3 text-xs shadow-2xl ${state.status === "error" ? "border-rose-500/50 text-rose-200" : "border-emerald-500/40 text-emerald-200"}`}>{state.message}</p>
      ) : null}
    </form>
  );
}
