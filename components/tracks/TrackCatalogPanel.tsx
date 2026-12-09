"use client";

import { PackagePlus } from "lucide-react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import CountryFlag from "@/components/ui/CountryFlag";
import { applyTrackCatalogAction, type TrackCatalogState } from "@/lib/tracks/actions";

const initial: TrackCatalogState = { status: "idle", message: "" };

export type CatalogPreviewRow = { name: string; countryCode: string; lengthKm: number; lapCount: number; smZones: number | null; corners: number; primaryColor: string; secondaryColor: string; status: "neu" | "ergänzen" | "fertig"; detail: string };

/** Admin → Strecken: preview and apply the FRL track package (all F1 25 circuits). */
export default function TrackCatalogPanel({ rows }: { rows: CatalogPreviewRow[] }) {
  const [state, apply, applying] = useActionState(applyTrackCatalogAction, initial);
  const todo = rows.filter((row) => row.status !== "fertig").length;
  return (
    <section aria-labelledby="track-catalog-title" className="master-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl bg-emerald-500/15 p-3 text-emerald-300"><PackagePlus size={22} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2 id="track-catalog-title" className="text-xl font-black">Streckenpaket F1 25</h2>
            <p className="mt-1 text-sm text-slate-400">Alle 24 Strecken, Madring (Saison-2026-Paket) und 3 Reverse-Layouts mit offiziellem Namen, Land, Länge, Runden für 50 % Renndistanz im Game, SM-Zonen (Straight Mode 2026), längste Gerade, Pole-Seite, Pitlane-Verlust, Kurven, Debütjahr und Landesfarben. Vorhandene Strecken werden erkannt (auch unter Namen wie „Baku“) und nur ergänzt – deine Einträge, Bilder und Layouts bleiben.</p>
          </div>
        </div>
        <form action={apply}>
          <button type="submit" disabled={applying || todo === 0} className="wizard-primary-button min-h-11">{applying ? "Wird übernommen …" : todo ? `${todo} Strecken übernehmen` : "Alles vollständig"}</button>
        </form>
      </div>
      <FormMessage state={state} />
      <details className="mt-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-300">Vorschau anzeigen</summary>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {rows.map((row) => (
            <li key={row.name} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2">
              <span aria-hidden="true" className="h-9 w-2 shrink-0 rounded-full" style={{ background: `linear-gradient(${row.primaryColor}, ${row.secondaryColor})` }} />
              <CountryFlag countryCode={row.countryCode} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{row.name}</span>
                <span className="block truncate text-xs text-slate-400">{row.lengthKm.toLocaleString("de-DE")} km · {row.lapCount} Runden (50 %) · {row.smZones == null ? "SM offen" : `${row.smZones} SM`}{row.detail ? ` · ${row.detail}` : ""}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${row.status === "neu" ? "bg-emerald-500/15 text-emerald-300" : row.status === "ergänzen" ? "bg-amber-500/15 text-amber-300" : "bg-slate-500/15 text-slate-400"}`}>{row.status}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
