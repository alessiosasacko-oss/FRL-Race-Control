"use client";

import { useActionState, useMemo, useState } from "react";
import { CheckCircle2, ClipboardPaste, Landmark, Trash2, TriangleAlert } from "lucide-react";
import { deleteFinanceArchiveSeasonAction, importFinanceArchiveAction, type FinanceArchiveActionState } from "@/lib/archive/finance-actions";
import { parseFinanceArchiveTable } from "@/lib/archive/finance-rows";

const initialState: FinanceArchiveActionState = { status: "idle", message: "" };

type SeasonSummary = { season: number; records: number };

function Message({ state }: { state: FinanceArchiveActionState }) {
  if (state.status === "idle") return null;
  const ok = state.status === "success";
  return (
    <p role="status" className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${ok ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200"}`}>
      {ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0" />}
      <span className="min-w-0 break-words">{state.message}</span>
    </p>
  );
}

function DeleteSeason({ season }: { season: SeasonSummary }) {
  const [state, action, pending] = useActionState(deleteFinanceArchiveSeasonAction, initialState);
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-3 py-2">
      <span className="text-sm"><span className="font-bold">Saison {season.season}</span> <span className="text-[var(--color-text-muted)]">· {season.records} Einträge</span></span>
      <form action={action} className="flex items-center gap-2">
        <input type="hidden" name="season" value={season.season} />
        {confirming ? (
          <>
            <button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs font-bold text-slate-300">Abbrechen</button>
            <button disabled={pending} className="min-h-11 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white disabled:opacity-60">{pending ? "Löscht …" : "Wirklich löschen"}</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} aria-label={`Finanzen Saison ${season.season} löschen`} className="grid size-11 place-items-center rounded-lg text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={16} /></button>
        )}
      </form>
      {state.status === "error" ? <p className="w-full text-xs text-rose-300">{state.message}</p> : null}
    </li>
  );
}

export default function FinanceArchiveImporter({ seasons }: { seasons: SeasonSummary[] }) {
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState(importFinanceArchiveAction, initialState);
  const check = useMemo(() => (text.trim() ? parseFinanceArchiveTable(text) : null), [text]);

  return (
    <section className="master-card min-w-0" aria-labelledby="finanzarchiv-import">
      <h2 id="finanzarchiv-import" className="flex items-center gap-2 text-lg font-black"><Landmark size={18} aria-hidden="true" /> Finanzarchiv einfügen</h2>
      <p className="mt-1 text-sm text-[var(--color-text-muted)]">
        Frühere Finanzen (Kontostände, Gewinn/Verlust, Sponsoren, Transfers, Marktwerte, Verträge). Kopfzeile:
        <code className="mx-1 break-all rounded bg-slate-950/60 px-1 text-xs">Saison;Art;Datum;Team;Liga;Fahrer;Titel;Betrag;Details</code>
        Eine Saison wird beim erneuten Einfügen komplett ersetzt. Es werden keine Buchungen ausgelöst.
      </p>
      <form action={action} className="mt-3 grid gap-3">
        <label className="sr-only" htmlFor="finance-archive-table">Tabelle</label>
        <textarea
          id="finance-archive-table"
          name="table"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={8}
          spellCheck={false}
          placeholder="Saison;Art;Datum;Team;Liga;Fahrer;Titel;Betrag;Details"
          className="form-control min-h-40 w-full font-mono text-xs"
        />
        {check ? (
          <p className={`text-sm ${check.errors.length ? "text-rose-300" : "text-emerald-300"}`}>
            {check.errors.length
              ? `${check.errors.length} Fehler – z. B. ${check.errors.slice(0, 2).map((error) => (error.row ? `Zeile ${error.row}: ${error.message}` : error.message)).join(" · ")}`
              : `${check.records.length} Einträge erkannt · ${check.seasons.map((season) => `Saison ${season}`).join(", ")}`}
          </p>
        ) : null}
        <button disabled={pending || !check || check.errors.length > 0 || check.records.length === 0} className="wizard-primary-button min-h-11 w-full sm:w-auto">
          <ClipboardPaste size={17} />{pending ? "Speichert …" : "Finanzen speichern"}
        </button>
      </form>
      <Message state={state} />
      {seasons.length ? (
        <ul className="mt-4 divide-y divide-[var(--color-border)] rounded-xl border border-[var(--color-border)]">
          {seasons.map((season) => <DeleteSeason key={season.season} season={season} />)}
        </ul>
      ) : null}
    </section>
  );
}
