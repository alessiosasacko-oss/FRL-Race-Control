"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Hash, Loader2, MessagesSquare, Pause, Play, RotateCcw, Search, TriangleAlert } from "lucide-react";
import type { ArchiveChannel, ArchiveImportOutcome, ArchiveScanResult } from "@/lib/archive/discord-archive";

type Entry = ArchiveScanResult["entries"][number];
type JobState = { state: "waiting" | "reading" | "done" | "skipped" | "error"; note: string };

const BUSY_WAIT_S = 60;
const MAX_BUSY_RETRIES = 5;

function flag(code: string | null): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return "❓";
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

const keyOf = (entry: Entry) => `${entry.channelId}:${entry.messageId}`;

async function json<T>(response: Response): Promise<T & { message?: string; code?: string }> {
  return (await response.json().catch(() => ({}))) as T & { message?: string; code?: string };
}

/**
 * Archive import straight from Discord: pick the old result channels, scan them for
 * posts like "R8 S7 Offizielle Endergebnisse", then every race is read by the image AI
 * and saved one after another (rate limits are waited out automatically).
 */
export default function DiscordArchiveImport({ visionReady }: { visionReady: boolean }) {
  const router = useRouter();
  const [channels, setChannels] = useState<ArchiveChannel[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<ArchiveScanResult | null>(null);
  const [redoImported, setRedoImported] = useState(false);
  const [jobs, setJobs] = useState<Record<string, JobState>>({});
  const [running, setRunning] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(0);
  const stopRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/archive/discord").then(async (response) => {
      const data = await json<{ channels?: ArchiveChannel[] }>(response);
      if (cancelled) return;
      if (!response.ok || !data.channels) {
        setLoadError(data.message ?? "Die Discord-Kanäle konnten nicht geladen werden.");
        setChannels([]);
        return;
      }
      setChannels(data.channels);
      setSelected(new Set(data.channels.filter((channel) => channel.suggested).map((channel) => channel.id)));
    }).catch(() => {
      if (!cancelled) { setLoadError("Die Discord-Kanäle konnten nicht geladen werden."); setChannels([]); }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!waitUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waitUntil]);

  const todo = useMemo(() => (scan?.entries ?? []).filter((entry) => !entry.sprint && (redoImported || !entry.imported)), [scan, redoImported]);
  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of scan?.entries ?? []) {
      const key = `${entry.league} · Saison ${entry.season}`;
      map.set(key, [...(map.get(key) ?? []), entry]);
    }
    return [...map];
  }, [scan]);
  const done = Object.values(jobs).filter((job) => job.state === "done").length;
  const failed = Object.values(jobs).filter((job) => job.state === "error").length;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function runScan() {
    setScanning(true);
    setScan(null);
    setJobs({});
    try {
      const response = await fetch("/api/admin/archive/discord", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ channelIds: [...selected] }) });
      const data = await json<ArchiveScanResult>(response);
      if (!response.ok) setScan({ entries: [], problems: [data.message ?? "Die Kanäle konnten nicht gelesen werden."] });
      else setScan({ entries: data.entries ?? [], problems: data.problems ?? [] });
    } catch {
      setScan({ entries: [], problems: ["Die Kanäle konnten nicht gelesen werden."] });
    } finally {
      setScanning(false);
    }
  }

  const setJob = (key: string, job: JobState) => setJobs((current) => ({ ...current, [key]: job }));

  async function importOne(entry: Entry): Promise<boolean> {
    const key = keyOf(entry);
    for (let attempt = 0; attempt <= MAX_BUSY_RETRIES; attempt++) {
      setJob(key, { state: "reading", note: attempt ? `Neuer Versuch ${attempt} …` : "KI liest die Tabelle …" });
      let response: Response;
      try {
        response = await fetch("/api/admin/archive/discord/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ channelId: entry.channelId, messageId: entry.messageId }) });
      } catch {
        setJob(key, { state: "error", note: "Keine Verbindung." });
        return true;
      }
      const data = await json<Partial<ArchiveImportOutcome>>(response);
      if (response.ok) {
        const extra = [data.uncertain ? `${data.uncertain} unsicher gelesen` : null, data.unlinked ? `${data.unlinked} ohne App-Konto` : null, ...(data.notes ?? [])].filter(Boolean).join(" · ");
        setJob(key, data.results ? { state: "done", note: `${data.race} · ${data.results} Fahrer${extra ? ` · ${extra}` : ""}` } : { state: "skipped", note: extra || "Übersprungen." });
        return true;
      }
      if (data.code === "NOT_CONFIGURED" || data.code === "INVALID_KEY") {
        setJob(key, { state: "error", note: data.message ?? "Die Bilderkennung ist nicht eingerichtet." });
        return false;
      }
      if (response.status === 503 && attempt < MAX_BUSY_RETRIES) {
        const until = Date.now() + BUSY_WAIT_S * 1000;
        setWaitUntil(until);
        setNow(Date.now());
        setJob(key, { state: "reading", note: "KI-Limit erreicht – warte kurz …" });
        while (Date.now() < until && !stopRef.current) await new Promise((resolve) => setTimeout(resolve, 500));
        setWaitUntil(0);
        if (stopRef.current) { setJob(key, { state: "waiting", note: "" }); return false; }
        continue;
      }
      setJob(key, { state: "error", note: data.message ?? "Fehlgeschlagen." });
      return true;
    }
    return true;
  }

  async function runAll(list: Entry[]) {
    stopRef.current = false;
    setRunning(true);
    setJobs((current) => ({ ...current, ...Object.fromEntries(list.map((entry) => [keyOf(entry), { state: "waiting", note: "" } as JobState])) }));
    for (const entry of list) {
      if (stopRef.current) break;
      if (!(await importOne(entry))) break;
    }
    setRunning(false);
    router.refresh();
  }

  const secondsLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;

  return (
    <section className="master-card min-w-0 space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-200"><MessagesSquare size={22} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-black text-white">Aus Discord einlesen</h2>
          <p className="mt-1 text-sm text-slate-400">
            Ergebnis-Kanäle wählen – die App sucht alle Posts wie „R8 S7 Offizielle Endergebnisse“, liest die Ergebnistabelle per KI und trägt jedes Rennen mit Platz, Punkten, Pole und schnellster Runde ins Archiv ein.
            Fahrer ohne App-Konto bleiben vorerst unter ihrem Namen und werden automatisch verknüpft, sobald sie sich registrieren.
          </p>
        </div>
      </div>

      {!visionReady ? (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><TriangleAlert size={18} className="mt-0.5 shrink-0" />Die Bilderkennung ist noch nicht eingerichtet (GEMINI_API_KEY fehlt in Vercel).</p>
      ) : null}

      <div>
        <p className="master-label">Kanäle</p>
        {channels === null ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" />Lade Discord-Kanäle …</p>
        ) : loadError ? (
          <p className="mt-2 text-sm text-rose-300">{loadError}</p>
        ) : channels.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Keine Kanäle mit Liga im Namen gefunden (z. B. „f1-ergebnisse“).</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {channels.map((channel) => (
              <label key={channel.id} className={`inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${selected.has(channel.id) ? "border-[var(--color-primary)] bg-[var(--color-primary)]/15 text-white" : "border-slate-700 text-slate-400"}`}>
                <input type="checkbox" checked={selected.has(channel.id)} onChange={() => toggle(channel.id)} disabled={running} className="size-4 accent-blue-600" />
                <Hash size={14} className="shrink-0" /><span className="truncate">{channel.name}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void runScan()} disabled={!selected.size || scanning || running} className="wizard-secondary-button min-h-11">
          {scanning ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}{scanning ? "Durchsuche Kanäle …" : "Kanäle durchsuchen"}
        </button>
        {scan?.entries.length ? (
          running ? (
            <button type="button" onClick={() => { stopRef.current = true; }} className="wizard-secondary-button min-h-11"><Pause size={17} />Anhalten</button>
          ) : (
            <button type="button" onClick={() => void runAll(todo)} disabled={!visionReady || !todo.length} className="wizard-primary-button min-h-11"><Play size={17} />{todo.length} Rennen einlesen</button>
          )
        ) : null}
      </div>

      {scan ? (
        <div className="space-y-3">
          {scan.problems.map((problem) => (
            <p key={problem} className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{problem}</p>
          ))}
          {scan.entries.length ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-300">
                <p>
                  <strong className="text-white">{scan.entries.length}</strong> Ergebnis-Posts gefunden
                  {scan.entries.some((entry) => entry.imported) ? ` · ${scan.entries.filter((entry) => entry.imported).length} schon im Archiv` : ""}
                  {scan.entries.some((entry) => entry.sprint) ? ` · ${scan.entries.filter((entry) => entry.sprint).length} Sprints (werden nicht gezählt)` : ""}
                </p>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={redoImported} onChange={(event) => setRedoImported(event.target.checked)} disabled={running} className="size-4 accent-blue-600" />
                  Schon importierte neu einlesen
                </label>
              </div>
              {running || done || failed ? (
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-[var(--color-primary)] transition-all" style={{ width: `${todo.length ? Math.round(((done + failed) / todo.length) * 100) : 0}%` }} /></div>
                  <p className="mt-2 text-xs text-slate-400">{done} eingelesen{failed ? ` · ${failed} mit Fehler` : ""}{secondsLeft ? ` · KI-Limit erreicht, geht in ${secondsLeft} s weiter` : ""}</p>
                </div>
              ) : null}
              <div className="space-y-2">
                {groups.map(([label, entries]) => (
                  <details key={label} open={groups.length <= 3} className="rounded-xl border border-slate-800 bg-slate-950/40">
                    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-bold text-white">
                      <span>{label}</span><span className="text-xs font-semibold text-slate-400">{entries.length} Rennen</span>
                    </summary>
                    <ul className="divide-y divide-slate-800 border-t border-slate-800">
                      {entries.map((entry) => {
                        const job = jobs[keyOf(entry)];
                        return (
                          <li key={keyOf(entry)} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                            <span className="w-9 shrink-0 font-mono font-black text-white">R{entry.round}</span>
                            <span aria-hidden="true" className="shrink-0">{flag(entry.countryCode)}</span>
                            <span className="min-w-0 flex-1 text-slate-300">
                              {job ? (
                                <span className={`flex items-start gap-1.5 ${job.state === "error" ? "text-rose-300" : job.state === "done" ? "text-emerald-300" : "text-slate-300"}`}>
                                  {job.state === "reading" ? <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin" /> : job.state === "done" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : job.state === "error" ? <TriangleAlert size={14} className="mt-0.5 shrink-0" /> : null}
                                  <span className="break-words">{job.note || "Wartet …"}</span>
                                </span>
                              ) : entry.sprint ? "Sprint – wird nicht gezählt" : entry.imported ? "Schon im Archiv" : `${entry.tables} Tabellenbild${entry.tables === 1 ? "" : "er"} · #${entry.channelName}`}
                            </span>
                            {job?.state === "error" && !running ? (
                              <button type="button" onClick={() => void runAll([entry])} aria-label={`R${entry.round} nochmal einlesen`} className="grid size-11 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-300 hover:text-white"><RotateCcw size={16} /></button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
