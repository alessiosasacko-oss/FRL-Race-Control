"use client";

import { useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { saveFinanceRulesAction } from "@/lib/finance/actions";
import { initialFinanceActionState } from "@/lib/finance/types";
import { Minus, Plus, Save, Scale, TrendingDown, TrendingUp } from "lucide-react";

export type EditableFinanceRules = {
  defaultStartBalanceEuro: string;
  participationFeeBps: number;
  superLicensePerPointEuro: string;
  poleRewardEuro: string;
  fastestLapRewardEuro: string;
  fastestLapMaxPosition: number;
  dnfFeeEuro: string;
  dsqFeeEuro: string;
  pitRetirementFeeEuro: string;
  frontWingDamageFeeEuro: string;
  underfloorDamageFeeEuro: string;
  sidepodDamageFeeEuro: string;
  rearWingDamageFeeEuro: string;
  positionRewards: string[];
  penaltyPointThresholds: Array<{ points: number; amountEuro: string }>;
  teamChampionshipRewards: string[];
  ruleViolationFines: Array<{ label: string; amountEuro: string }>;
};

type Props = {
  context: { leagueId: number; seasonId: number; leagueCode: string; seasonName: string };
  rules: EditableFinanceRules;
  ruleVersion: number;
};

const fieldClass = "form-control mt-2 min-h-11";
const euroFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

function euroHint(value: string): string {
  const digits = value.replace(/[^\d-]/g, "");
  if (!digits || digits === "-") return "";
  try {
    return `${euroFormat.format(BigInt(digits))} €`;
  } catch {
    return "";
  }
}

let rowCounter = 0;
function rowKey(): string {
  rowCounter += 1;
  return `row-${rowCounter}`;
}

function EuroInput({ name, label, value, required = true }: { name: string; label: string; value: string; required?: boolean }) {
  const [current, setCurrent] = useState(value);
  return (
    <label className="master-label min-w-0">
      {label}
      <input name={name} type="number" step="1" min="0" inputMode="numeric" value={current} onChange={(event) => setCurrent(event.target.value)} required={required} className={fieldClass} />
      <span className="mt-1 block min-h-4 normal-case tabular-nums text-slate-500">{euroHint(current)}</span>
    </label>
  );
}

function RowButton({ onClick, label, kind }: { onClick: () => void; label: string; kind: "add" | "remove" }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={kind === "add"
      ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-500/40 px-4 text-sm font-bold text-blue-200 hover:bg-blue-500/10"
      : "grid size-11 shrink-0 place-items-center self-end rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"}>
      {kind === "add" ? <><Plus size={16} />{label}</> : <Minus size={16} />}
    </button>
  );
}

function PlacementList({ name, title, hint, initial, addLabel, max }: { name: string; title: string; hint: string; initial: string[]; addLabel: string; max: number }) {
  const [rows, setRows] = useState(() => initial.map((value) => ({ key: rowKey(), value })));
  return (
    <fieldset className="min-w-0 rounded-2xl border border-slate-800 p-4">
      <legend className="px-2 text-sm font-bold text-white">{title}</legend>
      <p className="mb-3 text-xs text-slate-500">{hint}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row, index) => (
          <div key={row.key} className="flex min-w-0 items-start gap-2">
            <div className="min-w-0 flex-1"><EuroInput name={name} label={`P${index + 1}`} value={row.value} /></div>
            {index === rows.length - 1 && rows.length > 1 ? <div className="pt-6"><RowButton kind="remove" label={`P${index + 1} entfernen`} onClick={() => setRows((current) => current.slice(0, -1))} /></div> : null}
          </div>
        ))}
      </div>
      {rows.length < max ? <div className="mt-3"><RowButton kind="add" label={addLabel} onClick={() => setRows((current) => [...current, { key: rowKey(), value: "0" }])} /></div> : null}
    </fieldset>
  );
}

function ThresholdList({ initial }: { initial: Array<{ points: number; amountEuro: string }> }) {
  const [rows, setRows] = useState(() => initial.map((row) => ({ key: rowKey(), ...row })));
  return (
    <fieldset className="min-w-0 rounded-2xl border border-slate-800 p-4">
      <legend className="px-2 text-sm font-bold text-white">Bußgelder durch Penalty Points</legend>
      <p className="mb-3 text-xs text-slate-500">Wird einmal pro Saison fällig, sobald ein Fahrer die PP-Grenze erreicht.</p>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.key} className="grid min-w-0 grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-start gap-2">
            <label className="master-label">Ab PP<input name="ppPoints" type="number" min="1" step="1" defaultValue={row.points} required className={fieldClass} /></label>
            <EuroInput name="ppAmountEuro" label="Bußgeld €" value={row.amountEuro} />
            <div className="pt-6"><RowButton kind="remove" label="PP-Grenze entfernen" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} /></div>
          </div>
        ))}
        {rows.length === 0 ? <p className="text-sm text-slate-400">Keine PP-Bußgelder aktiv.</p> : null}
      </div>
      {rows.length < 10 ? <div className="mt-3"><RowButton kind="add" label="PP-Grenze hinzufügen" onClick={() => setRows((current) => [...current, { key: rowKey(), points: (current.at(-1)?.points ?? 0) + 4, amountEuro: "0" }])} /></div> : null}
    </fieldset>
  );
}

function ViolationList({ initial }: { initial: Array<{ label: string; amountEuro: string }> }) {
  const [rows, setRows] = useState(() => initial.map((row) => ({ key: rowKey(), ...row })));
  return (
    <fieldset className="min-w-0 rounded-2xl border border-slate-800 p-4">
      <legend className="px-2 text-sm font-bold text-white">Bußgelder durch Regelverstöße (FIA-Regelwerk)</legend>
      <p className="mb-3 text-xs text-slate-500">Diese Liste steht bei „Manuelle Buchung → Regelverstoß“ zur Auswahl und füllt Betrag und Grund automatisch aus.</p>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.key} className="grid min-w-0 grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto]">
            <label className="master-label">Regelverstoß<input name="fineLabel" defaultValue={row.label} maxLength={120} required placeholder="z. B. Unentschuldigt gefehlt" className={fieldClass} /></label>
            <EuroInput name="fineAmountEuro" label="Bußgeld €" value={row.amountEuro} />
            <div className="sm:pt-6"><RowButton kind="remove" label="Regelverstoß entfernen" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} /></div>
          </div>
        ))}
        {rows.length === 0 ? <p className="text-sm text-slate-400">Noch keine Regelverstöße hinterlegt.</p> : null}
      </div>
      {rows.length < 60 ? <div className="mt-3"><RowButton kind="add" label="Regelverstoß hinzufügen" onClick={() => setRows((current) => [...current, { key: rowKey(), label: "", amountEuro: "0" }])} /></div> : null}
    </fieldset>
  );
}

export default function FinanceRulesForm({ context, rules, ruleVersion }: Props) {
  const [state, action, pending] = useActionState(saveFinanceRulesAction, initialFinanceActionState);
  const [feePercent, setFeePercent] = useState(String(rules.participationFeeBps / 100));
  const feeBps = Math.round(Number(feePercent.replace(",", ".")) * 100);
  return (
    <details className="master-card min-w-0 xl:col-span-2">
      <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-bold text-white">
        <Scale className="text-violet-400" />
        <span>Finanzregeln bearbeiten <span className="font-normal text-slate-400">· FRL {context.leagueCode} · {context.seasonName} · {ruleVersion ? `Version ${ruleVersion}` : "Standardwerte"}</span></span>
      </summary>
      <form action={action} className="mt-5 space-y-6 border-t border-slate-800 pt-5">
        <input type="hidden" name="leagueId" value={context.leagueId} />
        <input type="hidden" name="seasonId" value={context.seasonId} />
        <input type="hidden" name="participationFeeBps" value={Number.isFinite(feeBps) ? feeBps : ""} />

        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-wider text-emerald-300"><TrendingUp size={18} />Einnahmen</h3>
          <div className="grid gap-4 md:grid-cols-3">
            <EuroInput name="poleRewardEuro" label="Pole Position im Qualifying" value={rules.poleRewardEuro} />
            <EuroInput name="fastestLapRewardEuro" label="Schnellste Rennrunde" value={rules.fastestLapRewardEuro} />
            <label className="master-label">Schnellste Runde zählt bis Platz
              <input name="fastestLapMaxPosition" type="number" min="0" max="99" step="1" defaultValue={rules.fastestLapMaxPosition} required className={fieldClass} />
              <span className="mt-1 block normal-case text-slate-500">12 = nur Top 12 · 0 = jede Platzierung</span>
            </label>
          </div>
          <PlacementList name="positionRewards" title="Rennplatzierung" hint="Plätze ohne Eintrag bekommen kein Preisgeld." initial={rules.positionRewards} addLabel="Platz hinzufügen" max={40} />
          <PlacementList name="teamChampionshipRewards" title="Teamchef-WM Platzierungen" hint="Wird bei der Team-WM-Endauszahlung am Saisonende gebucht." initial={rules.teamChampionshipRewards} addLabel="Platz hinzufügen" max={40} />
        </section>

        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-wider text-rose-300"><TrendingDown size={18} />Ausgaben</h3>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="master-label">Teilnahmegebühr pro Fahrer (% vom Konto)
              <input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={feePercent} onChange={(event) => setFeePercent(event.target.value)} required className={fieldClass} />
              <span className="mt-1 block normal-case text-slate-500">1,5 = 1,5 % des Kontostands vor dem Rennen</span>
            </label>
            <EuroInput name="superLicensePerPointEuro" label="Superlizenz pro erzieltem Punkt" value={rules.superLicensePerPointEuro} />
            <p className="self-center rounded-xl border border-slate-800 p-3 text-xs text-slate-400">Fahrerkauf = Marktwert des Fahrers. Gebucht wird im Transfermarkt, Marktwerte ebenfalls dort.</p>
          </div>
          <fieldset className="min-w-0 rounded-2xl border border-slate-800 p-4">
            <legend className="px-2 text-sm font-bold text-white">Erhaltene Schäden & Ausfälle</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <EuroInput name="dnfFeeEuro" label="DNF" value={rules.dnfFeeEuro} />
              <EuroInput name="underfloorDamageFeeEuro" label="Unterboden" value={rules.underfloorDamageFeeEuro} />
              <EuroInput name="sidepodDamageFeeEuro" label="Seitenkasten" value={rules.sidepodDamageFeeEuro} />
              <EuroInput name="rearWingDamageFeeEuro" label="Heckflügel" value={rules.rearWingDamageFeeEuro} />
              <EuroInput name="frontWingDamageFeeEuro" label="Frontflügel" value={rules.frontWingDamageFeeEuro} />
              <EuroInput name="dsqFeeEuro" label="DSQ" value={rules.dsqFeeEuro} />
              <EuroInput name="pitRetirementFeeEuro" label="Box aufgeben" value={rules.pitRetirementFeeEuro} />
            </div>
          </fieldset>
          <ThresholdList initial={rules.penaltyPointThresholds} />
          <ViolationList initial={rules.ruleViolationFines} />
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <EuroInput name="defaultStartBalanceEuro" label="Startkontostand neuer Teams" value={rules.defaultStartBalanceEuro} />
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-800 px-3 text-sm text-slate-300 md:col-span-2 md:self-center">
            <input type="checkbox" name="applyToAllLeagues" defaultChecked className="size-5 accent-blue-500" />
            Für alle Ligen dieser Saison übernehmen (F1–F6)
          </label>
        </section>

        <div className="space-y-3">
          <p className="text-xs text-slate-500">Speichern legt eine neue Regelversion an. Bereits abgerechnete Rennen behalten ihre alten Beträge, außer du gleichst sie bewusst mit der aktuellen Regelversion neu ab.</p>
          <FormMessage state={state} />
          <button disabled={pending || !Number.isFinite(feeBps)} className="wizard-primary-button min-h-11 w-full"><Save size={17} />Finanzregeln speichern</button>
        </div>
      </form>
    </details>
  );
}
