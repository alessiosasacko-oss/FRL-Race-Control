"use client";

import { useActionState } from "react";
import { Loader2, MinusCircle, Sparkles, X } from "lucide-react";
import { addGlobalAdjustmentAction, addGlobalJokerAction, removeGlobalAdjustmentAction, removeGlobalJokerAction, type TeamWmResyncState } from "@/lib/championship/team-principal-actions";

const initial: TeamWmResyncState = { status: "idle", message: "" };

type Joker = { id: number; round: number; raceName: string; organizationName: string; color: string | null };

function RemoveJoker({ joker }: { joker: Joker }) {
  const [state, action, pending] = useActionState(removeGlobalJokerAction, initial);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="jokerId" value={joker.id} />
      <button disabled={pending} aria-label={`Joker von ${joker.organizationName} in R${joker.round} entfernen`} title={state.status === "error" ? state.message : "Joker entfernen"} className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300">
        {pending ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />}
      </button>
    </form>
  );
}

type Adjustment = { id: number; organizationName: string; color: string | null; points: number; reason: string };

function RemoveAdjustment({ adjustment }: { adjustment: Adjustment }) {
  const [state, action, pending] = useActionState(removeGlobalAdjustmentAction, initial);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="adjustmentId" value={adjustment.id} />
      <button disabled={pending} aria-label={`Korrektur für ${adjustment.organizationName} entfernen`} title={state.status === "error" ? state.message : "Korrektur entfernen"} className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300">
        {pending ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />}
      </button>
    </form>
  );
}

const formatPoints = (value: number) => `${value > 0 ? "+" : ""}${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(value)}`;

/** Admin: Punktabzug oder Korrektur only in the Gesamt-Team-WM. */
export function GlobalAdjustmentPanel({ seasonId, organizations, adjustments }: { seasonId: number; organizations: Array<{ id: number; name: string }>; adjustments: Adjustment[] }) {
  const [state, action, pending] = useActionState(addGlobalAdjustmentAction, initial);
  return (
    <section className="surface-panel min-w-0 space-y-4 p-4 sm:p-5" aria-labelledby="adjustment-title">
      <div>
        <h2 id="adjustment-title" className="flex items-center gap-2 text-lg font-black text-white"><MinusCircle size={18} className="text-rose-300" aria-hidden="true" />Punktabzug &amp; Korrekturen</h2>
        <p className="mt-1 text-sm text-slate-400">Zählt nur in der Gesamt-Team-WM, z. B. −30 Punkte wegen Team-Strafpunkten.</p>
      </div>
      <form action={action} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_7rem] lg:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1.4fr)_auto]">
        <input type="hidden" name="seasonId" value={seasonId} />
        <label className="min-w-0"><span className="sr-only">Team</span>
          <select name="organizationId" required defaultValue="" className="form-control min-h-11 w-full">
            <option value="" disabled>Team wählen</option>
            {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </select>
        </label>
        <label className="min-w-0"><span className="sr-only">Punkte</span>
          <input name="points" required inputMode="decimal" placeholder="-30" className="form-control min-h-11 w-full text-right tabular-nums" />
        </label>
        <label className="min-w-0 sm:col-span-2 lg:col-span-1"><span className="sr-only">Grund</span>
          <input name="reason" required minLength={3} maxLength={200} placeholder="Grund, z. B. Team-Strafpunkte nach Kanada" className="form-control min-h-11 w-full" />
        </label>
        <button disabled={pending} className="wizard-primary-button min-h-11 px-5 sm:col-span-2 lg:col-span-1">{pending ? <Loader2 size={17} className="animate-spin" /> : <MinusCircle size={17} />}Eintragen</button>
      </form>
      {state.status !== "idle" ? <p role="status" className={`text-sm ${state.status === "success" ? "text-emerald-300" : "text-rose-300"}`}>{state.message}</p> : null}
      {adjustments.length > 0 ? (
        <ul className="grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {adjustments.map((adjustment) => (
            <li key={adjustment.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-700 bg-white/[0.03] px-3 py-1.5">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: adjustment.color ?? "#94A3B8" }} />
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-white">{adjustment.organizationName} <span className={adjustment.points < 0 ? "text-rose-300" : "text-emerald-300"}>{formatPoints(adjustment.points)}</span></strong>
                <span className="block truncate text-xs text-slate-400">{adjustment.reason}</span>
              </span>
              <RemoveAdjustment adjustment={adjustment} />
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Keine Korrekturen in dieser Saison.</p>}
    </section>
  );
}

/** Admin: enter which team played its joker on which weekend (double points in the Gesamt-Team-WM only). */
export default function GlobalJokerPanel({ weekends, organizations, jokers }: {
  weekends: Array<{ id: number; round: number; name: string }>;
  organizations: Array<{ id: number; name: string }>;
  jokers: Joker[];
}) {
  const [state, action, pending] = useActionState(addGlobalJokerAction, initial);
  return (
    <section className="surface-panel min-w-0 space-y-4 p-4 sm:p-5" aria-labelledby="joker-title">
      <div>
        <h2 id="joker-title" className="flex items-center gap-2 text-lg font-black text-white"><Sparkles size={18} className="text-amber-300" aria-hidden="true" />Joker</h2>
        <p className="mt-1 text-sm text-slate-400">Setzt ein Team an einem Rennwochenende seinen Joker, zählen seine Hauptrennen-Punkte dieses Wochenendes in der Gesamt-Team-WM doppelt (Sprint einfach). Liga-Tabellen bleiben unverändert.</p>
      </div>
      <form action={action} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="min-w-0"><span className="sr-only">Rennwochenende</span>
          <select name="raceId" required defaultValue="" className="form-control min-h-11 w-full">
            <option value="" disabled>Rennwochenende wählen</option>
            {weekends.map((weekend) => <option key={weekend.id} value={weekend.id}>R{String(weekend.round).padStart(2, "0")} · {weekend.name}</option>)}
          </select>
        </label>
        <label className="min-w-0"><span className="sr-only">Team</span>
          <select name="organizationId" required defaultValue="" className="form-control min-h-11 w-full">
            <option value="" disabled>Team wählen</option>
            {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </select>
        </label>
        <button disabled={pending} className="wizard-primary-button min-h-11 px-5">{pending ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}Joker eintragen</button>
      </form>
      {state.status !== "idle" ? <p role="status" className={`text-sm ${state.status === "success" ? "text-emerald-300" : "text-rose-300"}`}>{state.message}</p> : null}
      {jokers.length > 0 ? (
        <ul className="grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {jokers.map((joker) => (
            <li key={joker.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-1.5">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: joker.color ?? "#FFD24A" }} />
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-white">{joker.organizationName}</strong>
                <span className="block truncate text-xs text-slate-400">R{String(joker.round).padStart(2, "0")} · {joker.raceName}</span>
              </span>
              <RemoveJoker joker={joker} />
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Noch kein Joker in dieser Saison.</p>}
    </section>
  );
}
