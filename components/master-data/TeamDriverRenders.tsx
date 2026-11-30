"use client";

import Image from "next/image";
import { ImagePlus, Trash2, Undo2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TeamOrganizationItem } from "@/lib/master-data/types";
import { DRIVER_RENDER_MAX_BYTES } from "@/lib/storage/driver-image";
import { dispatchAppDataChanged } from "@/lib/live/data-events";

type Props = Pick<TeamOrganizationItem, "id" | "name" | "driverOneGraphicImageUrl" | "driverTwoGraphicImageUrl" | "currentSeasonId" | "currentSeasonName" | "leagues">;
type Slot = 1 | 2;
type SeatHolder = { leagueCode: string; id: number; number: number; name: string };

const ACCEPTED_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);
const MAX_MEGABYTES = DRIVER_RENDER_MAX_BYTES / (1024 * 1024);
/** Checkerboard so transparent renders are recognisable as transparent. */
const transparencyBackground = {
  backgroundColor: "#0b1120",
  backgroundImage: "repeating-conic-gradient(rgb(148 163 184 / 0.12) 0% 25%, transparent 0% 50%)",
  backgroundSize: "22px 22px",
};

export default function TeamDriverRenders({ team }: { team: Props }) {
  const holders = (slot: Slot): SeatHolder[] => team.leagues.flatMap((league) => league.primaryDrivers
    .filter((driver) => driver.graphicSlot === slot)
    .map((driver) => ({ leagueCode: league.code, id: driver.id, number: driver.number, name: driver.name })));
  const staffedLeagues = team.leagues.filter((league) => league.primaryDrivers.length > 0);
  return <section id={`team-${team.id}-graphics`} className="mt-6 min-w-0 scroll-mt-24 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/50" aria-labelledby={`team-renders-${team.id}`}>
    <div className="h-1 bg-[var(--color-primary)]" />
    <div className="p-4 sm:p-5">
      <p className="eyebrow">Grafiken &amp; Tabellen</p>
      <h3 id={`team-renders-${team.id}`} className="mt-1 text-lg font-black uppercase text-white sm:text-xl">Fahrerbilder für {team.name}</h3>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Lade hier zwei freigestellte PNG-Bilder hoch – <strong className="text-slate-200">Fahrer 1</strong> und <strong className="text-slate-200">Fahrer 2</strong>. Sie erscheinen automatisch in allen Grafiken (Rennergebnis, Quali, Fahrer- und Team-WM, Pole, Sieger, Front Row, Podium) – für alle Ligen F1–F6. Ganzkörperbilder werden automatisch von Kopf bis Hüfte gezeigt.
      </p>
      <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
        Welcher Fahrer Bild 1 oder 2 bekommt, legst du unten fest. Ohne Zuordnung bekommt der besser platzierte Fahrer des Teams Bild 1.
      </p>
      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        {([1, 2] as const).map((slot) => <RenderUpload
          key={`${team.id}-${slot}`}
          organizationId={team.id}
          slot={slot}
          initialUrl={slot === 1 ? team.driverOneGraphicImageUrl : team.driverTwoGraphicImageUrl}
          holders={holders(slot)}
        />)}
      </div>
      <div className="mt-6 border-t border-slate-800 pt-5">
        <h4 className="font-black text-white">Sitzplatz-Zuordnung{team.currentSeasonName ? ` · ${team.currentSeasonName}` : ""}</h4>
        <p className="mt-1 text-sm leading-6 text-slate-400">Gilt für diese Saison und Liga. Bereits veröffentlichte Ergebnisse behalten ihren gespeicherten Sitzplatz; alte Rennen ohne gespeicherten Sitz nutzen die Saisonzuordnung nur, solange der Fahrer noch für dieses Team fährt.</p>
        {!team.currentSeasonId
          ? <p className="mt-3 text-sm text-slate-400">Die Sitzplatz-Zuordnung ist verfügbar, sobald eine Saison aktiv ist.</p>
          : staffedLeagues.length === 0
            ? <p className="mt-3 text-sm text-slate-400">Diesem Team sind in der aktuellen Saison noch keine Stammfahrer zugewiesen.</p>
            : <div className="mt-3 grid min-w-0 gap-3 xl:grid-cols-2">{staffedLeagues.map((league) => <SlotAssignment
                key={`${team.id}-${team.currentSeasonId}-${league.id}-${league.primaryDrivers.map((driver) => `${driver.id}:${driver.graphicSlot}`).join(",")}`}
                organizationId={team.id}
                seasonId={team.currentSeasonId!}
                league={league}
              />)}</div>}
      </div>
    </div>
  </section>;
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function RenderUpload({ organizationId, slot, initialUrl, holders }: { organizationId: number; slot: Slot; initialUrl: string | null; holders: SeatHolder[] }) {
  const [url, setUrl] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ url: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const endpoint = `/api/admin/teams/${organizationId}/driver-renders/${slot}`;
  const inputId = `team-${organizationId}-render-${slot}`;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  function resetSelection() {
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = "";
  }

  function choose(next: File | null) {
    setMessage(null);
    if (!next) return resetSelection();
    if (!ACCEPTED_TYPES.has(next.type.toLowerCase())) {
      resetSelection();
      return setMessage({ tone: "error", text: "Nur PNG, WebP oder JPEG sind erlaubt." });
    }
    if (next.size > DRIVER_RENDER_MAX_BYTES) {
      resetSelection();
      return setMessage({ tone: "error", text: `Die Datei ist ${formatBytes(next.size)} groß. Maximal ${MAX_MEGABYTES} MB – exportiere das Bild z. B. als WebP.` });
    }
    const objectUrl = URL.createObjectURL(next);
    const probe = new window.Image();
    probe.onload = () => {
      setFile(next);
      setPreview({ url: objectUrl, width: probe.naturalWidth, height: probe.naturalHeight });
      if (probe.naturalHeight < 900) setMessage({ tone: "info", text: "Hinweis: Für gestochen scharfe Grafiken sind mindestens 900 px Bildhöhe empfehlenswert." });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resetSelection();
      setMessage({ tone: "error", text: "Die Datei konnte nicht als Bild gelesen werden." });
    };
    probe.src = objectUrl;
  }

  async function save(remove: boolean) {
    if (busy || (!remove && !file)) return;
    if (remove && !window.confirm(`Fahrerbild ${slot} wirklich entfernen? Die Grafiken verwenden danach wieder die Ersatzbilder.`)) return;
    setBusy(true); setMessage(null);
    try {
      const body = new FormData();
      if (!remove && file) body.set("image", file);
      const response = await fetch(endpoint, { method: remove ? "DELETE" : "POST", body: remove ? undefined : body });
      const payload = await response.json().catch(() => null) as { imageUrl?: string | null; message?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? "Bild konnte nicht gespeichert werden.");
      setUrl(payload?.imageUrl ?? null);
      resetSelection();
      setMessage({ tone: "success", text: remove ? "Fahrerbild entfernt." : "Fahrerbild gespeichert." });
      dispatchAppDataChanged(["teams", "results"]);
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Bild konnte nicht gespeichert werden." });
    } finally { setBusy(false); }
  }

  const shown = preview?.url ?? url;
  return <div className="flex min-w-0 flex-col rounded-xl border border-slate-800 bg-slate-950/40 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-base font-black text-white">Fahrerbild {slot}</h4>
      <span className={`rounded-full px-2.5 py-1 text-[0.7rem] font-bold ${preview ? "border border-amber-400/40 bg-amber-400/10 text-amber-200" : url ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200" : "border border-slate-700 text-slate-400"}`}>
        {preview ? "Neue Auswahl · noch nicht gespeichert" : url ? "Gespeichert" : "Kein Bild"}
      </span>
    </div>
    <p className="mt-1 min-h-5 text-xs leading-5 text-slate-400">
      {holders.length ? <>Sitz {slot}: {holders.map((holder) => `${holder.leagueCode} #${holder.number} ${holder.name}`).join(" · ")}</> : `Sitz ${slot} ist in der aktuellen Saison noch keinem Fahrer zugeordnet.`}
    </p>
    <div className="mt-3 flex h-64 min-w-0 items-end justify-center overflow-hidden rounded-lg border border-slate-800 sm:h-72" style={transparencyBackground}>
      {shown
        ? <Image src={shown} alt={`Fahrerbild ${slot}${preview ? " (Vorschau)" : ""}`} width={preview?.width || 480} height={preview?.height || 640} unoptimized className="h-full w-full object-contain object-bottom" />
        : <span className="m-auto flex flex-col items-center gap-2 text-sm text-slate-500"><ImagePlus size={28} aria-hidden="true" />Noch kein Fahrerbild</span>}
    </div>
    <p className="mt-2 text-xs leading-5 text-slate-500">
      {preview && file ? `${file.name} · ${preview.width} × ${preview.height} px · ${formatBytes(file.size)}` : `PNG mit Transparenz, WebP oder JPEG · max. ${MAX_MEGABYTES} MB · wird nie verzerrt`}
    </p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <label htmlFor={inputId} className={`wizard-secondary-button min-h-12 cursor-pointer justify-center ${busy ? "pointer-events-none opacity-50" : ""}`}>
        <ImagePlus size={17} aria-hidden="true" />{url || preview ? "Anderes Bild wählen" : "Bild auswählen"}
      </label>
      <input id={inputId} ref={input} type="file" accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg" disabled={busy} onChange={(event) => choose(event.target.files?.[0] ?? null)} className="sr-only" />
      {preview
        ? <button type="button" disabled={busy} onClick={() => void save(false)} className="wizard-primary-button min-h-12 justify-center"><Upload size={17} aria-hidden="true" />{busy ? "Wird gespeichert …" : url ? "Bild ersetzen" : "Bild hochladen"}</button>
        : url
          ? <button type="button" disabled={busy} onClick={() => void save(true)} className="wizard-secondary-button min-h-12 justify-center text-red-200"><Trash2 size={17} aria-hidden="true" />{busy ? "Wird entfernt …" : "Bild entfernen"}</button>
          : null}
      {preview ? <button type="button" disabled={busy} onClick={() => { resetSelection(); setMessage(null); }} className="wizard-secondary-button min-h-12 justify-center sm:col-span-2"><Undo2 size={17} aria-hidden="true" />Auswahl verwerfen</button> : null}
    </div>
    <p role="status" aria-live="polite" className={`mt-3 min-h-5 break-words text-sm ${message?.tone === "error" ? "text-red-300" : message?.tone === "success" ? "text-emerald-300" : "text-slate-300"}`}>{message?.text ?? ""}</p>
  </div>;
}

function SlotAssignment({ organizationId, seasonId, league }: { organizationId: number; seasonId: number; league: Props["leagues"][number] }) {
  const [one, setOne] = useState(String(league.primaryDrivers.find((driver) => driver.graphicSlot === 1)?.id ?? ""));
  const [two, setTwo] = useState(String(league.primaryDrivers.find((driver) => driver.graphicSlot === 2)?.id ?? ""));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const savedOne = String(league.primaryDrivers.find((driver) => driver.graphicSlot === 1)?.id ?? "");
  const savedTwo = String(league.primaryDrivers.find((driver) => driver.graphicSlot === 2)?.id ?? "");
  const changed = one !== savedOne || two !== savedTwo;
  const duplicate = Boolean(one && one === two);
  async function save() {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch(`/api/admin/teams/${organizationId}/graphic-slots`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonId, leagueId: league.id, driverOneId: one ? Number(one) : null, driverTwoId: two ? Number(two) : null }) });
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? "Zuordnung konnte nicht gespeichert werden.");
      setMessage({ error: false, text: payload?.message ?? "Gespeichert." }); dispatchAppDataChanged(["teams", "drivers", "results"]);
    } catch (error) { setMessage({ error: true, text: error instanceof Error ? error.message : "Zuordnung konnte nicht gespeichert werden." }); }
    finally { setBusy(false); }
  }
  return <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h5 className="font-bold text-white">{league.code} · Fahrersitze</h5>
      {!savedOne && !savedTwo ? <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[0.7rem] font-bold text-amber-200">Noch nicht zugeordnet</span> : null}
    </div>
    <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      {[{ slot: 1, value: one, change: setOne }, { slot: 2, value: two, change: setTwo }].map(({ slot, value, change }) => <label key={slot} className="master-label min-w-0">Sitz {slot} · Fahrerbild {slot}<select value={value} disabled={busy} onChange={(event) => { change(event.target.value); setMessage(null); }} className="form-control mt-2 min-h-12 w-full min-w-0"><option value="">Nicht zugeordnet · Ersatzbild</option>{league.primaryDrivers.map((driver) => <option key={driver.id} value={driver.id}>#{driver.number} {driver.name}</option>)}</select></label>)}
    </div>
    {duplicate ? <p role="alert" className="mt-2 text-sm text-red-300">Ein Fahrer kann nur einen Sitz belegen.</p> : null}
    <button type="button" disabled={busy || duplicate || !changed} onClick={() => void save()} className="wizard-secondary-button mt-3 min-h-12 w-full justify-center sm:w-auto">{busy ? "Speichert …" : "Sitze speichern"}</button>
    <p role="status" aria-live="polite" className={`mt-2 min-h-5 text-sm ${message?.error ? "text-red-300" : "text-emerald-300"}`}>{message?.text ?? ""}</p>
  </div>;
}
