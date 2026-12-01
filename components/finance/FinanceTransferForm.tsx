"use client";

import { useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { bookTeamTransferAction } from "@/lib/finance/actions";
import { formatMarketValue } from "@/lib/finance/market-values";
import { initialFinanceActionState } from "@/lib/finance/types";
import { ArrowRightLeft, Save } from "lucide-react";

type Props = {
  context: { leagueId: number; seasonId: number };
  teams: Array<{ id: number; name: string }>;
  drivers: Array<{ id: number; name: string; marketValueEuro?: string | null }>;
};

const kinds = [
  { value: "PURCHASE", label: "Fahrerkauf / Verkauf (Marktwert)", hint: "Das kaufende Team zahlt den Marktwert. Verkauft ein anderes Team den Fahrer, bekommt dieses das Geld." },
  { value: "RELEASE_FEE", label: "Ablöse", hint: "Das neue Team zahlt die Ablöse an das bisherige Team." },
  { value: "TERMINATION", label: "Vertragsauflösung", hint: "Das Team zahlt die Auflösungsgebühr. Optional bekommt ein anderes Team eine Entschädigung." },
  { value: "OTHER", label: "Sonstige Transfergebühr", hint: "Freie Transferzahlung, optional an ein anderes Team." },
] as const;

const fieldClass = "form-control mt-2 min-h-11";

export default function FinanceTransferForm({ context, teams, drivers }: Props) {
  const [state, action, pending] = useActionState(bookTeamTransferAction, initialFinanceActionState);
  const [kind, setKind] = useState<(typeof kinds)[number]["value"]>("PURCHASE");
  const [payer, setPayer] = useState(String(teams[0]?.id ?? ""));
  const [amount, setAmount] = useState("");
  const [driverId, setDriverId] = useState("");
  const selectedDriver = drivers.find((driver) => String(driver.id) === driverId);
  // Fahrerkauf: den hinterlegten Marktwert als Betrag übernehmen.
  const applyMarketValue = (nextKind: string, nextDriverId: string) => {
    const driver = drivers.find((entry) => String(entry.id) === nextDriverId);
    if (nextKind === "PURCHASE" && driver?.marketValueEuro) setAmount(driver.marketValueEuro);
  };
  const current = kinds.find((entry) => entry.value === kind) ?? kinds[0];
  const receiverRequired = kind === "RELEASE_FEE";
  const payerLabel = kind === "PURCHASE" ? "Kaufendes Team (zahlt)" : kind === "RELEASE_FEE" ? "Neues Team (zahlt Ablöse)" : "Zahlendes Team";
  const receiverLabel = kind === "PURCHASE" ? "Verkaufendes Team (bekommt Geld, optional)" : kind === "RELEASE_FEE" ? "Bisheriges Team (bekommt Ablöse)" : "Empfangendes Team (optional)";
  let amountHint = "";
  try {
    amountHint = amount ? `${new Intl.NumberFormat("de-DE").format(BigInt(amount.replace(/\D/g, "") || "0"))} €` : "";
  } catch {
    amountHint = "";
  }
  return (
    <section className="master-card min-w-0">
      <div className="flex items-start gap-3">
        <ArrowRightLeft className="mt-1 text-amber-400" />
        <div>
          <h2 className="text-lg font-bold text-white">Transfer buchen</h2>
          <p className="mt-1 text-sm text-slate-400">Fahrerkauf, Ablöse oder Vertragsauflösung. Bei zwei Teams wird beim einen abgezogen und beim anderen gutgeschrieben.</p>
        </div>
      </div>
      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="leagueId" value={context.leagueId} />
        <input type="hidden" name="seasonId" value={context.seasonId} />
        <label className="master-label">Art
          <select name="kind" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); applyMarketValue(event.target.value, driverId); }} className={fieldClass}>
            {kinds.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
          <span className="mt-1 block normal-case text-slate-500">{current.hint}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="master-label">{payerLabel}
            <select name="payerOrganizationId" value={payer} onChange={(event) => setPayer(event.target.value)} required className={fieldClass}>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <label className="master-label">{receiverLabel}
            <select name="receiverOrganizationId" defaultValue="" required={receiverRequired} className={fieldClass}>
              <option value="">{receiverRequired ? "Team wählen" : "Kein Team"}</option>
              {teams.filter((team) => String(team.id) !== payer).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="master-label">Fahrer {kind === "PURCHASE" ? "" : "(optional)"}
            <select name="driverId" value={driverId} onChange={(event) => { setDriverId(event.target.value); applyMarketValue(kind, event.target.value); }} className={fieldClass}>
              <option value="">Kein Fahrerbezug</option>
              {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}{driver.marketValueEuro ? ` · ${formatMarketValue(driver.marketValueEuro)}` : ""}</option>)}
            </select>
            {selectedDriver ? <span className="mt-1 block normal-case text-slate-500">Marktwert: {selectedDriver.marketValueEuro ? formatMarketValue(selectedDriver.marketValueEuro) : "noch nicht festgelegt"}</span> : null}
          </label>
          <label className="master-label">Betrag in €
            <input name="amountEuro" type="number" min="1" step="1" inputMode="numeric" required value={amount} onChange={(event) => setAmount(event.target.value)} className={fieldClass} />
            <span className="mt-1 block min-h-4 normal-case tabular-nums text-slate-500">{amountHint}</span>
          </label>
        </div>
        <label className="master-label">Notiz (optional)
          <input name="note" maxLength={300} placeholder="z. B. Wechsel zur Saisonmitte" className={fieldClass} />
        </label>
        <FormMessage state={state} />
        <button disabled={pending || teams.length === 0} className="wizard-primary-button min-h-11 w-full"><Save size={17} />Transfer buchen</button>
      </form>
    </section>
  );
}
