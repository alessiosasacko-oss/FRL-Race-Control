"use client";

import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, Film, Gauge, ImagePlus, Loader2, RefreshCw, ScanText, TriangleAlert, UserX, X } from "lucide-react";
import { ResultSession, resultSessionLabels } from "@/domain";
import { shrinkImage } from "@/lib/archive/shrink-image";
import { applyScreenshotResultsAction, type ScreenshotApplyResult } from "@/lib/championship/screenshot-actions";
import type { ScreenshotKind, ScreenshotReading } from "@/lib/championship/screenshot-format";
import { extractResultFrames, formatVideoTime, isVideoFile, VideoFrameError } from "@/lib/championship/video-frames";
import { resultWorkspaceStorageKey } from "@/lib/championship/result-workspace";
import { applyRecordingAction } from "@/lib/recorder/import-actions";
import type { RaceRecording } from "@/lib/recorder/queries";

const recordedAt = (value: string) => new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(value));

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

type Shot = {
  id: string;
  name: string;
  preview: string;
  /** waiting = added, read only after "Lesen" */
  state: "waiting" | "reading" | "done" | "error";
  kind: ScreenshotKind;
  reading: ScreenshotReading | null;
  note: string;
};

const kindStyles: Record<ScreenshotKind, string> = {
  qualifying: "border-violet-400/40 bg-violet-500/15 text-violet-100",
  sprint: "border-amber-400/40 bg-amber-500/15 text-amber-100",
  race: "border-emerald-400/40 bg-emerald-500/15 text-emerald-100",
  other: "border-slate-600 bg-slate-800 text-slate-300",
};

export default function ScreenshotImportPanel({
  raceId,
  leagueId,
  leagueLabel,
  accent,
  hasSprint,
  visionReady,
  seasonId,
  session,
  recordings = [],
}: {
  raceId: number;
  leagueId: number;
  leagueLabel: string;
  accent: string;
  hasSprint: boolean;
  visionReady: boolean;
  seasonId: number;
  /** Session that is open in the editor below */
  session: ResultSession;
  /** Sessions sent by the FRL Recorder around this race weekend */
  recordings?: RaceRecording[];
}) {
  const router = useRouter();
  const [shots, setShots] = useState<Shot[]>([]);
  const [dragging, setDragging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState<number | null>(null);
  const [result, setResult] = useState<ScreenshotApplyResult | null>(null);
  const [changedKinds, setChangedKinds] = useState(false);
  /** Video being searched for result screens (all in the browser, nothing is uploaded). */
  const [scanning, setScanning] = useState<{ name: string; share: number } | null>(null);
  const [videoNote, setVideoNote] = useState<string | null>(null);
  // Folded into a thin bar until opened; it opens by itself when images are dropped, pasted or read.
  const [open, setOpen] = useState<boolean | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);
  // Free the preview images when the panel goes away.
  useEffect(() => () => shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview)), []);

  // The editor below reopens after filling in: keep the summary (who still needs a driver) visible.
  const summaryKey = `frl-screenshot-import:${raceId}:${leagueId}`;
  useEffect(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(summaryKey) ?? "null") as { at?: number; result?: ScreenshotApplyResult } | null;
      if (saved?.result && typeof saved.at === "number" && Date.now() - saved.at < 30 * 60_000) {
        const restore = window.setTimeout(() => setResult(saved.result ?? null), 0);
        return () => window.clearTimeout(restore);
      }
    } catch {
      // Storage unavailable: no summary to restore.
    }
  }, [summaryKey]);

  const reading = shots.some((shot) => shot.state === "reading");
  const waiting = shots.filter((shot) => shot.state === "waiting" || shot.state === "error").length;
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = reading || creating || Boolean(scanning);
  }, [reading, creating, scanning]);

  // Screenshot in the clipboard (Win+Shift+S, PrtScn …): Ctrl+V anywhere on the page reads it.
  const readFilesRef = useRef<(files: File[]) => void>(() => undefined);
  useEffect(() => {
    if (!visionReady) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
      if (!files.length || busyRef.current) return;
      event.preventDefault();
      readFilesRef.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [visionReady]);
  const usable = shots.filter((shot) => shot.state === "done" && shot.kind !== "other" && shot.reading?.rows.length);
  const editorHref = (target: ResultSession) => `/admin/results?seasonId=${seasonId}&raceId=${raceId}&leagueId=${leagueId}&session=${target}&import=${Date.now()}`;

  const patch = (id: string, values: Partial<Shot>) => setShots((current) => current.map((shot) => (shot.id === id ? { ...shot, ...values } : shot)));

  // The chosen files, kept until "Lesen" is pressed.
  const filesRef = useRef(new Map<string, File>());
  const MAX_SHOTS = 12;

  /** Adds still pictures to the list; they are read only after "Lesen". */
  const addImages = (images: File[], note: (index: number) => string = () => "Bereit zum Lesen") => {
    const room = MAX_SHOTS - shotsRef.current.length;
    const take = images.slice(0, Math.max(0, room));
    if (!take.length) return 0;
    const stamp = Date.now();
    const added = take.map((file, index) => {
      const id = `${stamp}-${index}-${Math.random().toString(36).slice(2, 7)}`;
      filesRef.current.set(id, file);
      return { id, name: file.name, preview: URL.createObjectURL(file), state: "waiting" as const, kind: "other" as ScreenshotKind, reading: null, note: note(index) };
    });
    shotsRef.current = [...shotsRef.current, ...added];
    setShots((current) => [...current, ...added]);
    return added.length;
  };

  /** Videos: the result screens are found in the recording and added as pictures. */
  const scanVideos = async (videos: File[]) => {
    for (const video of videos) {
      const room = MAX_SHOTS - shotsRef.current.length;
      if (room <= 0) {
        setVideoNote(`Höchstens ${MAX_SHOTS} Bilder – ${video.name} wurde nicht durchsucht.`);
        break;
      }
      setScanning({ name: video.name, share: 0 });
      try {
        const frames = await extractResultFrames(video, { limit: Math.min(8, room), onProgress: (share) => setScanning({ name: video.name, share }) });
        if (!frames.length) {
          setVideoNote(`In ${video.name} wurde kein stehender Ergebnisbildschirm gefunden. Den Ergebnisbildschirm im Video ein paar Sekunden stehen lassen oder Screenshots nutzen.`);
          continue;
        }
        const added = addImages(frames.map((frame) => frame.file), (index) => `Aus Video bei ${formatVideoTime(frames[index].time)} – bereit zum Lesen`);
        setVideoNote(`${added} ${added === 1 ? "Ergebnisbildschirm" : "Ergebnisbildschirme"} aus ${video.name} gefunden. Unpassende Bilder einfach entfernen, dann „Lesen“.`);
      } catch (error: unknown) {
        setVideoNote(error instanceof VideoFrameError ? error.message : `${video.name} konnte nicht durchsucht werden.`);
      } finally {
        setScanning(null);
      }
    }
  };

  /** Images and videos are only collected here – by picking, dropping or pasting. */
  const readFiles = (files: File[]) => {
    const images = files.filter((file) => /^image\/(jpeg|png|webp)$/.test(file.type));
    const videos = files.filter((file) => isVideoFile(file));
    if (fileInput.current) fileInput.current.value = "";
    if (!images.length && !videos.length) return;
    setOpen(true);
    setResult(null);
    setVideoNote(null);
    addImages(images);
    if (videos.length) void scanVideos(videos);
  };

  /** "Lesen": all collected images are read (two at a time), then entered below in one go. */
  const readQueued = async () => {
    const queued = shotsRef.current.filter((shot) => shot.state === "waiting" || shot.state === "error");
    if (!queued.length) return;
    setResult(null);
    queued.forEach((shot) => patch(shot.id, { state: "reading", note: "" }));
    const finished: Shot[] = [];
    // Two images at a time: about twice as fast, still within the free AI tier's per-minute limit.
    const readOne = async (shot: Shot) => {
      const file = filesRef.current.get(shot.id);
      try {
        if (!file) throw new Error("Bild nicht mehr da – bitte neu hinzufügen.");
        const image = await shrinkImage(file);
        let data: ScreenshotReading & { message?: string; code?: string } = { kind: "other", rows: [] };
        let ok = false;
        for (let attempt = 0; attempt <= 3; attempt += 1) {
          const response = await fetch("/api/admin/results/read-screenshot", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ image: image.base64, mediaType: image.mediaType, raceId, leagueId }),
          });
          data = (await response.json().catch(() => ({}))) as typeof data;
          ok = response.ok;
          if (ok || data.code !== "BUSY" || attempt === 3) break;
          patch(shot.id, { note: "Limit erreicht – wartet kurz …" });
          await new Promise((resolve) => setTimeout(resolve, 20_000));
        }
        if (!ok) throw new Error(data.message ?? "Das Bild konnte nicht gelesen werden.");
        const unsure = data.rows.filter((row) => row.uncertain).length;
        const done = {
          state: "done" as const,
          kind: data.kind,
          reading: data,
          note: data.kind === "other" ? "Kein Ergebnisbildschirm erkannt" : `${data.rows.length} Fahrer gelesen${unsure ? ` · ${unsure} unsicher` : ""}`,
        };
        patch(shot.id, done);
        finished.push({ ...shot, ...done });
      } catch (error: unknown) {
        patch(shot.id, { state: "error", note: error instanceof Error ? error.message : "Fehler beim Lesen." });
      }
    };
    let next = 0;
    const worker = async () => {
      while (next < queued.length) await readOne(queued[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(2, queued.length) }, worker));
    // Keep the order the images were added in (page 1 before page 2), whatever finished first.
    const order = shotsRef.current.map((shot) => shot.id);
    finished.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    // Only this run: an earlier filled session (maybe already edited) is left alone.
    await fillEditor(finished);
  };

  /** Reads become draft rows of qualifying / sprint / race and the editor below opens with them. */
  const fillEditor = async (list: Shot[]) => {
    const readings = list.filter((shot) => shot.kind !== "other" && shot.reading?.rows.length).map((shot) => ({ ...shot.reading!, kind: shot.kind }));
    if (!readings.length) return;
    await applyOutcome(() => applyScreenshotResultsAction({ raceId, leagueId, readings }));
  };

  /** Drafts from a FRL Recorder recording – same result handling as screenshots. */
  const fillFromRecording = async (recording: RaceRecording) => {
    setImporting(recording.uploadId);
    try {
      await applyOutcome(() => applyRecordingAction({ raceId, leagueId, uploadId: recording.uploadId, session }));
    } finally {
      setImporting(null);
    }
  };

  const applyOutcome = async (run: () => Promise<ScreenshotApplyResult>) => {
    setCreating(true);
    setChangedKinds(false);
    try {
      const outcome = await run();
      // The editor keeps unsaved work per session in the browser – drop it so the new draft shows.
      for (const summary of outcome.sessions) {
        if (summary.status === "saved") {
          try {
            window.sessionStorage.removeItem(resultWorkspaceStorageKey(raceId, leagueId, summary.session));
          } catch {
            // Storage unavailable: nothing to clear.
          }
        }
      }
      setResult(outcome);
      try {
        window.sessionStorage.setItem(summaryKey, JSON.stringify({ at: Date.now(), result: outcome }));
      } catch {
        // Ignore storage errors.
      }
      const saved = outcome.sessions.filter((summary) => summary.status === "saved").map((summary) => summary.session);
      if (saved.length) {
        // Stay on the open session if it was filled, otherwise show the first filled one.
        router.replace(editorHref(saved.includes(session) ? session : saved[0]), { scroll: false });
      }
    } catch {
      setResult({ status: "error", message: "Die Entwürfe konnten nicht erstellt werden.", sessions: [] });
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    readFilesRef.current = readFiles;
  });

  // A thin bar until tapped (or images are dropped / pasted); stays open while images are read here.
  const expanded = dragging || creating || Boolean(scanning) || (open ?? shots.length > 0);
  const wanted = session === ResultSession.Qualifying ? "qualifying" : "race";
  const fitting = recordings.filter((recording) => recording.group === wanted);
  const others = recordings.filter((recording) => recording.group !== wanted);

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    if (visionReady && !reading && !creating && !scanning) readFiles([...event.dataTransfer.files]);
  };

  return (
    <section
      data-tour="results-screenshots"
      onDragOver={(event) => { if (visionReady && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={onDrop}
      className={`relative overflow-hidden rounded-[var(--radius-card)] border bg-[var(--color-card)] transition ${expanded ? "p-4 sm:p-5" : "px-3 py-0.5"} ${dragging ? "border-[var(--league-color)] ring-2 ring-[var(--league-color)]/40" : "border-slate-800"}`}
      style={{ "--league-color": accent } as AccentStyle}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-slate-950/80 text-center">
          <p className="flex items-center gap-2 text-lg font-black uppercase tracking-[0.04em] text-white"><ImagePlus size={22} className="text-[var(--league-color)]" />Bilder oder Video hier loslassen</p>
        </div>
      ) : null}
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-[var(--league-color)]" />
      <button
        type="button"
        onClick={() => setOpen(!expanded)}
        aria-expanded={expanded}
        className="flex min-h-11 w-full min-w-0 items-center gap-3 pl-1 text-left"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--league-color)_18%,transparent)] text-[var(--league-color)]"><ScanText size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-black uppercase tracking-[0.04em] text-white">Ergebnis einlesen · {leagueLabel}</span>
          {expanded ? null : <span className="block truncate text-xs text-slate-400">{result ? `${result.message} · ` : ""}{fitting.length ? `${fitting.length} ${fitting.length === 1 ? "Aufnahme" : "Aufnahmen"} vom FRL Recorder · ` : ""}Antippen oder Bilder / Video hierher ziehen</span>}
        </span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {expanded ? <p className="mt-2 pl-1 text-sm text-slate-400">Aufnahme vom FRL Recorder übernehmen oder Ergebnisbildschirme aus dem Spiel hochladen (Screenshots oder ein Video) – die App erkennt Qualifying{hasSprint ? ", Sprint" : ""} und Rennen und trägt alles direkt unten ein. Danach prüfen, anpassen und wie gewohnt veröffentlichen.</p> : null}

      {expanded && recordings.length ? (
        <div className="mt-4 space-y-2">
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.08em] text-slate-300"><Gauge size={15} className="text-[var(--league-color)]" />Aufnahmen vom FRL Recorder</p>
          <ul className="space-y-2">
            {[...fitting, ...others].map((recording) => {
              const fits = fitting.includes(recording);
              return (
                <li key={recording.uploadId} className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center ${fits ? "border-slate-700 bg-white/[0.03]" : "border-slate-800 opacity-70"}`}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-white">
                      <span>{recording.label} · {recording.trackName}</span>
                      {recording.trackMatches === false ? <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">andere Strecke</span> : null}
                      {!fits ? <span className="rounded bg-slate-700/60 px-1.5 py-0.5 text-[11px] font-bold text-slate-300">passt nicht zu {resultSessionLabels[session]}</span> : null}
                      {recording.complete ? null : <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">ohne Endergebnis</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {recording.cars} Fahrer · {recording.matched} erkannt · {recordedAt(recording.recordedAt)} · von {recording.uploaders.join(", ")}
                      {recording.hiddenNames >= 2 ? " · einige Namen versteckt („Player“)" : ""}
                    </p>
                  </div>
                  <button type="button" disabled={creating || reading} onClick={() => void fillFromRecording(recording)} className={`${fits ? "wizard-primary-button" : "wizard-secondary-button"} min-h-11 justify-center`}>
                    {importing === recording.uploadId ? <Loader2 size={16} className="animate-spin" /> : <Gauge size={16} />}
                    In {resultSessionLabels[session]} übernehmen
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {expanded && recordings.length ? <p className="mt-4 pl-1 text-xs font-black uppercase tracking-[0.08em] text-slate-300">Oder Screenshots</p> : null}
      {!expanded ? null : !visionReady ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><TriangleAlert size={18} className="mt-0.5 shrink-0" />Die Bilderkennung ist nicht eingerichtet (GEMINI_API_KEY fehlt in den Server-Einstellungen).</p>
      ) : (
        <div className="mt-4 rounded-xl border-2 border-dashed border-slate-700 p-4 text-center">
          <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp,video/*,.mp4,.mov,.m4v,.webm,.mkv" className="hidden" onChange={(event) => readFiles([...(event.target.files ?? [])])} />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" disabled={reading || creating || Boolean(scanning) || shots.length >= MAX_SHOTS} onClick={() => fileInput.current?.click()} className="wizard-secondary-button min-h-12">
              <ImagePlus size={18} />
              Bilder oder Video hinzufügen
            </button>
            <button type="button" disabled={reading || creating || Boolean(scanning) || !waiting} onClick={() => void readQueued()} className="wizard-primary-button min-h-12">
              {reading ? <Loader2 size={18} className="animate-spin" /> : <ScanText size={18} />}
              {reading ? "Liest Bilder …" : waiting ? `Lesen (${waiting} ${waiting === 1 ? "Bild" : "Bilder"})` : "Lesen"}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Alle Bilder nacheinander hinzufügen – auswählen, hierher ziehen oder mit <kbd className="rounded border border-slate-600 px-1">Strg</kbd>+<kbd className="rounded border border-slate-600 px-1">V</kbd> einfügen. Gelesen wird erst, wenn du auf „Lesen“ drückst.</p>
          <p className="mt-1 text-xs text-slate-500">Reihenfolge = Reihenfolge der Bilder: erst Platz 1–14, dann Platz 15–22. Höchstens {MAX_SHOTS} Bilder.</p>
          <p className="mt-1 text-xs text-slate-500">Video: Die Ergebnisbildschirme werden direkt im Browser herausgesucht, das Video wird nicht hochgeladen. Jeden Ergebnisbildschirm im Video ein paar Sekunden stehen lassen.</p>
          {scanning ? (
            <div role="status" className="mt-3 text-left">
              <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-200"><Film size={16} className="shrink-0 text-[var(--league-color)]" /><span className="truncate">Durchsucht {scanning.name} …</span><span className="ml-auto shrink-0 tabular-nums text-slate-400">{Math.round(scanning.share * 100)} %</span></p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-[var(--league-color)] transition-[width]" style={{ width: `${Math.round(scanning.share * 100)}%` }} /></div>
            </div>
          ) : videoNote ? (
            <p role="status" className="mt-3 flex items-start gap-2 text-left text-xs text-slate-300"><Film size={15} className="mt-0.5 shrink-0 text-[var(--league-color)]" />{videoNote}</p>
          ) : null}
        </div>
      )}

      {shots.length ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {shots.map((shot) => (
            <li key={shot.id} className="flex items-center gap-3 rounded-xl border border-slate-800 bg-white/[0.02] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
              <img src={shot.preview} alt="" className="h-14 w-24 shrink-0 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                {shot.state === "done" ? (
                  <select
                    aria-label={`Art von ${shot.name}`}
                    value={shot.kind}
                    onChange={(event) => { patch(shot.id, { kind: event.target.value as ScreenshotKind }); setChangedKinds(true); }}
                    className={`h-8 max-w-full rounded-md border px-2 text-xs font-black uppercase tracking-[0.06em] ${kindStyles[shot.kind]}`}
                  >
                    <option value="qualifying">Qualifying</option>
                    {hasSprint || shot.kind === "sprint" ? <option value="sprint">Sprint</option> : null}
                    <option value="race">Rennen</option>
                    <option value="other">Ignorieren</option>
                  </select>
                ) : (
                  <span className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-bold ${shot.state === "error" ? "border-rose-500/40 text-rose-200" : "border-slate-700 text-slate-300"}`}>
                    {shot.state === "reading" ? <Loader2 size={13} className="animate-spin" /> : shot.state === "waiting" ? <ImagePlus size={13} /> : <TriangleAlert size={13} />}
                    {shot.state === "reading" ? "Liest …" : shot.state === "waiting" ? `Bild ${shots.indexOf(shot) + 1}` : "Fehler – nochmal lesen"}
                  </span>
                )}
                <p className={`mt-1 truncate text-xs ${shot.state === "error" ? "text-rose-300" : "text-slate-400"}`} title={shot.note || shot.name}>{shot.note || shot.name}</p>
              </div>
              <button type="button" aria-label={`${shot.name} entfernen`} disabled={shot.state === "reading"} onClick={() => { URL.revokeObjectURL(shot.preview); filesRef.current.delete(shot.id); setShots((current) => current.filter((entry) => entry.id !== shot.id)); }} className="grid size-11 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-white/5 hover:text-white disabled:opacity-30"><X size={16} /></button>
            </li>
          ))}
        </ul>
      ) : null}

      {creating ? (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-slate-300"><Loader2 size={16} className="animate-spin" />Trägt die Ergebnisse unten ein …</p>
      ) : null}

      {changedKinds && usable.length && !reading && !creating ? (
        <button type="button" onClick={() => void fillEditor(usable)} className="wizard-secondary-button mt-4 min-h-11">
          <RefreshCw size={16} />Mit geänderter Auswahl neu eintragen
        </button>
      ) : null}

      {result && !creating ? (
        <div className="mt-4 space-y-2">
          {result.status === "error" && !result.sessions.length ? <p role="status" className="text-sm font-bold text-rose-300">{result.message}</p> : null}
          <div className="flex flex-wrap gap-2">
            {result.sessions.map((summary) => (
              <button
                key={summary.session}
                type="button"
                disabled={summary.status !== "saved"}
                onClick={() => router.replace(editorHref(summary.session), { scroll: false })}
                title={summary.message}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-left text-sm font-bold ${summary.status === "saved" ? (summary.session === session ? "border-[var(--league-color)] bg-[color-mix(in_srgb,var(--league-color)_15%,transparent)] text-white" : "border-slate-700 text-slate-200 hover:border-slate-500") : "border-amber-500/40 text-amber-100"}`}
              >
                {summary.status === "saved" ? <CheckCircle2 size={16} className="shrink-0 text-emerald-400" /> : <TriangleAlert size={16} className="shrink-0 text-amber-400" />}
                <span>
                  {resultSessionLabels[summary.session]}{" "}
                  {summary.status === "saved" ? <span className="font-semibold text-slate-400">· {summary.matched}/{summary.rows} zugeordnet</span> : <span className="font-semibold">· {summary.message.replace(/^[^:]+:\s*/, "")}</span>}
                </span>
              </button>
            ))}
          </div>
          {result.sessions.some((summary) => summary.status === "saved") ? (
            <p className="text-xs text-slate-400">
              Eingetragen – unten prüfen, anpassen und veröffentlichen. Über die Knöpfe oben wechselst du zwischen Qualifying und Rennen.{" "}
              <button type="button" onClick={() => { setResult(null); try { window.sessionStorage.removeItem(summaryKey); } catch { /* ignore */ } }} className="font-semibold text-slate-300 underline">Ausblenden</button>
            </p>
          ) : null}
          {result.sessions.filter((summary) => summary.warnings?.length).map((summary) => (
            <div key={`warnings-${summary.session}`} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-200"><TriangleAlert size={14} />{resultSessionLabels[summary.session]} – bitte prüfen:</p>
              <ul className="mt-1 space-y-0.5 text-xs text-amber-100/90">
                {summary.warnings.slice(0, 8).map((warning) => <li key={warning}>• {warning}</li>)}
                {summary.warnings.length > 8 ? <li>• … und {summary.warnings.length - 8} weitere</li> : null}
              </ul>
            </div>
          ))}
          {result.sessions.filter((summary) => summary.unmatched.length).map((summary) => (
            <div key={`unmatched-${summary.session}`} className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-200"><UserX size={14} />{resultSessionLabels[summary.session]} – Fahrer im Editor wählen:</span>
              {summary.unmatched.map((name) => <span key={name} className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-100">{name}</span>)}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
