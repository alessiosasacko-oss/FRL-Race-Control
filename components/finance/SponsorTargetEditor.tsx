"use client";

import { Target } from "lucide-react";
import { SPONSOR_TARGET_KINDS, sponsorTargetInfo, type SponsorTargetKind } from "@/lib/finance/sponsor-targets";

const fieldClass = "form-control mt-2 min-h-11 w-full";

export type TargetDraft = { kind: SponsorTargetKind | ""; count: string; position: string; leagues: string; rival: string; text: string; budget: string; penalty: string };

export const emptyTarget: TargetDraft = { kind: "", count: "", position: "", leagues: "", rival: "", text: "", budget: "", penalty: "" };

/** The draft as the server actions expect it. */
export function targetPayload(target: TargetDraft) {
  return { kind: target.kind, count: target.count, position: target.position, leagues: target.leagues, rival: target.rival, text: target.text, budgetMillions: target.budget, penaltyMillions: target.penalty };
}

/**
 * Season target of a sponsor: what the team must reach, the budget and what
 * is lost when missed. Inputs carry form names for the edit dialog.
 */
export default function SponsorTargetEditor({ target, onChange, rivals = [] }: { target: TargetDraft; onChange: (target: TargetDraft) => void; rivals?: string[] }) {
  const info = target.kind ? sponsorTargetInfo[target.kind] : null;
  const set = (patch: Partial<TargetDraft>) => onChange({ ...target, ...patch });
  const listId = `rivals-${rivals.length}`;
  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/40 p-3">
      <input type="hidden" name="targetKind" value={target.kind} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="master-label sm:col-span-2">Art des Ziels
          <select value={target.kind} onChange={(event) => set({ kind: event.target.value as TargetDraft["kind"] })} className={fieldClass}>
            <option value="">Kein Saisonziel</option>
            {SPONSOR_TARGET_KINDS.map((kind) => <option key={kind} value={kind}>{sponsorTargetInfo[kind].label}</option>)}
          </select>
        </label>
        {info ? (
          <>
            <label className="master-label sm:col-span-2">Ziel wie in der Sponsorenliste
              <input name="targetText" value={target.text} onChange={(event) => set({ text: event.target.value })} maxLength={200} placeholder={info.example} className={fieldClass} />
            </label>
            {info.count ? (
              <label className="master-label">{info.count}
                <input name="targetCount" type="number" inputMode="numeric" min="1" value={target.count} onChange={(event) => set({ count: event.target.value })} required className={`${fieldClass} tabular-nums`} />
              </label>
            ) : <input type="hidden" name="targetCount" value="" />}
            {info.position ? (
              <label className="master-label">{info.position}
                <input name="targetPosition" type="number" inputMode="numeric" min="1" max="99" value={target.position} onChange={(event) => set({ position: event.target.value })} required className={`${fieldClass} tabular-nums`} />
              </label>
            ) : <input type="hidden" name="targetPosition" value="" />}
            {info.leagues ? (
              <label className="master-label">Anzahl Ligen
                <input name="targetLeagues" type="number" inputMode="numeric" min="1" max="12" value={target.leagues} onChange={(event) => set({ leagues: event.target.value })} required className={`${fieldClass} tabular-nums`} />
              </label>
            ) : <input type="hidden" name="targetLeagues" value="" />}
            {info.rival ? (
              <label className="master-label">Sponsor des anderen Teams
                <input name="targetRival" list={listId} value={target.rival} onChange={(event) => set({ rival: event.target.value })} required placeholder="z. B. Schnitzery" className={fieldClass} />
                <datalist id={listId}>{rivals.map((name) => <option key={name} value={name} />)}</datalist>
              </label>
            ) : <input type="hidden" name="targetRival" value="" />}
            <label className="master-label">Budget (Mio. €)
              <input name="targetBudget" inputMode="decimal" value={target.budget} onChange={(event) => set({ budget: event.target.value })} placeholder="120" className={`${fieldClass} text-right tabular-nums`} />
            </label>
            <label className="master-label">Verlust bei Verfehlen (Mio. €)
              <input name="targetPenalty" inputMode="decimal" value={target.penalty} onChange={(event) => set({ penalty: event.target.value })} placeholder="60" className={`${fieldClass} text-right tabular-nums`} />
            </label>
          </>
        ) : null}
      </div>
      {info ? (
        <p className="flex items-start gap-2 text-xs text-slate-400"><Target size={14} className="mt-0.5 shrink-0 text-sky-300" />{target.kind === "MANUAL" ? "Dieses Ziel kann die App nicht selbst prüfen – du hakst es am Ende von Hand ab." : "Der Status wird live aus Ergebnissen und Tabellen berechnet."}</p>
      ) : null}
    </div>
  );
}
