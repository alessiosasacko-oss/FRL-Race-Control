"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Database, Flag, Loader2, TriangleAlert, Upload } from "lucide-react";
import { importArchiveAction, type ArchiveActionState } from "@/lib/archive/actions";
import { readRltDatabase, rltArchiveDrafts, RltFormatError, type RltSeason } from "@/lib/archive/rlt-import";

const LEAGUES = ["F1", "F2", "F3", "F4", "F5", "F6", "F7"];
const MAX_FILE_BYTES = 200 * 1024 * 1024;
const initialState: ArchiveActionState = { status: "idle", message: "" };

function flag(code: string | null): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

/**
 * Archive import from a Racing League Tools database (.db). The file is read in the
 * browser – only the finished result table is sent to the server: positions,
 * DNFs, teams, pole, fastest lap, points (race + sprint) and the drivers' nations.
 */
export default function RltArchiveImport() {
  const router = useRouter();
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [seasons, setSeasons] = useState<RltSeason[]>([]);
  const [selected, setSelected] = useState(0);
  const [league, setLeague] = useState("F1");
  const [seasonLabel, setSeasonLabel] = useState("");
  const [state, importAction, importing] = useActionState(importArchiveAction, initialState);

  const season = seasons[selected] ?? null;
  const payload = useMemo(() => (season && seasonLabel.trim() ? rltArchiveDrafts(season, { season: seasonLabel.trim(), league }) : null), [season, seasonLabel, league]);
  const nations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const code of Object.values(payload?.countries ?? {})) counts.set(code, (counts.get(code) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [payload]);
  const drivers = useMemo(() => new Set(season?.rounds.flatMap((round) => round.results.map((result) => result.driver.toLowerCase())) ?? []).size, [season]);

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  function choose(next: RltSeason[], index: number) {
    const picked = next[index];
    setSelected(index);
    setLeague(picked?.league && LEAGUES.includes(picked.league) ? picked.league : "F1");
    setSeasonLabel(picked?.seasonNumber ? `Saison ${picked.seasonNumber}` : "");
  }

  async function readFile(file: File | undefined) {
    setError("");
    setSeasons([]);
    if (!file) return;
    setFileName(file.name);
    if (file.size > MAX_FILE_BYTES) {
      setError("Die Datei ist zu groß.");
      return;
    }
    if (/\.zip$/i.test(file.name)) {
      setError("Bitte die .db-Datei selbst hochladen (ZIP vorher entpacken).");
      return;
    }
    setReading(true);
    try {
      const found = readRltDatabase(new Uint8Array(await file.arrayBuffer()));
      if (!found.length) setError("In der Datei sind keine gefahrenen Rennen.");
      setSeasons(found);
      choose(found, 0);
    } catch (problem: unknown) {
      setError(problem instanceof RltFormatError ? problem.message : "Die Datei konnte nicht gelesen werden.");
    } finally {
      setReading(false);
    }
  }

  return (
    <section className="master-card min-w-0 space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-200"><Database size={22} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-black text-white">Racing League Tools (RLT)</h2>
          <p className="mt-1 text-sm text-slate-400">
            Die Datenbank-Datei aus RLT hochladen (Ordner <span className="font-mono text-slate-300">user</span> bzw. <span className="font-mono text-slate-300">user/backups</span>, z. B. „F1S7_1.db“).
            Übernommen werden alle gefahrenen Runden mit Platz, Ausfällen, Team, Pole, schnellster Runde, Punkten nach dem RLT-Punktesystem und die Nationalität der Fahrer – genauer als die Bilderkennung.
          </p>
        </div>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 hover:border-slate-400">
        {reading ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
        <span className="truncate">{reading ? "Lese Datei …" : fileName ? `${fileName} – andere Datei wählen` : "RLT-Datei (.db) wählen"}</span>
        <input type="file" accept=".db,.sqlite,.sqlite3,application/octet-stream" className="sr-only" onChange={(event) => void readFile(event.target.files?.[0])} />
      </label>

      {error ? <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{error}</p> : null}

      {season ? (
        <div className="space-y-4">
          {seasons.length > 1 ? (
            <label className="block text-sm text-slate-300">
              <span className="master-label">Saison in der Datei</span>
              <select value={selected} onChange={(event) => choose(seasons, Number(event.target.value))} className="form-control mt-2 min-h-11 w-full">
                {seasons.map((item, index) => <option key={`${item.name}-${index}`} value={index}>{item.name} · {item.rounds.length} Rennen</option>)}
              </select>
            </label>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-slate-300">
              <span className="master-label">Liga</span>
              <select value={league} onChange={(event) => setLeague(event.target.value)} className="form-control mt-2 min-h-11 w-full">
                {LEAGUES.map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <label className="block text-sm text-slate-300">
              <span className="master-label">Saison im Archiv</span>
              <input value={seasonLabel} onChange={(event) => setSeasonLabel(event.target.value)} placeholder="Saison 7" className="form-control mt-2 min-h-11 w-full normal-case tracking-normal" />
            </label>
          </div>

          <p className="text-sm text-slate-300">
            <strong className="text-white">{season.name}</strong> · {season.rounds.length} gefahrene Rennen · {drivers} Fahrer
            {season.openRounds ? ` · ${season.openRounds} Runden noch ohne Ergebnis` : ""}
          </p>
          {season.warnings.map((warning) => (
            <p key={warning} className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{warning}</p>
          ))}

          <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/40">
            {season.rounds.map((round) => {
              const winner = round.results.find((result) => result.position === 1);
              const pole = round.results.find((result) => result.pole);
              return (
                <li key={round.round} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="w-9 shrink-0 font-mono font-black text-white">R{round.round}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-200">{round.race}{round.sprint ? <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-300">+ Sprint</span> : null}</span>
                  <span className="w-full text-xs text-slate-400 sm:w-auto">
                    🏆 {winner ? `${flag(winner.countryCode)} ${winner.driver}` : "–"}{pole ? ` · Pole ${pole.driver}` : ""} · {round.results.length} Fahrer
                  </span>
                </li>
              );
            })}
          </ul>

          {nations.length ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <Flag size={14} className="shrink-0" /> Nationalitäten: {nations.map(([code, count]) => <span key={code} className="whitespace-nowrap">{flag(code)} {count}</span>)}
            </p>
          ) : null}

          <form action={importAction} className="space-y-2">
            <input type="hidden" name="rows" value={JSON.stringify(payload?.rows ?? [])} />
            <input type="hidden" name="countries" value={JSON.stringify(payload?.countries ?? {})} />
            <button type="submit" disabled={!payload?.rows.length || importing} className="wizard-primary-button min-h-11 w-full sm:w-auto">
              {importing ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              {importing ? "Importiere …" : `${season.rounds.length} Rennen ins Archiv übernehmen`}
            </button>
            <p className="text-xs text-slate-500">Gleiche Saison + Liga + Runde wird ersetzt. Fahrer mit App-Konto werden über Namen/EA-Namen verknüpft und bekommen die Nationalität aus RLT; alle anderen bleiben unter ihrem Namen, bis sie sich registrieren.</p>
            {state.message ? (
              <p className={`text-sm ${state.status === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.message}</p>
            ) : null}
          </form>
        </div>
      ) : null}
    </section>
  );
}
