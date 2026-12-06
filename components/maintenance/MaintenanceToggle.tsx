"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { Construction, X } from "lucide-react";
import { toggleMaintenanceAction, type MaintenanceActionState } from "@/lib/maintenance/actions";

const initialState: MaintenanceActionState = { status: "idle", message: "" };

/** Top-bar switch for Inhaber, Co-Inhaber and Race-Control Staff: maintenance page on/off for everyone else. */
export default function MaintenanceToggle({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(toggleMaintenanceAction, initialState);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={enabled ? "Wartungsmodus ist an – beenden" : "Wartungsmodus starten"}
        title={enabled ? "Wartungsmodus ist an" : "Wartungsmodus starten"}
        className={`flex size-11 items-center justify-center rounded-md border transition ${enabled ? "border-amber-400/70 bg-amber-500/20 text-amber-200" : "topbar-action"}`}
      >
        <Construction size={18} className={enabled ? "animate-pulse" : undefined} />
      </button>
      {open ? (
        <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-80 rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <p className="font-black text-white">{enabled ? "Wartungsmodus ist an" : "Wartungsmodus starten"}</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Schließen" className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-800"><X size={15} /></button>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {enabled
              ? "Alle außer Inhaber, Co-Inhaber und Head of FRL Race Control sehen gerade die Update-Seite."
              : "Alle außer Inhaber, Co-Inhaber und Head of FRL Race Control sehen dann nur noch „Race Control wird aktualisiert“. Ihr könnt in Ruhe testen."}
          </p>
          <form action={action} className="mt-3 space-y-3">
            <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
            {state.status === "error" ? <p className="text-xs text-rose-300">{state.message}</p> : null}
            <button disabled={pending} className={`min-h-11 w-full rounded-xl px-4 text-sm font-black text-white disabled:opacity-60 ${enabled ? "bg-emerald-600 hover:bg-emerald-500" : "bg-amber-600 hover:bg-amber-500"}`}>
              {pending ? "Einen Moment …" : enabled ? "Wartungsmodus beenden" : "Wartungsmodus starten"}
            </button>
          </form>
          <Link href="/admin/wartung" onClick={() => setOpen(false)} className="mt-3 block text-center text-xs font-bold text-sky-300 hover:underline">Text & Hintergrund einstellen</Link>
        </div>
      ) : null}
    </div>
  );
}
