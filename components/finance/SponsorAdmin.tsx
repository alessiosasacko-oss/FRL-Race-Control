"use client";

import { useEffect, useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import {
  bookSponsorPayoutsAction,
  removeSponsorContractAction,
  saveSponsorAction,
  saveSponsorContractAction,
} from "@/lib/finance/sponsor-actions";
import {
  describeSponsorCondition,
  newSponsorConditionId,
  SPONSOR_CONDITION_KINDS,
  sponsorConditionInfo,
  type SponsorConditionKind,
} from "@/lib/finance/sponsors";
import { initialFinanceActionState } from "@/lib/finance/types";
import { BadgeEuro, Crown, Handshake, Minus, Pencil, Plus, Save, Trash2 } from "lucide-react";

const fieldClass = "form-control mt-2 min-h-11";
/** Calls onDone once the action reports success (closes inline editors without losing error messages). */
function useCloseOnSuccess(state: { status: string }, onDone?: () => void) {
  useEffect(() => {
    if (state.status === "success") onDone?.();
  }, [state, onDone]);
}

const euro = (value: string) => {
  try {
    return `${new Intl.NumberFormat("de-DE").format(BigInt(value || "0"))} €`;
  } catch {
    return "";
  }
};

export type SponsorView = { id: number; name: string; notes: string | null; active: boolean; contractCount: number };
export type ConditionView = { id: string; kind: SponsorConditionKind; amountEuro: string; maxPosition: number | null; leagueId: number | null };
export type ContractView = {
  id: number;
  sponsorId: number;
  sponsorName: string;
  sponsorActive: boolean;
  organizationId: number;
  tier: "MAIN" | "SECONDARY";
  notes: string | null;
  active: boolean;
  conditions: ConditionView[];
  paidEuro: string;
};
export type PayoutView = { key: string; organizationId: number; amountEuro: string; description: string; seasonEnd: boolean };
type League = { id: number; code: string };

/* ---------------------------------------------------------------- Sponsoren */

function SponsorForm({ sponsor, onDone }: { sponsor?: SponsorView; onDone?: () => void }) {
  const [state, action, pending] = useActionState(saveSponsorAction, initialFinanceActionState);
  useCloseOnSuccess(state, onDone);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
      {sponsor ? <input type="hidden" name="sponsorId" value={sponsor.id} /> : null}
      <label className="master-label">Sponsorname<input name="name" required minLength={2} maxLength={120} defaultValue={sponsor?.name ?? ""} placeholder="z. B. Petronas" className={fieldClass} /></label>
      <label className="master-label">Notiz (optional)<input name="notes" maxLength={500} defaultValue={sponsor?.notes ?? ""} placeholder="z. B. Vertrag bis Saisonende" className={fieldClass} /></label>
      <div className="flex items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="active" defaultChecked={sponsor?.active ?? true} className="size-5 accent-blue-500" />Aktiv</label>
        <button disabled={pending} className="wizard-primary-button min-h-11 px-5"><Save size={17} />{sponsor ? "Speichern" : "Anlegen"}</button>
      </div>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
    </form>
  );
}

export function SponsorCatalog({ sponsors }: { sponsors: SponsorView[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <section className="master-card min-w-0">
      <div className="flex items-start gap-3"><Handshake className="mt-1 text-sky-400" /><div><h2 className="text-lg font-bold text-white">Sponsoren</h2><p className="mt-1 text-sm text-slate-400">Einmal anlegen, danach beliebig vielen Teams als Haupt- oder Nebensponsor zuweisen.</p></div></div>
      <div className="mt-5 rounded-2xl border border-slate-800 p-4"><h3 className="mb-3 font-semibold text-white">Neuer Sponsor</h3><SponsorForm /></div>
      <ul className="mt-4 divide-y divide-slate-800">
        {sponsors.map((sponsor) => (
          <li key={sponsor.id} className="py-3">
            {editing === sponsor.id ? <SponsorForm sponsor={sponsor} onDone={() => setEditing(null)} /> : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className={`truncate font-bold ${sponsor.active ? "text-white" : "text-slate-500 line-through"}`}>{sponsor.name}</p>
                  <p className="text-xs text-slate-500">{sponsor.contractCount} Vertrag/Verträge{sponsor.notes ? ` · ${sponsor.notes}` : ""}</p>
                </div>
                <button type="button" onClick={() => setEditing(sponsor.id)} className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800" aria-label={`${sponsor.name} bearbeiten`}><Pencil size={16} /></button>
              </div>
            )}
          </li>
        ))}
        {sponsors.length === 0 ? <li className="py-3 text-sm text-slate-400">Noch keine Sponsoren angelegt.</li> : null}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------- Bedingungen */

type Row = ConditionView & { key: string };

const presets: Array<{ label: string; kind: SponsorConditionKind; maxPosition: number | null }> = [
  { label: "Grundbetrag", kind: "BASE", maxPosition: null },
  { label: "Rennsieg", kind: "RACE_FINISH", maxPosition: 1 },
  { label: "Podium", kind: "RACE_FINISH", maxPosition: 3 },
  { label: "Pole", kind: "POLE", maxPosition: null },
  { label: "Schnellste Runde", kind: "FASTEST_LAP", maxPosition: null },
  { label: "Fahrer-WM", kind: "DRIVER_CHAMPIONSHIP", maxPosition: 1 },
  { label: "Team-WM", kind: "TEAM_CHAMPIONSHIP", maxPosition: 3 },
  { label: "Gesamt-TCWM", kind: "GLOBAL_TEAM_CHAMPIONSHIP", maxPosition: 3 },
];

function ConditionRow({ row, leagues, onChange, onRemove }: { row: Row; leagues: League[]; onChange: (next: Row) => void; onRemove: () => void }) {
  const info = sponsorConditionInfo[row.kind];
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
      <input type="hidden" name="conditionId" value={row.id} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,6rem)_minmax(0,8rem)_auto] sm:items-start">
        <label className="master-label">Bedingung
          <select name="conditionKind" value={row.kind} onChange={(event) => {
            const kind = event.target.value as SponsorConditionKind;
            const next = sponsorConditionInfo[kind];
            onChange({ ...row, kind, maxPosition: next.needsPosition ? row.maxPosition ?? 1 : null, leagueId: next.perLeague ? row.leagueId : null });
          }} className={fieldClass}>
            {SPONSOR_CONDITION_KINDS.map((kind) => <option key={kind} value={kind}>{sponsorConditionInfo[kind].label}</option>)}
          </select>
        </label>
        <label className="master-label">Betrag €
          <input name="conditionAmountEuro" type="number" min="0" step="1" inputMode="numeric" required value={row.amountEuro} onChange={(event) => onChange({ ...row, amountEuro: event.target.value })} className={fieldClass} />
          <span className="mt-1 block min-h-4 normal-case tabular-nums text-slate-500">{euro(row.amountEuro)}</span>
        </label>
        <label className={`master-label ${info.needsPosition ? "" : "hidden sm:invisible sm:block"}`} aria-hidden={!info.needsPosition}>Bis Platz
          <input name="conditionMaxPosition" type="number" min="1" max="99" step="1" value={info.needsPosition ? row.maxPosition ?? 1 : ""} readOnly={!info.needsPosition} tabIndex={info.needsPosition ? 0 : -1} onChange={(event) => onChange({ ...row, maxPosition: Number(event.target.value) || 1 })} className={fieldClass} />
        </label>
        <label className={`master-label ${info.perLeague ? "" : "hidden sm:invisible sm:block"}`} aria-hidden={!info.perLeague}>Liga
          <select name="conditionLeagueId" value={info.perLeague ? row.leagueId ?? "" : ""} tabIndex={info.perLeague ? 0 : -1} onChange={(event) => onChange({ ...row, leagueId: event.target.value ? Number(event.target.value) : null })} className={fieldClass}>
            <option value="">Alle</option>
            {leagues.map((league) => <option key={league.id} value={league.id}>{league.code}</option>)}
          </select>
        </label>
        <button type="button" onClick={onRemove} aria-label="Bedingung entfernen" className="grid size-11 place-items-center self-end rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 sm:mt-6 sm:self-start"><Minus size={16} /></button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{info.hint}</p>
    </div>
  );
}

export function SponsorContractEditor({ sponsors, leagues, organizationId, seasonId, contract, onDone }: {
  sponsors: SponsorView[];
  leagues: League[];
  organizationId: number;
  seasonId: number;
  contract?: ContractView;
  onDone?: () => void;
}) {
  const [state, action, pending] = useActionState(saveSponsorContractAction, initialFinanceActionState);
  useCloseOnSuccess(state, onDone);
  const [rows, setRows] = useState<Row[]>(() => (contract?.conditions ?? []).map((condition) => ({ ...condition, key: condition.id })));
  const add = (preset: (typeof presets)[number]) => {
    const id = newSponsorConditionId();
    setRows((current) => [...current, { key: id, id, kind: preset.kind, amountEuro: "0", maxPosition: preset.maxPosition, leagueId: null }]);
  };
  const available = sponsors.filter((sponsor) => sponsor.active || sponsor.id === contract?.sponsorId);
  if (available.length === 0) return <p className="text-sm text-amber-300">Lege zuerst oben einen Sponsor an.</p>;
  return (
    <form action={action} className="space-y-4">
      {contract ? <input type="hidden" name="contractId" value={contract.id} /> : null}
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="seasonId" value={seasonId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="master-label">Sponsor
          <select name="sponsorId" defaultValue={contract?.sponsorId ?? available[0]?.id} required className={fieldClass}>
            {available.map((sponsor) => <option key={sponsor.id} value={sponsor.id}>{sponsor.name}</option>)}
          </select>
        </label>
        <label className="master-label">Art
          <select name="tier" defaultValue={contract?.tier ?? "SECONDARY"} className={fieldClass}>
            <option value="MAIN">Hauptsponsor</option>
            <option value="SECONDARY">Nebensponsor</option>
          </select>
        </label>
      </div>
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-sm font-bold text-white">Geld & Voraussetzungen</legend>
        {rows.map((row) => (
          <ConditionRow key={row.key} row={row} leagues={leagues}
            onChange={(next) => setRows((current) => current.map((item) => item.key === row.key ? next : item))}
            onRemove={() => setRows((current) => current.filter((item) => item.key !== row.key))} />
        ))}
        {rows.length === 0 ? <p className="text-sm text-slate-400">Noch keine Bedingung – füge unten hinzu, wofür der Sponsor zahlt.</p> : null}
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button key={preset.label} type="button" onClick={() => add(preset)} disabled={rows.length >= 30} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-500/40 px-3 text-sm font-bold text-blue-200 hover:bg-blue-500/10"><Plus size={14} />{preset.label}</button>
          ))}
        </div>
      </fieldset>
      <label className="master-label">Notiz (optional)<input name="notes" maxLength={500} defaultValue={contract?.notes ?? ""} className={fieldClass} /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="active" defaultChecked={contract?.active ?? true} className="size-5 accent-blue-500" />Vertrag aktiv</label>
      <FormMessage state={state} />
      <button disabled={pending} className="wizard-primary-button min-h-11 w-full"><Save size={17} />{contract ? "Vertrag speichern" : "Sponsor zuweisen"}</button>
    </form>
  );
}

/* ----------------------------------------------------------- Team-Karten */

function RemoveContract({ contractId }: { contractId: number }) {
  const [state, action, pending] = useActionState(removeSponsorContractAction, initialFinanceActionState);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" onClick={() => setConfirming(true)} aria-label="Vertrag entfernen" className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"><Trash2 size={15} /></button>;
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="contractId" value={contractId} />
      <button disabled={pending} className="min-h-10 rounded-xl bg-rose-600 px-3 text-sm font-bold text-white hover:bg-rose-500">Wirklich entfernen</button>
      <button type="button" onClick={() => setConfirming(false)} className="min-h-10 rounded-xl border border-slate-700 px-3 text-sm text-slate-300">Abbrechen</button>
      <FormMessage state={state} />
    </form>
  );
}

function ContractCard({ contract, sponsors, leagues, seasonId }: { contract: ContractView; sponsors: SponsorView[]; leagues: League[]; seasonId: number }) {
  const [editing, setEditing] = useState(false);
  const codes = new Map(leagues.map((league) => [league.id, league.code]));
  return (
    <li className={`rounded-xl border p-3 ${contract.active ? "border-slate-800" : "border-slate-800/60 opacity-60"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-bold text-white">
            {contract.tier === "MAIN" ? <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-black uppercase text-amber-300"><Crown size={12} />Hauptsponsor</span> : <span className="rounded-md bg-slate-700/50 px-2 py-0.5 text-xs font-black uppercase text-slate-300">Nebensponsor</span>}
            {contract.sponsorName}{contract.active ? "" : " · inaktiv"}
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-300">
            {contract.conditions.map((condition) => (
              <li key={condition.id} className="flex justify-between gap-3"><span className="min-w-0">{describeSponsorCondition({ ...condition, amountEuro: BigInt(condition.amountEuro) }, codes)}</span><span className="shrink-0 font-bold tabular-nums text-emerald-300">{euro(condition.amountEuro)}</span></li>
            ))}
            {contract.conditions.length === 0 ? <li className="text-slate-500">Keine Bedingungen</li> : null}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Bisher ausgezahlt: <span className="font-bold text-slate-300">{euro(contract.paidEuro)}</span></p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setEditing((value) => !value)} aria-label="Vertrag bearbeiten" className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><Pencil size={15} /></button>
          <RemoveContract contractId={contract.id} />
        </div>
      </div>
      {editing ? <div className="mt-4 border-t border-slate-800 pt-4"><SponsorContractEditor sponsors={sponsors} leagues={leagues} organizationId={contract.organizationId} seasonId={seasonId} contract={contract} onDone={() => setEditing(false)} /></div> : null}
    </li>
  );
}

export function TeamSponsorCard({ team, contracts, sponsors, leagues, seasonId }: {
  team: { id: number; name: string; shortName: string; color: string };
  contracts: ContractView[];
  sponsors: SponsorView[];
  leagues: League[];
  seasonId: number;
}) {
  const [adding, setAdding] = useState(false);
  const main = contracts.filter((contract) => contract.tier === "MAIN");
  const secondary = contracts.filter((contract) => contract.tier === "SECONDARY");
  return (
    <article className="master-card min-w-0">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl font-black text-white" style={{ backgroundColor: team.color }}>{team.shortName.slice(0, 3)}</span>
        <div className="min-w-0 flex-1"><h3 className="truncate font-bold text-white">{team.name}</h3><p className="text-xs text-slate-500">{main.length} Haupt · {secondary.length} Neben</p></div>
        <button type="button" onClick={() => setAdding((value) => !value)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-500/40 px-3 text-sm font-bold text-blue-200 hover:bg-blue-500/10"><Plus size={14} />Sponsor</button>
      </div>
      {adding ? <div className="mt-4 rounded-2xl border border-blue-500/25 p-4"><SponsorContractEditor sponsors={sponsors} leagues={leagues} organizationId={team.id} seasonId={seasonId} onDone={() => setAdding(false)} /></div> : null}
      <ul className="mt-4 space-y-3">
        {[...main, ...secondary].map((contract) => <ContractCard key={contract.id} contract={contract} sponsors={sponsors} leagues={leagues} seasonId={seasonId} />)}
        {contracts.length === 0 && !adding ? <li className="text-sm text-slate-500">Noch keine Sponsoren.</li> : null}
      </ul>
    </article>
  );
}

/* ---------------------------------------------------------- Auszahlung */

export function SponsorPayoutPanel({ seasonId, due, dueSeasonEnd, teamNames }: { seasonId: number; due: PayoutView[]; dueSeasonEnd: PayoutView[]; teamNames: Record<number, string> }) {
  const [state, action, pending] = useActionState(bookSponsorPayoutsAction, initialFinanceActionState);
  const [seasonEnd, setSeasonEnd] = useState(false);
  const shown = seasonEnd ? [...due, ...dueSeasonEnd] : due;
  const total = shown.reduce((sum, payout) => sum + BigInt(payout.amountEuro), BigInt(0));
  return (
    <section className="master-card min-w-0">
      <div className="flex items-start gap-3"><BadgeEuro className="mt-1 text-emerald-400" /><div><h2 className="text-lg font-bold text-white">Fällige Sponsorgelder</h2><p className="mt-1 text-sm text-slate-400">Berechnet aus veröffentlichten Ergebnissen. Jede Prämie wird nur einmal gebucht – du kannst nach jedem Rennwochenende einfach erneut auszahlen.</p></div></div>
      <ul className="mt-5 max-h-96 divide-y divide-slate-800 overflow-y-auto rounded-2xl border border-slate-800">
        {shown.map((payout) => (
          <li key={payout.key} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0"><span className="font-bold text-white">{teamNames[payout.organizationId] ?? "Team"}</span><span className="text-slate-400"> · {payout.description}</span>{payout.seasonEnd ? <span className="ml-2 rounded bg-violet-500/15 px-1.5 text-xs font-bold text-violet-300">Saisonende</span> : null}</span>
            <span className="shrink-0 font-black tabular-nums text-emerald-300">+{euro(payout.amountEuro)}</span>
          </li>
        ))}
        {shown.length === 0 ? <li className="px-3 py-4 text-sm text-slate-400">Aktuell ist nichts fällig.</li> : null}
      </ul>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="seasonId" value={seasonId} />
        <label className="flex min-h-11 items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/5 px-3 py-2 text-sm text-slate-300">
          <input type="checkbox" name="includeSeasonEnd" checked={seasonEnd} onChange={(event) => setSeasonEnd(event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-violet-500" />
          <span>Saison ist beendet – auch Fahrer-WM, Team-WM und Gesamt-TCWM auszahlen{dueSeasonEnd.length > 0 ? ` (${dueSeasonEnd.length} offen)` : ""}. Erst anhaken, wenn die Tabellen final sind.</span>
        </label>
        <FormMessage state={state} />
        <button disabled={pending || shown.length === 0} className="wizard-primary-button min-h-11 w-full"><BadgeEuro size={17} />{shown.length > 0 ? `${shown.length} Zahlung(en) über ${euro(total.toString())} buchen` : "Nichts zu buchen"}</button>
      </form>
    </section>
  );
}
