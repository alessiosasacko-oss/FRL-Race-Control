"use client";

import { useActionState, useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, Gauge, ListOrdered, Plus, Save, Timer, Trash2 } from "lucide-react";
import { saveArchiveRaceAction, type ArchiveActionState } from "@/lib/archive/actions";
import { defaultArchivePoints, parseArchivePosition } from "@/lib/archive/rows";
import type { ArchiveEditRace } from "@/lib/archive/edit";

type Row = { key: number; position: string; driver: string; team: string; points: string; pole: boolean; fastestLap: boolean };
type Tab = "qualifying" | "race";

const initialState: ArchiveActionState = { status: "idle", message: "" };
let nextKey = 1;

function toRows(race: ArchiveEditRace): Row[] {
  return race.rows.map((row) => ({
    key: nextKey++,
    position: row.position !== null ? String(row.position) : row.status,
    driver: row.driverName,
    team: row.team ?? "",
    // Points that match the standard table stay empty, so moving a driver recalculates them.
    points: row.points === defaultArchivePoints(row.position) ? "" : String(row.points),
    pole: row.pole,
    fastestLap: row.fastestLap,
  }));
}

/**
 * Editor for one former race in the season archive: Qualifying (the archive only keeps the pole)
 * and Rennen (classification with team, points and fastest lap), switched with two buttons.
 */
export default function ArchiveRaceEditor({ race, drivers, teams, accent }: { race: ArchiveEditRace; drivers: string[]; teams: string[]; accent: string }) {
  const [tab, setTab] = useState<Tab>("race");
  const [rows, setRows] = useState<Row[]>(() => toRows(race));
  const [dirty, setDirty] = useState(false);
  const [state, action, pending] = useActionState(saveArchiveRaceAction, initialState);
  const listId = useId();

  useEffect(() => {
    if (state.status === "success") setDirty(false);
  }, [state]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (next: Row[]) => { setRows(next); setDirty(true); };
  const update = (key: number, patch: Partial<Row>) => change(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const move = (index: number, by: number) => {
    const target = index + by;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    change(next);
  };
  // Order of the list = finishing order: classified drivers get 1, 2, 3 …; DNF/DNS/DSQ stay.
  const renumber = () => {
    let position = 0;
    change(rows.map((row) => (parseArchivePosition(row.position)?.position === null && row.position.trim() ? row : { ...row, position: String(++position) })));
  };
  const setOnly = (field: "pole" | "fastestLap", key: number | null) =>
    change(rows.map((row) => (field === "pole" ? { ...row, pole: row.key === key } : { ...row, fastestLap: row.key === key })));

  const named = rows.filter((row) => row.driver.trim());
  const poleKey = rows.find((row) => row.pole)?.key ?? null;
  const payload = useMemo(() => JSON.stringify(rows.map((row) => ({
    season: "", league: "", round: "", race: "",
    position: row.position, driver: row.driver, team: row.team, pole: row.pole, fastestLap: row.fastestLap, points: row.points,
  }))), [rows]);

  return (
    <form action={action} className="min-w-0" style={{ "--league-color": accent } as CSSProperties & Record<`--${string}`, string>}>
      <input type="hidden" name="raceId" value={race.id} />
      <input type="hidden" name="rows" value={payload} />
      <datalist id={`${listId}-drivers`}>{drivers.map((name) => <option key={name} value={name} />)}</datalist>
      <datalist id={`${listId}-teams`}>{teams.map((name) => <option key={name} value={name} />)}</datalist>

      <nav aria-label="Session wählen" className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-black/20 p-1.5 sm:max-w-md">
        {([["qualifying", "Qualifying", poleKey ? `Pole: ${rows.find((row) => row.key === poleKey)?.driver || "–"}` : "Pole fehlt"], ["race", "Rennen", `${named.length} Fahrer`]] as const).map(([value, label, detail]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            aria-pressed={tab === value}
            className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl px-2 text-center transition ${tab === value ? "bg-[var(--league-color)] text-black shadow" : "text-slate-200 hover:bg-white/5"}`}
          >
            <span className="text-sm font-black">{label}</span>
            <span className={`max-w-full truncate text-[0.68rem] font-semibold ${tab === value ? "text-black/70" : "text-slate-400"}`}>{detail}</span>
          </button>
        ))}
      </nav>

      {tab === "qualifying" ? (
        <section aria-label="Qualifying" className="surface-panel min-w-0 p-4">
          <p className="flex items-center gap-2 font-black text-white"><Gauge size={18} aria-hidden="true" /> Pole Position</p>
          <p className="mt-1 text-sm text-slate-400">Vom Qualifying steht im Archiv nur, wer auf Pole war. Fahrer antippen.</p>
          <ul className="mt-4 grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {named.map((row) => (
              <li key={row.key} className="min-w-0">
                <button
                  type="button"
                  onClick={() => setOnly("pole", row.key)}
                  aria-pressed={row.pole}
                  className={`flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl border px-3 text-left transition ${row.pole ? "border-[var(--league-color)] bg-[color-mix(in_srgb,var(--league-color)_18%,transparent)]" : "border-slate-800 hover:border-slate-600"}`}
                >
                  <span className="w-9 shrink-0 text-xs font-black text-slate-400">{row.position || "–"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-white">{row.driver}</span>
                    <span className="block truncate text-xs text-slate-400">{row.team || "–"}</span>
                  </span>
                  {row.pole ? <Gauge size={18} className="shrink-0 text-[var(--league-color)]" aria-label="Pole" /> : null}
                </button>
              </li>
            ))}
          </ul>
          {poleKey ? (
            <button type="button" onClick={() => setOnly("pole", null)} className="mt-3 min-h-11 rounded-xl px-3 text-sm font-bold text-slate-400 hover:bg-white/5">Keine Pole eintragen</button>
          ) : null}
        </section>
      ) : (
        <section aria-label="Rennen" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-400">Reihenfolge = Zieleinlauf. Platz als Zahl oder DNF / DNS / DSQ. Punkte leer lassen = Standardpunkte.</p>
            <button type="button" onClick={renumber} className="wizard-secondary-button min-h-11"><ListOrdered size={16} />Plätze nach Reihenfolge</button>
          </div>
          <div className="hidden grid-cols-[4.5rem_minmax(0,1.3fr)_minmax(0,1fr)_5rem_3.5rem_8.5rem] gap-2 px-3 pb-2 text-xs font-bold uppercase tracking-[0.06em] text-slate-500 lg:grid">
            <span>Platz</span><span>Fahrer</span><span>Team</span><span>Punkte</span><span className="text-center">SR</span><span />
          </div>
          <ol className="grid min-w-0 gap-2">
            {rows.map((row, index) => {
              const parsed = parseArchivePosition(row.position);
              return (
                <li key={row.key} className="surface-panel grid min-w-0 grid-cols-2 gap-2 p-3 lg:grid-cols-[4.5rem_minmax(0,1.3fr)_minmax(0,1fr)_5rem_3.5rem_8.5rem] lg:items-center">
                  <label className="master-label min-w-0 lg:!m-0">
                    <span className="lg:sr-only">Platz</span>
                    <input value={row.position} onChange={(event) => update(row.key, { position: event.target.value })} inputMode="text" className={`form-control mt-1 min-h-11 text-center font-black lg:mt-0 ${row.position.trim() && !parsed ? "border-rose-500" : ""}`} aria-invalid={Boolean(row.position.trim() && !parsed)} />
                  </label>
                  <label className="master-label col-span-2 min-w-0 lg:col-span-1 lg:!m-0 lg:row-start-auto">
                    <span className="lg:sr-only">Fahrer</span>
                    <input value={row.driver} onChange={(event) => update(row.key, { driver: event.target.value })} list={`${listId}-drivers`} className="form-control mt-1 min-h-11 lg:mt-0" />
                  </label>
                  <label className="master-label col-span-2 min-w-0 lg:col-span-1 lg:!m-0">
                    <span className="lg:sr-only">Team</span>
                    <input value={row.team} onChange={(event) => update(row.key, { team: event.target.value })} list={`${listId}-teams`} className="form-control mt-1 min-h-11 lg:mt-0" />
                  </label>
                  <label className="master-label min-w-0 lg:!m-0">
                    <span className="lg:sr-only">Punkte</span>
                    <input value={row.points} onChange={(event) => update(row.key, { points: event.target.value })} inputMode="decimal" placeholder={String(defaultArchivePoints(parsed?.position ?? null))} className="form-control mt-1 min-h-11 text-center lg:mt-0" />
                  </label>
                  <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm font-bold text-slate-300 lg:col-span-1 lg:justify-center">
                    <input type="checkbox" checked={row.fastestLap} onChange={(event) => setOnly("fastestLap", event.target.checked ? row.key : null)} className="size-5 accent-[var(--league-color)]" />
                    <Timer size={15} aria-hidden="true" /><span className="lg:sr-only">Schnellste Runde</span>
                  </label>
                  <div className="col-span-2 flex justify-end gap-1 lg:col-span-1">
                    <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Nach oben" className="grid size-11 place-items-center rounded-lg text-slate-300 hover:bg-white/5 disabled:opacity-30"><ArrowUp size={17} /></button>
                    <button type="button" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label="Nach unten" className="grid size-11 place-items-center rounded-lg text-slate-300 hover:bg-white/5 disabled:opacity-30"><ArrowDown size={17} /></button>
                    <button type="button" onClick={() => change(rows.filter((entry) => entry.key !== row.key))} aria-label={`${row.driver || "Zeile"} entfernen`} className="grid size-11 place-items-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={17} /></button>
                  </div>
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={() => change([...rows, { key: nextKey++, position: String(rows.length + 1), driver: "", team: "", points: "", pole: false, fastestLap: false }])} className="wizard-secondary-button mt-3 min-h-11"><Plus size={16} />Fahrer hinzufügen</button>
        </section>
      )}

      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mt-5 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[color-mix(in_srgb,var(--color-background-elevated)_95%,transparent)] p-3 shadow-[var(--shadow-card)] backdrop-blur lg:bottom-4">
        <p role="status" className={`min-w-0 text-sm font-semibold ${state.status === "error" ? "text-rose-300" : state.status === "success" && !dirty ? "text-emerald-300" : "text-slate-400"}`}>
          {dirty ? "Ungespeicherte Änderungen" : state.message || "Qualifying und Rennen werden zusammen gespeichert."}
        </p>
        <button disabled={pending || !dirty} className="wizard-primary-button min-h-11"><Save size={17} />{pending ? "Speichert …" : "Speichern"}</button>
      </div>
    </form>
  );
}
