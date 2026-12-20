"use client";

import { Check, Download, ImageIcon, Loader2, RefreshCcw, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ResultSession } from "@/domain";
import { mediaFileName, mediaItemsForSessions, type MediaItem } from "@/lib/graphics/media-package";
import { createZip } from "@/lib/graphics/zip";

type GlobalState = { complete: boolean; leagues: Array<{ id: number; code: string; done: boolean }> };
type ItemState = { status: "idle" | "rendering" | "ready" | "error" | "sending" | "sent"; url?: string; message?: string };

type Props = {
  raceId: number;
  leagueId: number;
  leagueCode: string;
  round: number;
  publishedSessions: ResultSession[];
  global: GlobalState | null;
  lastPosted: { league: string | null; global: string | null };
};

const dateTime = (value: string) => new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(value));

async function errorMessage(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { message?: string } | null;
  return body?.message ?? fallback;
}

function StatusIcon({ state }: { state: ItemState | undefined }) {
  if (!state || state.status === "idle") return null;
  if (state.status === "rendering" || state.status === "sending") return <Loader2 size={15} className="animate-spin text-slate-400" />;
  if (state.status === "error") return <X size={15} className="text-red-300" />;
  return <Check size={15} className={state.status === "sent" ? "text-emerald-300" : "text-slate-300"} />;
}

export default function ResultMediaPanel({ raceId, leagueId, leagueCode, round, publishedSessions, global, lastPosted }: Props) {
  const items = mediaItemsForSessions(publishedSessions);
  const [selected, setSelected] = useState(() => new Set(items.filter((item) => item.defaultSelected).map((item) => item.type)));
  const [states, setStates] = useState<Record<string, ItemState>>({});
  const [busy, setBusy] = useState<null | "render" | "send" | "zip" | "global">(null);
  const [note, setNote] = useState("");
  const [globalPreview, setGlobalPreview] = useState<ItemState>({ status: "idle" });
  const urls = useRef(new Set<string>());
  useEffect(() => () => { for (const url of urls.current) URL.revokeObjectURL(url); }, []);

  const label = leagueCode.replace(/^FRL[-\s]*/i, "");
  const chosen = items.filter((item) => selected.has(item.type));
  const update = (type: string, state: ItemState) => setStates((current) => ({ ...current, [type]: { ...current[type], ...state } }));
  const keepUrl = (blob: Blob) => { const url = URL.createObjectURL(blob); urls.current.add(url); return url; };

  async function renderOne(item: MediaItem) {
    update(item.type, { status: "rendering", message: undefined });
    const response = await fetch("/api/admin/results/graphics/preview", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ raceId, leagueId, resultSessionId: null, session: item.session, type: item.type }),
    });
    if (!response.ok) return update(item.type, { status: "error", message: await errorMessage(response, "Konnte nicht erzeugt werden.") });
    update(item.type, { status: "ready", url: keepUrl(await response.blob()) });
  }

  async function renderAll() {
    setBusy("render"); setNote("");
    const queue = [...chosen];
    await Promise.all([0, 1].map(async () => { for (let item = queue.shift(); item; item = queue.shift()) await renderOne(item); }));
    setBusy(null);
  }

  async function downloadZip() {
    setBusy("zip");
    const files = [];
    for (const item of chosen) {
      const url = states[item.type]?.url;
      if (!url) continue;
      files.push({ name: mediaFileName({ leagueCode: label, round, type: item.type }), data: new Uint8Array(await (await fetch(url)).arrayBuffer()) });
    }
    if (globalPreview.url) files.push({ name: mediaFileName({ leagueCode: "FRL", round, type: "GLOBAL_TCWM" }), data: new Uint8Array(await (await fetch(globalPreview.url)).arrayBuffer()) });
    const zip = createZip(files);
    const link = document.createElement("a");
    link.href = keepUrl(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
    link.download = `${label}-R${String(round).padStart(2, "0")}-grafiken.zip`;
    link.click();
    setBusy(null);
  }

  async function sendAll() {
    if (!chosen.length) return;
    const again = lastPosted.league ? `\n\nAchtung: ${label} wurde bereits am ${dateTime(lastPosted.league)} gesendet.` : "";
    if (!window.confirm(`${chosen.length} Grafiken von ${label} jetzt mit dem Bot auf Discord posten?${again}`)) return;
    setBusy("send"); setNote("");
    let sent = 0;
    for (const item of chosen) {
      update(item.type, { status: "sending", message: undefined });
      const response = await fetch("/api/admin/results/graphics/discord", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ raceId, leagueId, type: item.type }),
      });
      if (response.ok) { sent += 1; update(item.type, { status: "sent" }); }
      else update(item.type, { status: "error", message: await errorMessage(response, "Senden fehlgeschlagen.") });
    }
    setNote(`${sent} von ${chosen.length} Grafiken auf Discord gepostet.`);
    setBusy(null);
  }

  async function renderGlobal() {
    setBusy("global"); setGlobalPreview({ status: "rendering" });
    const response = await fetch("/api/admin/results/graphics/global", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raceId }) });
    setGlobalPreview(response.ok ? { status: "ready", url: keepUrl(await response.blob()) } : { status: "error", message: await errorMessage(response, "Konnte nicht erzeugt werden.") });
    setBusy(null);
  }

  async function sendGlobal() {
    const again = lastPosted.global ? `\n\nAchtung: wurde bereits am ${dateTime(lastPosted.global)} gesendet.` : "";
    if (!window.confirm(`Gesamt-TCWM jetzt auf Discord posten?${again}`)) return;
    setBusy("global"); setGlobalPreview((current) => ({ ...current, status: "sending", message: undefined }));
    const response = await fetch("/api/admin/results/graphics/discord", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raceId, type: "GLOBAL_TCWM" }) });
    const message = response.ok ? undefined : await errorMessage(response, "Senden fehlgeschlagen.");
    setGlobalPreview((current) => ({ ...current, status: response.ok ? "sent" : "error", message }));
    setBusy(null);
  }

  const rendered = chosen.filter((item) => states[item.type]?.url).length + (globalPreview.url ? 1 : 0);

  return (
    <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="media-title">
      <p className="eyebrow">{label} · Runde {String(round).padStart(2, "0")}</p>
      <h2 id="media-title" className="mt-1 text-xl font-black uppercase text-white">Grafiken &amp; Discord</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Erzeuge alle Grafiken von {label}, speichere sie als ZIP auf deinem PC und poste das komplette Paket mit dem Bot in die eingestellten Discord-Kanäle.
        {lastPosted.league ? <> Zuletzt gesendet: <strong className="text-slate-200">{dateTime(lastPosted.league)}</strong>.</> : null}
      </p>
      <p className="mt-1 text-xs text-slate-500">Quali-/Rennergebnis, Pole, Front Row und WM-Tabellen im Racing-League-Tools-Theme von <strong className="font-semibold text-slate-300">Dark373</strong> – mit Erlaubnis, nur für FRL.</p>

      {items.length === 0 ? <p className="mt-4 text-sm text-slate-400">Noch keine veröffentlichte Session in {label}.</p> : (
        <>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const state = states[item.type];
              return (
                <li key={item.type} className="min-w-0 rounded-md border border-slate-800 bg-black/20">
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3">
                    <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={selected.has(item.type)} disabled={busy !== null}
                      onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(item.type); else next.delete(item.type); return next; })} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{item.label}</span>
                    <StatusIcon state={state} />
                  </label>
                  {state?.message ? <p className="px-3 pb-2 text-xs text-red-300">{state.message}</p> : null}
                  {state?.url ? (
                    <a href={state.url} target="_blank" rel="noreferrer" className="block border-t border-slate-800 bg-black p-1.5" title="In voller Größe öffnen">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                      <img src={state.url} alt={item.label} className="mx-auto max-h-40 w-auto max-w-full object-contain" />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void renderAll()} disabled={busy !== null || !chosen.length} className="wizard-secondary-button">
              <RefreshCcw size={16} className={busy === "render" ? "animate-spin" : ""} /> {busy === "render" ? "Rendert …" : `${chosen.length} Grafiken rendern`}
            </button>
            <button type="button" onClick={() => void downloadZip()} disabled={busy !== null || rendered === 0} className="wizard-secondary-button">
              <Download size={16} /> Als ZIP speichern
            </button>
            <button type="button" onClick={() => void sendAll()} disabled={busy !== null || !chosen.length} className="wizard-primary-button">
              <Send size={16} /> {busy === "send" ? "Sendet …" : `${label} an Discord senden`}
            </button>
          </div>
          {note ? <p role="status" className="mt-3 text-sm font-semibold text-emerald-300">{note}</p> : null}
        </>
      )}

      {global ? (
        <div className="mt-6 border-t border-slate-800 pt-5">
          <h3 className="text-base font-black uppercase text-white">Gesamt-TCWM</h3>
          <p className="mt-1 text-sm text-slate-400">Team-WM über alle Ligen. Veröffentlichen geht erst, wenn alle Ligen dieses Wochenendes fertig sind.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {global.leagues.map((league) => (
              <span key={league.id} className={`inline-flex min-h-8 items-center gap-1 rounded-sm border px-2.5 text-xs font-black ${league.done ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : "border-slate-700 text-slate-400"}`}>
                {league.done ? <Check size={13} /> : null}{league.code}{league.done ? "" : " · offen"}
              </span>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void renderGlobal()} disabled={busy !== null} className="wizard-secondary-button">
              <ImageIcon size={16} /> {globalPreview.status === "rendering" ? "Rendert …" : global.complete ? "Gesamt-TCWM rendern" : "Vorschau (Entwurf)"}
            </button>
            {globalPreview.url ? (
              <a href={globalPreview.url} download={mediaFileName({ leagueCode: "FRL", round, type: "GLOBAL_TCWM" })} className="wizard-secondary-button"><Download size={16} /> PNG speichern</a>
            ) : null}
            <button type="button" onClick={() => void sendGlobal()} disabled={busy !== null || !global.complete} className="wizard-primary-button" title={global.complete ? undefined : "Erst wenn alle Ligen fertig sind"}>
              <Send size={16} /> Gesamt-TCWM an Discord
            </button>
          </div>
          {!global.complete ? <p className="mt-2 text-xs text-amber-200">Noch offen: {global.leagues.filter((league) => !league.done).map((league) => league.code).join(", ")}</p> : null}
          {lastPosted.global ? <p className="mt-2 text-xs text-slate-500">Zuletzt gesendet: {dateTime(lastPosted.global)}</p> : null}
          {globalPreview.message ? <p className="mt-2 text-sm text-red-300">{globalPreview.message}</p> : null}
          {globalPreview.status === "sent" ? <p className="mt-2 text-sm font-semibold text-emerald-300">Gesamt-TCWM auf Discord gepostet.</p> : null}
          {globalPreview.url ? (
            <a href={globalPreview.url} target="_blank" rel="noreferrer" className="mt-3 block rounded-md border border-slate-800 bg-black p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={globalPreview.url} alt="Gesamt-TCWM" className="mx-auto max-h-72 w-auto max-w-full object-contain" />
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
