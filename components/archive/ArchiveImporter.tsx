"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ClipboardPaste, ImagePlus, Loader2, Plus, Sparkles, Trash2, TriangleAlert, Upload } from "lucide-react";
import { importArchiveAction, type ArchiveActionState } from "@/lib/archive/actions";
import { emptyArchiveRow, parseArchiveTable, validateArchiveRows, type ArchiveRowDraft } from "@/lib/archive/rows";
import { mergeVisionReading, type VisionReading } from "@/lib/archive/vision-format";

const initialState: ArchiveActionState = { status: "idle", message: "" };
const STORAGE_KEY = "frl-archive-draft-v1";
const LEAGUES = ["F1", "F2", "F3", "F4", "F5", "F6"];
const MAX_SIDE = 2000;

type FileJob = { id: string; name: string; round: string; state: "waiting" | "reading" | "done" | "error"; note: string };

/** Shrinks a screenshot in the browser so it uploads fast and stays below the size limits. */
async function shrinkImage(file: File): Promise<{ base64: string; mediaType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  return { base64: dataUrl.slice(dataUrl.indexOf(",") + 1), mediaType: "image/jpeg" };
}

function Cell({ value, onChange, className = "", placeholder, invalid = false, label }: { value: string; onChange: (value: string) => void; className?: string; placeholder?: string; invalid?: boolean; label: string }) {
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={`h-9 w-full min-w-0 rounded-md border bg-slate-950/60 px-2 text-sm text-white outline-none focus:border-[var(--color-primary)] ${invalid ? "border-rose-500/70" : "border-slate-700"} ${className}`}
    />
  );
}

export default function ArchiveImporter({ visionReady }: { visionReady: boolean }) {
  const [rows, setRows] = useState<ArchiveRowDraft[]>([]);
  const [season, setSeason] = useState("Saison 1");
  const [league, setLeague] = useState("F1");
  const [nextRound, setNextRound] = useState("1");
  const [jobs, setJobs] = useState<FileJob[]>([]);
  const [busy, setBusy] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [state, importAction, importing] = useActionState(importArchiveAction, initialState);
  const fileInput = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<ArchiveRowDraft[]>(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  // Draft survives a reload, so nothing read from screenshots gets lost.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as { rows?: ArchiveRowDraft[]; season?: string; league?: string; nextRound?: string } | null;
      if (saved?.rows?.length) setRows(saved.rows);
      if (saved?.season) setSeason(saved.season);
      if (saved?.league) setLeague(saved.league);
      if (saved?.nextRound) setNextRound(saved.nextRound);
    } catch {
      // Storage unavailable: the table simply starts empty.
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ rows, season, league, nextRound }));
    } catch {
      // Ignore storage errors.
    }
  }, [rows, season, league, nextRound, loaded]);

  const validation = useMemo(() => validateArchiveRows(rows), [rows]);
  const errorRows = useMemo(() => new Set(validation.errors.map((error) => error.row)), [validation.errors]);

  const update = (index: number, patch: Partial<ArchiveRowDraft>) => setRows((current) => current.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const setExclusive = (index: number, field: "pole" | "fastestLap", value: boolean) =>
    setRows((current) => {
      const target = current[index];
      return current.map((row, position) => {
        if (position === index) return { ...row, [field]: value };
        const sameRace = row.season === target.season && row.league === target.league && row.round === target.round;
        return value && sameRace ? { ...row, [field]: false } : row;
      });
    });

  const readFiles = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    let round = Number(nextRound) || 1;
    const queue: FileJob[] = files.map((file, index) => ({ id: `${Date.now()}-${index}`, name: file.name, round: String(round + index), state: "waiting", note: "" }));
    setJobs((current) => [...queue, ...current].slice(0, 40));
    for (const [index, file] of files.entries()) {
      const job = queue[index];
      const patchJob = (patch: Partial<FileJob>) => setJobs((current) => current.map((entry) => (entry.id === job.id ? { ...entry, ...patch } : entry)));
      patchJob({ state: "reading", round: String(round) });
      try {
        const image = await shrinkImage(file);
        let response: Response;
        let data: VisionReading & { message?: string; code?: string };
        // The free tier allows only a few images per minute: wait and try again automatically.
        for (let attempt = 0; ; attempt += 1) {
          response = await fetch("/api/admin/archive/read-image", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ image: image.base64, mediaType: image.mediaType, season, league, round: String(round) }),
          });
          data = (await response.json().catch(() => ({}))) as typeof data;
          if (response.ok || data.code !== "BUSY" || attempt >= 3) break;
          patchJob({ note: "Limit erreicht – wartet kurz und versucht es nochmal …" });
          await new Promise((resolve) => setTimeout(resolve, 20_000));
        }
        if (!response.ok) throw new Error(data.message ?? "Das Bild konnte nicht gelesen werden.");
        const merged = mergeVisionReading(rowsRef.current, data, { season, league, round: String(round), race: "" });
        rowsRef.current = merged.rows;
        setRows(merged.rows);
        const note = merged.note;
        // A qualifying screen belongs to the race of the same round: do not move on.
        const advances = data.kind === "race";
        patchJob({ state: "done", note: note || (data.kind === "qualifying" ? "Qualifying gelesen." : "Gelesen.") });
        if (advances) round += 1;
      } catch (error: unknown) {
        patchJob({ state: "error", note: error instanceof Error ? error.message : "Fehler beim Lesen." });
      }
    }
    setNextRound(String(round));
    setBusy(false);
    if (fileInput.current) fileInput.current.value = "";
  };

  const applyPaste = () => {
    const parsed = parseArchiveTable(pasteText, { season, league });
    if (parsed.error) {
      setPasteError(parsed.error);
      return;
    }
    setPasteError("");
    setRows((current) => [...current, ...parsed.rows]);
    setPasteText("");
  };

  return (
    <section className="master-card min-w-0 space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-200"><Sparkles size={22} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-black text-white">Ergebnisse einlesen</h2>
          <p className="mt-1 text-sm text-slate-400">Saison und Liga wählen, dann die Screenshots in Rennreihenfolge hochladen. Die KI füllt die Tabelle – du prüfst, korrigierst und importierst.</p>
        </div>
      </div>

      {!visionReady ? (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          Die Bilderkennung ist noch nicht eingerichtet: In Vercel fehlt der Schlüssel GEMINI_API_KEY (kostenlos bei aistudio.google.com). Bis dahin kannst du Tabellen einfügen oder Zeilen von Hand eintragen.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_7rem]">
        <label className="master-label block">Saison
          <input value={season} onChange={(event) => setSeason(event.target.value)} placeholder="Saison 3" className="form-control mt-2 min-h-11 w-full normal-case tracking-normal" />
        </label>
        <div className="min-w-0">
          <p className="master-label">Liga</p>
          <div className="scroll-strip mt-2 flex gap-1.5 overflow-x-auto">
            {LEAGUES.map((code) => (
              <button key={code} type="button" onClick={() => setLeague(code)} aria-pressed={league === code} className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-black ${league === code ? "border-[var(--color-primary)] bg-[var(--color-primary)]/20 text-white" : "border-slate-700 text-slate-400"}`}>{code}</button>
            ))}
          </div>
        </div>
        <label className="master-label block">Nächste Runde
          <input value={nextRound} inputMode="numeric" onChange={(event) => setNextRound(event.target.value.replace(/\D/g, ""))} className="form-control mt-2 min-h-11 w-full" />
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void readFiles([...(event.target.files ?? [])])} />
        <button type="button" disabled={!visionReady || busy || !season.trim()} onClick={() => fileInput.current?.click()} className="wizard-primary-button min-h-11">
          {busy ? <Loader2 size={17} className="animate-spin" /> : <ImagePlus size={17} />}
          {busy ? "Liest Bilder …" : "Screenshots hochladen"}
        </button>
        <button type="button" onClick={() => setRows((current) => [...current, emptyArchiveRow({ season, league, round: nextRound })])} className="wizard-secondary-button min-h-11"><Plus size={17} />Zeile</button>
        {rows.length ? (
          <button type="button" onClick={() => { setRows([]); setJobs([]); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-bold text-slate-300 hover:border-rose-500/50 hover:text-rose-300"><Trash2 size={16} />Tabelle leeren</button>
        ) : null}
      </div>
      <p className="text-xs text-slate-500">Tipp: Rennergebnis und Qualifying derselben Runde nacheinander hochladen – das Qualifying setzt nur die Pole. Jeder weitere Renn-Screenshot zählt die Runde hoch.</p>

      {jobs.length ? (
        <ul className="space-y-1.5">
          {jobs.map((job) => (
            <li key={job.id} className="flex items-start gap-2 text-sm">
              {job.state === "done" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" /> : job.state === "error" ? <TriangleAlert size={16} className="mt-0.5 shrink-0 text-rose-400" /> : <Loader2 size={16} className={`mt-0.5 shrink-0 text-slate-400 ${job.state === "reading" ? "animate-spin" : ""}`} />}
              <span className="min-w-0 text-slate-300"><span className="font-semibold text-white">R{job.round}</span> · <span className="break-all">{job.name}</span>{job.note ? <span className={job.state === "error" ? " text-rose-300" : " text-slate-400"}> – {job.note}</span> : null}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <details className="rounded-xl border border-slate-800 p-3">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-200"><ClipboardPaste size={16} />Tabelle einfügen (Excel / Google Sheets)</summary>
        <p className="mt-2 text-xs text-slate-500">Erste Zeile = Spaltennamen, z. B. <code>Saison;Liga;Runde;Rennen;Platz;Fahrer;Team;Pole;SR;Punkte</code>. Fehlen Saison/Liga, gilt die Auswahl oben.</p>
        <textarea value={pasteText} onChange={(event) => setPasteText(event.target.value)} rows={5} className="form-control mt-2 w-full font-mono text-xs normal-case tracking-normal" placeholder={"Runde\tRennen\tPlatz\tFahrer\tTeam\n1\tBahrain\t1\tMax Muster\tFerrari"} />
        {pasteError ? <p className="mt-1 text-sm text-rose-300">{pasteError}</p> : null}
        <button type="button" onClick={applyPaste} disabled={!pasteText.trim()} className="wizard-secondary-button mt-2 min-h-11">Übernehmen</button>
      </details>

      {rows.length ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-white">{validation.rowCount} Ergebnisse · {validation.races.length} Rennen</p>
            {validation.errors.length ? <p className="text-sm font-semibold text-rose-300">{validation.errors.length} Fehler</p> : <p className="text-sm font-semibold text-emerald-300">Alles in Ordnung</p>}
          </div>
          <div className="scroll-strip -mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[60rem] border-separate border-spacing-y-1 text-left">
              <thead>
                <tr className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-slate-500">
                  <th className="w-8 px-1">#</th>
                  <th className="w-28 px-1">Saison</th>
                  <th className="w-16 px-1">Liga</th>
                  <th className="w-16 px-1">Runde</th>
                  <th className="w-36 px-1">Rennen</th>
                  <th className="w-16 px-1">Platz</th>
                  <th className="px-1">Fahrer</th>
                  <th className="w-36 px-1">Team</th>
                  <th className="w-12 px-1 text-center">Pole</th>
                  <th className="w-12 px-1 text-center">SR</th>
                  <th className="w-20 px-1">Punkte</th>
                  <th className="w-10 px-1"><span className="sr-only">Löschen</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const invalid = errorRows.has(index + 1);
                  return (
                    <tr key={index} className={invalid ? "bg-rose-500/5" : undefined}>
                      <td className={`px-1 text-xs ${invalid ? "font-bold text-rose-300" : "text-slate-500"}`}>{index + 1}</td>
                      <td className="px-1"><Cell label="Saison" value={row.season} onChange={(value) => update(index, { season: value })} /></td>
                      <td className="px-1"><Cell label="Liga" value={row.league} onChange={(value) => update(index, { league: value })} /></td>
                      <td className="px-1"><Cell label="Runde" value={row.round} onChange={(value) => update(index, { round: value })} /></td>
                      <td className="px-1"><Cell label="Rennen" value={row.race} placeholder={`Runde ${row.round}`} onChange={(value) => update(index, { race: value })} /></td>
                      <td className="px-1"><Cell label="Platz" value={row.position} invalid={invalid} placeholder="1 / DNF" onChange={(value) => update(index, { position: value })} /></td>
                      <td className="px-1"><Cell label="Fahrer" value={row.driver} invalid={invalid} onChange={(value) => update(index, { driver: value })} /></td>
                      <td className="px-1"><Cell label="Team" value={row.team} onChange={(value) => update(index, { team: value })} /></td>
                      <td className="px-1 text-center"><input type="checkbox" aria-label="Pole" checked={row.pole} onChange={(event) => setExclusive(index, "pole", event.target.checked)} className="size-5 accent-[var(--color-primary)]" /></td>
                      <td className="px-1 text-center"><input type="checkbox" aria-label="Schnellste Runde" checked={row.fastestLap} onChange={(event) => setExclusive(index, "fastestLap", event.target.checked)} className="size-5 accent-violet-500" /></td>
                      <td className="px-1"><Cell label="Punkte" value={row.points} placeholder="auto" onChange={(value) => update(index, { points: value })} /></td>
                      <td className="px-1"><button type="button" aria-label={`Zeile ${index + 1} löschen`} onClick={() => setRows((current) => current.filter((_, position) => position !== index))} className="grid size-9 place-items-center rounded-md text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={15} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Punkte leer = Standardpunkte (25-18-15-12-10-8-6-4-2-1). Platz: Zahl oder DNF / DNS / DSQ. Gleiche Saison + Liga + Runde wird beim Import komplett ersetzt.</p>
          {validation.errors.length ? (
            <ul className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-200">
              {validation.errors.slice(0, 12).map((error, index) => <li key={index}>{error.row ? `Zeile ${error.row}: ` : ""}{error.message}</li>)}
              {validation.errors.length > 12 ? <li>… und {validation.errors.length - 12} weitere</li> : null}
            </ul>
          ) : null}
        </div>
      ) : null}

      <form action={importAction} className="space-y-2">
        <input type="hidden" name="rows" value={JSON.stringify(rows)} />
        {state.status !== "idle" ? <p role="status" className={`text-sm font-semibold ${state.status === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.message}</p> : null}
        <button disabled={importing || busy || !validation.rowCount || validation.errors.length > 0} className="wizard-primary-button min-h-12 w-full">
          {importing ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
          {importing ? "Importiert …" : validation.races.length ? `${validation.races.length} Rennen importieren` : "Importieren"}
        </button>
      </form>
    </section>
  );
}
