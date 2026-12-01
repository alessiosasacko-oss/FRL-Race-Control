"use client";

import { useMemo, useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { saveLeagueMarketValuesAction } from "@/lib/finance/market-value-actions";
import { formatMarketRange, isWithinRange, parseMillions, toMillionsInput } from "@/lib/finance/market-values";
import { initialFinanceActionState } from "@/lib/finance/types";
import { Save, Wand2 } from "lucide-react";

type Driver = { id: number; name: string; number: number; teamName: string | null; valueEuro: string | null };
type League = { id: number; code: string; name: string; color: string | null; minEuro: string | null; maxEuro: string | null; drivers: Driver[] };

const inputClass = "form-control min-h-11 w-full text-right tabular-nums";

export default function MarketValueEditor({ league }: { league: League }) {
  const [state, action, pending] = useActionState(saveLeagueMarketValuesAction, initialFinanceActionState);
  const [min, setMin] = useState(toMillionsInput(league.minEuro));
  const [max, setMax] = useState(toMillionsInput(league.maxEuro));
  const [values, setValues] = useState<Record<number, string>>(() => Object.fromEntries(league.drivers.map((driver) => [driver.id, toMillionsInput(driver.valueEuro)])));
  const minEuro = parseMillions(min);
  const maxEuro = parseMillions(max);
  const rangeValid = minEuro !== "invalid" && maxEuro !== "invalid" && !(minEuro !== null && maxEuro !== null && minEuro > maxEuro);
  const color = league.color ?? "#3b82f6";

  const status = useMemo(() => {
    let missing = 0;
    let problems = 0;
    for (const driver of league.drivers) {
      const value = parseMillions(values[driver.id]);
      if (value === null) missing += 1;
      else if (value === "invalid" || (rangeValid && !isWithinRange(value, minEuro as bigint | null, maxEuro as bigint | null))) problems += 1;
    }
    return { missing, problems };
  }, [league.drivers, values, rangeValid, minEuro, maxEuro]);

  const fillMissing = () => {
    if (!rangeValid || minEuro === null) return;
    setValues((current) => Object.fromEntries(league.drivers.map((driver) => [driver.id, current[driver.id]?.trim() ? current[driver.id] : toMillionsInput(minEuro as bigint)])));
  };

  return (
    <details className="master-card min-w-0" open={league.drivers.length > 0 && status.missing === league.drivers.length}>
      <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-3">
        <span className="grid h-9 min-w-12 place-items-center rounded-lg px-2 text-sm font-black text-black" style={{ backgroundColor: color }}>{league.code}</span>
        <span className="font-bold text-white">{league.name}</span>
        <span className="text-sm text-slate-400">{formatMarketRange(league.minEuro, league.maxEuro)} · {league.drivers.length} Fahrer{status.missing > 0 ? ` · ${status.missing} ohne Wert` : ""}</span>
      </summary>
      <form action={action} className="mt-5 space-y-4 border-t border-slate-800 pt-5">
        <input type="hidden" name="leagueId" value={league.id} />
        <div className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,10rem)_minmax(0,1fr)] sm:items-end">
          <label className="master-label">Marktwert von (Mio. €)<input name="minMillions" inputMode="decimal" value={min} onChange={(event) => setMin(event.target.value)} placeholder="8" className={`${inputClass} mt-2`} /></label>
          <label className="master-label">bis (Mio. €)<input name="maxMillions" inputMode="decimal" value={max} onChange={(event) => setMax(event.target.value)} placeholder="12" className={`${inputClass} mt-2`} /></label>
          <button type="button" onClick={fillMissing} disabled={!rangeValid || minEuro === null || status.missing === 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-500/40 px-4 text-sm font-bold text-blue-200 hover:bg-blue-500/10 disabled:opacity-40"><Wand2 size={16} />Fahrer ohne Wert auf Minimum setzen</button>
        </div>
        {!rangeValid ? <p className="text-sm font-semibold text-rose-300">Die Spanne ist ungültig – „von“ muss kleiner oder gleich „bis“ sein.</p> : null}

        {league.drivers.length > 0 ? (
          <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
            {league.drivers.map((driver) => {
              const raw = values[driver.id] ?? "";
              const parsed = parseMillions(raw);
              const bad = parsed === "invalid" || (parsed !== null && rangeValid && !isWithinRange(parsed, minEuro as bigint | null, maxEuro as bigint | null));
              return (
                <li key={driver.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] items-center gap-3 px-3 py-2">
                  <input type="hidden" name="driverId" value={driver.id} />
                  <input type="hidden" name="driverName" value={driver.name} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white"><span className="mr-2 text-slate-500 tabular-nums">#{driver.number}</span>{driver.name}</p>
                    <p className="truncate text-xs text-slate-500">{driver.teamName ?? "Kein Team"}</p>
                  </div>
                  <label className="flex items-center gap-2">
                    <span className="sr-only">Marktwert von {driver.name} in Mio. €</span>
                    <input name="marketValue" inputMode="decimal" value={raw} onChange={(event) => setValues((current) => ({ ...current, [driver.id]: event.target.value }))} placeholder="–" aria-invalid={bad} className={`${inputClass} ${bad ? "border-rose-500 text-rose-200" : ""}`} />
                    <span className="shrink-0 text-xs text-slate-500">Mio.</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-slate-400">In dieser Liga sind noch keine aktiven Fahrer.</p>}

        <FormMessage state={state} />
        <button disabled={pending || !rangeValid || status.problems > 0} className="wizard-primary-button min-h-11 w-full"><Save size={17} />{status.problems > 0 ? `${status.problems} Wert(e) außerhalb der Spanne` : `FRL ${league.code} speichern`}</button>
      </form>
    </details>
  );
}
