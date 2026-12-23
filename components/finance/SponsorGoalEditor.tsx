"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  newSponsorConditionId,
  SPONSOR_CONDITION_KINDS,
  sponsorConditionInfo,
  type SponsorConditionKind,
} from "@/lib/finance/sponsors";

const fieldClass = "form-control mt-2 min-h-11 w-full";

export type GoalRow = { key: string; id: string; kind: SponsorConditionKind; maxPosition: string; leagueId: string; amount: string };
type League = { id: number; code: string };

export const quickGoals: Array<{ label: string; kind: SponsorConditionKind; maxPosition: number | null }> = [
  { label: "KWM", kind: "TEAM_CHAMPIONSHIP", maxPosition: 1 },
  { label: "TCWM", kind: "GLOBAL_TEAM_CHAMPIONSHIP", maxPosition: 1 },
  { label: "Fahrer-WM", kind: "DRIVER_CHAMPIONSHIP", maxPosition: 1 },
  { label: "Rennsieg", kind: "RACE_FINISH", maxPosition: 1 },
  { label: "Podium", kind: "RACE_FINISH", maxPosition: 3 },
  { label: "Pole", kind: "POLE", maxPosition: null },
  { label: "Schnellste Runde", kind: "FASTEST_LAP", maxPosition: null },
  { label: "Grundbetrag", kind: "BASE", maxPosition: null },
];

export const kindOptionLabel: Record<SponsorConditionKind, string> = {
  BASE: "Grundbetrag (einmalig)",
  RACE_FINISH: "Rennergebnis (pro Rennen)",
  POLE: "Pole Position (pro Quali)",
  FASTEST_LAP: "Schnellste Runde (pro Rennen)",
  DRIVER_CHAMPIONSHIP: "Fahrer-WM (Saisonende)",
  TEAM_CHAMPIONSHIP: "KWM – Konstrukteurs-WM (Saisonende)",
  GLOBAL_TEAM_CHAMPIONSHIP: "TCWM – Teamchef-WM gesamt (Saisonende)",
};

export function newGoal(kind: SponsorConditionKind, maxPosition: number | null): GoalRow {
  const id = newSponsorConditionId();
  return { key: id, id, kind, maxPosition: maxPosition ? String(maxPosition) : "", leagueId: "", amount: "" };
}

/** The goal rows as the server actions expect them. */
export function goalPayload(goals: GoalRow[]) {
  return goals.map((goal) => ({
    id: goal.id,
    kind: goal.kind,
    amountMillions: goal.amount,
    maxPosition: sponsorConditionInfo[goal.kind].needsPosition ? goal.maxPosition : "",
    leagueId: sponsorConditionInfo[goal.kind].perLeague ? goal.leagueId : "",
  }));
}

/**
 * Goals and money of one sponsor. The inputs carry form names, so the edit
 * dialog can post them as a form; the bulk page reads the state instead.
 */
export default function SponsorGoalEditor({ goals, onChange, leagues, compact = false }: { goals: GoalRow[]; onChange: (goals: GoalRow[]) => void; leagues: League[]; compact?: boolean }) {
  const update = (key: string, patch: Partial<GoalRow>) => onChange(goals.map((goal) => goal.key === key ? { ...goal, ...patch } : goal));
  return (
    <div className="space-y-3">
      {goals.map((goal) => {
        const info = sponsorConditionInfo[goal.kind];
        return (
          <div key={goal.key} className={`rounded-2xl border border-slate-800 bg-slate-950/40 ${compact ? "p-2.5" : "p-3"}`}>
            <input type="hidden" name="goalId" value={goal.id} />
            {!info.needsPosition ? <input type="hidden" name="goalMaxPosition" value="" /> : null}
            {!info.perLeague ? <input type="hidden" name="goalLeagueId" value="" /> : null}
            <div className="flex flex-wrap items-end gap-3">
              <label className="master-label min-w-[12rem] flex-[2_1_12rem]">Ziel
                <select name="goalKind" value={goal.kind} onChange={(event) => {
                  const kind = event.target.value as SponsorConditionKind;
                  update(goal.key, { kind, maxPosition: sponsorConditionInfo[kind].needsPosition ? goal.maxPosition || "1" : "", leagueId: sponsorConditionInfo[kind].perLeague ? goal.leagueId : "" });
                }} className={fieldClass}>
                  {SPONSOR_CONDITION_KINDS.map((kind) => <option key={kind} value={kind}>{kindOptionLabel[kind]}</option>)}
                </select>
              </label>
              {info.needsPosition ? (
                <label className="master-label w-24 flex-none">Platz
                  <input name="goalMaxPosition" type="number" min="1" max="99" required value={goal.maxPosition} onChange={(event) => update(goal.key, { maxPosition: event.target.value })} className={`${fieldClass} text-center`} />
                </label>
              ) : null}
              {info.perLeague ? (
                <label className="master-label w-28 flex-none">Liga
                  <select name="goalLeagueId" value={goal.leagueId} onChange={(event) => update(goal.key, { leagueId: event.target.value })} className={fieldClass}>
                    <option value="">Alle</option>
                    {leagues.map((league) => <option key={league.id} value={league.id}>{league.code}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="master-label w-36 flex-none">Betrag (Mio. €)
                <input name="goalAmountMillions" inputMode="decimal" required value={goal.amount} onChange={(event) => update(goal.key, { amount: event.target.value })} placeholder="30" className={`${fieldClass} text-right tabular-nums`} />
              </label>
              <button type="button" onClick={() => onChange(goals.filter((item) => item.key !== goal.key))} aria-label="Ziel entfernen" className="grid size-11 flex-none place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-30"><Trash2 size={16} /></button>
            </div>
            {compact ? null : <p className="mt-2 text-xs text-slate-500">{info.needsPosition && info.seasonEnd ? `P${Number(goal.maxPosition) || 1} oder besser zählt. ` : ""}{info.hint}</p>}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {quickGoals.map((quick) => (
          <button key={quick.label} type="button" disabled={goals.length >= 30} onClick={() => onChange([...goals, newGoal(quick.kind, quick.maxPosition)])} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-blue-500/40 px-3 text-sm font-bold text-blue-200 hover:bg-blue-500/10"><Plus size={14} />{quick.label}</button>
        ))}
      </div>
    </div>
  );
}
