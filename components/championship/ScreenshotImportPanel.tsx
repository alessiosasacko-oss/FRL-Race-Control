"use client";

import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronRight, ImagePlus, Loader2, ScanText, Sparkles, TriangleAlert, Upload, UserX, X } from "lucide-react";
import { ResultSession } from "@/domain";
import { shrinkImage } from "@/lib/archive/shrink-image";
import { applyScreenshotResultsAction, type ScreenshotApplyResult } from "@/lib/championship/screenshot-actions";
import type { ScreenshotKind, ScreenshotReading } from "@/lib/championship/screenshot-format";
import { resultWorkspaceStorageKey } from "@/lib/championship/result-workspace";

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

type Shot = {
  id: string;
  name: string;
  preview: string;
  state: "reading" | "done" | "error";
  kind: ScreenshotKind;
  reading: ScreenshotReading | null;
  note: string;
};

const kindLabels: Record<ScreenshotKind, string> = { qualifying: "Qualifying", sprint: "Sprint", race: "Rennen", other: "Kein Ergebnis" };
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
}: {
  raceId: number;
  leagueId: number;
  leagueLabel: string;
  accent: string;
  hasSprint: boolean;
  visionReady: boolean;
  seasonId: number;
}) {
  const router = useRouter();
  const [shots, setShots] = useState<Shot[]>([]);
  const [dragging, setDragging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<ScreenshotApplyResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);
  // Free the preview images when the panel goes away.
  useEffect(() => () => shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview)), []);

  const reading = shots.some((shot) => shot.state === "reading");
  const usable = shots.filter((shot) => shot.state === "done" && shot.kind !== "other" && shot.reading?.rows.length);
  const editorHref = (session: ResultSession) => `/admin/results?seasonId=${seasonId}&raceId=${raceId}&leagueId=${leagueId}&session=${session}&import=${Date.now()}`;

  const patch = (id: string, values: Partial<Shot>) => setShots((current) => current.map((shot) => (shot.id === id ? { ...shot, ...values } : shot)));

  const readFiles = async (files: File[]) => {
    const images = files.filter((file) => /^image\/(jpeg|png|webp)$/.test(file.type)).slice(0, 12);
    if (!images.length) return;
    setResult(null);
    const added = images.map((file, index) => ({ id: `${Date.now()}-${index}`, name: file.name, preview: URL.createObjectURL(file), state: "reading" as const, kind: "other" as ScreenshotKind, reading: null, note: "" }));
    setShots((current) => [...current, ...added]);
    // One after another: the free AI tier only allows a few images per minute.
    for (const [index, file] of images.entries()) {
      const shot = added[index];
      try {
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
        patch(shot.id, {
          state: "done",
          kind: data.kind,
          reading: data,
          note: data.kind === "other" ? "Kein Ergebnisbildschirm erkannt" : `${data.rows.length} Fahrer gelesen${unsure ? ` · ${unsure} unsicher` : ""}`,
        });
      } catch (error: unknown) {
        patch(shot.id, { state: "error", note: error instanceof Error ? error.message : "Fehler beim Lesen." });
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  const createDrafts = async () => {
    setCreating(true);
    try {
      const readings = usable.map((shot) => ({ ...shot.reading!, kind: shot.kind }));
      const outcome = await applyScreenshotResultsAction({ raceId, leagueId, readings });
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
      if (outcome.status === "success") router.refresh();
    } catch {
      setResult({ status: "error", message: "Die Entwürfe konnten nicht erstellt werden.", sessions: [] });
    } finally {
      setCreating(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (visionReady && !reading) void readFiles([...event.dataTransfer.files]);
  };

  const counts = usable.reduce<Record<string, number>>((all, shot) => ({ ...all, [shot.kind]: (all[shot.kind] ?? 0) + 1 }), {});

  return (
    <section className="relative overflow-hidden rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)] p-4 sm:p-5" style={{ "--league-color": accent } as AccentStyle}>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-[var(--league-color)]" />
      <div className="flex items-start gap-3 pl-1">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--league-color)_18%,transparent)] text-[var(--league-color)]"><ScanText size={22} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-black uppercase tracking-[0.02em] text-white">Screenshots einlesen · {leagueLabel}</h2>
          <p className="mt-1 text-sm text-slate-400">Ergebnisbildschirme aus dem Spiel hochladen. Die App erkennt Qualifying{hasSprint ? ", Sprint" : ""} und Rennen und legt die Entwürfe an – du prüfst sie im Editor und veröffentlichst wie gewohnt.</p>
        </div>
      </div>

      {!visionReady ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><TriangleAlert size={18} className="mt-0.5 shrink-0" />Die Bilderkennung ist nicht eingerichtet (GEMINI_API_KEY fehlt in Vercel).</p>
      ) : (
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`mt-4 rounded-xl border-2 border-dashed p-4 text-center transition ${dragging ? "border-[var(--league-color)] bg-[color-mix(in_srgb,var(--league-color)_10%,transparent)]" : "border-slate-700"}`}
        >
          <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void readFiles([...(event.target.files ?? [])])} />
          <button type="button" disabled={reading || creating} onClick={() => fileInput.current?.click()} className="wizard-primary-button min-h-12">
            {reading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}
            {reading ? "Liest Bilder …" : "Bilder auswählen"}
          </button>
          <p className="mt-2 text-xs text-slate-500">oder hierher ziehen · Qualifying und Rennen gerne zusammen · mehrere Bilder pro Session (z. B. Liste geteilt) werden zusammengeführt</p>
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
                    onChange={(event) => patch(shot.id, { kind: event.target.value as ScreenshotKind })}
                    className={`h-8 max-w-full rounded-md border px-2 text-xs font-black uppercase tracking-[0.06em] ${kindStyles[shot.kind]}`}
                  >
                    <option value="qualifying">Qualifying</option>
                    {hasSprint || shot.kind === "sprint" ? <option value="sprint">Sprint</option> : null}
                    <option value="race">Rennen</option>
                    <option value="other">Ignorieren</option>
                  </select>
                ) : (
                  <span className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-bold ${shot.state === "error" ? "border-rose-500/40 text-rose-200" : "border-slate-700 text-slate-300"}`}>
                    {shot.state === "reading" ? <Loader2 size={13} className="animate-spin" /> : <TriangleAlert size={13} />}
                    {shot.state === "reading" ? "Liest …" : "Fehler"}
                  </span>
                )}
                <p className={`mt-1 truncate text-xs ${shot.state === "error" ? "text-rose-300" : "text-slate-400"}`} title={shot.note || shot.name}>{shot.note || shot.name}</p>
              </div>
              <button type="button" aria-label={`${shot.name} entfernen`} disabled={shot.state === "reading"} onClick={() => { URL.revokeObjectURL(shot.preview); setShots((current) => current.filter((entry) => entry.id !== shot.id)); }} className="grid size-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-white/5 hover:text-white disabled:opacity-30"><X size={16} /></button>
            </li>
          ))}
        </ul>
      ) : null}

      {usable.length ? (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-800 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-300">
            <Sparkles size={15} className="mr-1.5 inline text-[var(--league-color)]" />
            {(["qualifying", "sprint", "race"] as const).filter((kind) => counts[kind]).map((kind) => `${kindLabels[kind]} (${counts[kind]} ${counts[kind] === 1 ? "Bild" : "Bilder"})`).join(" · ")}
          </p>
          <button type="button" disabled={reading || creating} onClick={() => void createDrafts()} className="wizard-primary-button min-h-11">
            {creating ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
            {creating ? "Erstellt Entwürfe …" : "Entwürfe erstellen"}
          </button>
        </div>
      ) : null}

      {result ? (
        <div className="mt-4 space-y-2">
          <p role="status" className={`text-sm font-bold ${result.status === "success" ? "text-emerald-300" : "text-rose-300"}`}>{result.message}</p>
          {result.sessions.map((summary) => (
            <article key={summary.session} className="rounded-xl border border-slate-800 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-white">
                  {summary.status === "saved" ? <CheckCircle2 size={17} className="shrink-0 text-emerald-400" /> : <TriangleAlert size={17} className="shrink-0 text-amber-400" />}
                  <span className="min-w-0">{summary.message}</span>
                </p>
                {summary.status === "saved" ? (
                  <a href={editorHref(summary.session)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--league-color)] px-3 text-sm font-bold text-white hover:bg-[color-mix(in_srgb,var(--league-color)_15%,transparent)]">
                    Prüfen & bearbeiten <ChevronRight size={16} />
                  </a>
                ) : null}
              </div>
              {summary.status === "saved" ? (
                <p className="mt-1.5 text-xs text-slate-400">{summary.matched} von {summary.rows} Fahrern automatisch zugeordnet{summary.uncertain ? ` · ${summary.uncertain} unsicher gelesen` : ""}</p>
              ) : null}
              {summary.unmatched.length ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-200"><UserX size={14} />Im Editor Fahrer wählen:</span>
                  {summary.unmatched.map((name) => <span key={name} className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-100">{name}</span>)}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
