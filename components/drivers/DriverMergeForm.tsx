"use client";

import { useActionState } from "react";
import { GitMerge, Loader2 } from "lucide-react";
import { mergeDriverAction, type DriverMergeState } from "@/lib/drivers/merge-actions";

type Option = { id: number; label: string; suggested: boolean };

const initial: DriverMergeState = { status: "idle", message: "" };

/** Admin: merges this (duplicate) driver into the real one. */
export default function DriverMergeForm({ driverId, driverLabel, options }: { driverId: number; driverLabel: string; options: Option[] }) {
  const [state, action, pending] = useActionState(mergeDriverAction.bind(null, driverId), initial);
  const suggested = options.filter((option) => option.suggested);
  const others = options.filter((option) => !option.suggested);
  return (
    <form action={action} className="space-y-4">
      <p className="text-sm leading-6 text-slate-300">
        Ist <strong className="text-white">{driverLabel}</strong> doppelt angelegt? Wähle den richtigen Fahrer. Alle Ergebnisse, WM-Punkte, Saisonzuordnungen, Strafen, Finanzen und Archiv-Einträge wandern zu ihm, die Tabellen werden neu berechnet und dieser doppelte Eintrag wird gelöscht. Bild, Discord- und Twitch-Verknüpfung werden übernommen, wenn der richtige Fahrer noch keine hat.
      </p>
      <label className="block">
        <span className="text-sm font-semibold text-white">Richtiger Fahrer</span>
        <select name="targetId" required defaultValue={suggested[0]?.id ?? ""} className="form-control mt-1.5 min-h-11 w-full">
          <option value="" disabled>Fahrer wählen …</option>
          {suggested.length ? (
            <optgroup label="Ähnlicher Name">
              {suggested.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </optgroup>
          ) : null}
          <optgroup label="Alle Fahrer">
            {others.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </optgroup>
        </select>
      </label>
      <label className="flex min-h-11 items-start gap-3 text-sm text-slate-300">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-5 shrink-0 accent-[#1460FF]" />
        <span>Ich habe geprüft, dass es dieselbe Person ist. {driverLabel} wird danach gelöscht.</span>
      </label>
      {state.status === "error" ? <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{state.message}</p> : null}
      <button type="submit" disabled={pending} className="wizard-primary-button min-h-11 w-full sm:w-auto">
        {pending ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <GitMerge size={17} aria-hidden="true" />}
        {pending ? "Wird zusammengeführt …" : "Zusammenführen"}
      </button>
    </form>
  );
}
