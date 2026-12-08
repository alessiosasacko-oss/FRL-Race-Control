"use client";

import { useRef, useState } from "react";
import { Car, ImagePlus, Trash2, UploadCloud } from "lucide-react";
import TeamCarStage from "@/components/remake/TeamCarStage";
import { dispatchAppDataChanged } from "@/lib/live/data-events";

type UploadState = { tone: "idle" | "success" | "error"; message: string };
const MAX_BYTES = 10 * 1024 * 1024;

/** Car picture of a team (PNG with transparent background works best); shown large on the team cards. */
export default function TeamCarUploader({
  organizationId,
  teamName,
  shortName,
  primaryColor,
  logoUrl,
  initialCarImageUrl,
}: {
  organizationId: number;
  teamName: string;
  shortName: string;
  primaryColor: string;
  logoUrl: string | null;
  initialCarImageUrl: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [carImageUrl, setCarImageUrl] = useState(initialCarImageUrl);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<UploadState>({ tone: "idle", message: "" });

  function choose(next: File | null) {
    setState({ tone: "idle", message: "" });
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    if (!next) return setFile(null);
    if (next.size > MAX_BYTES) {
      setFile(null);
      return setState({ tone: "error", message: "Diese Datei ist zu groß. Maximal 10 MB." });
    }
    if (!new Set(["image/png", "image/webp", "image/jpeg"]).has(next.type.toLowerCase())) {
      setFile(null);
      return setState({ tone: "error", message: "Nur PNG, WebP und JPEG sind erlaubt." });
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setState({ tone: "idle", message: "Autobild wird hochgeladen …" });
    try {
      const body = new FormData();
      body.set("car", file);
      const response = await fetch(`/api/admin/teams/${organizationId}/car`, { method: "POST", body });
      const payload = (await response.json().catch(() => null)) as { message?: string; carImageUrl?: string } | null;
      if (!response.ok || !payload?.carImageUrl) throw new Error(payload?.message ?? "Das Autobild konnte nicht gespeichert werden.");
      setCarImageUrl(payload.carImageUrl);
      choose(null);
      if (input.current) input.current.value = "";
      setState({ tone: "success", message: payload.message ?? "Autobild wurde gespeichert." });
      dispatchAppDataChanged(["teams", "championship"]);
    } catch (error: unknown) {
      setState({ tone: "error", message: error instanceof Error ? error.message : "Das Autobild konnte nicht gespeichert werden." });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!carImageUrl || busy || !window.confirm("Autobild wirklich entfernen?")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/teams/${organizationId}/car`, { method: "DELETE" });
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? "Das Autobild konnte nicht entfernt werden.");
      setCarImageUrl(null);
      setState({ tone: "success", message: payload?.message ?? "Autobild wurde entfernt." });
      dispatchAppDataChanged(["teams", "championship"]);
    } catch (error: unknown) {
      setState({ tone: "error", message: error instanceof Error ? error.message : "Das Autobild konnte nicht entfernt werden." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 min-w-0 rounded-2xl border border-slate-800 bg-slate-950/35 p-4 sm:p-5" aria-labelledby={`team-car-${organizationId}`}>
      <div className="flex items-center gap-2">
        <Car size={20} className="text-cyan-300" aria-hidden="true" />
        <h3 id={`team-car-${organizationId}`} className="font-black text-white">Autobild</h3>
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-400">PNG mit durchsichtigem Hintergrund, Auto von der Seite · maximal 10 MB. Leere Ränder werden automatisch abgeschnitten. Auf der Team-Karte steht das Logo über dem Auto.</p>

      <div className="mt-3 overflow-hidden rounded-xl border border-slate-800 bg-[#16171B]">
        <TeamCarStage team={{ name: teamName, shortName, color: primaryColor, logoUrl, carImageUrl: preview ?? carImageUrl }} className="h-44 sm:h-52" unoptimized={Boolean(preview)} />
      </div>

      <div className="mt-3 grid min-w-0 gap-2 sm:flex sm:flex-wrap">
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="wizard-secondary-button min-h-11 w-full sm:w-auto">
          <ImagePlus size={17} aria-hidden="true" /> {file ? file.name : "Datei auswählen"}
        </button>
        <input ref={input} type="file" accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg" onChange={(event) => choose(event.target.files?.item(0) ?? null)} className="sr-only" />
        <button type="button" onClick={upload} disabled={!file || busy} className="wizard-primary-button min-h-11 w-full sm:w-auto">
          <UploadCloud size={17} aria-hidden="true" /> {carImageUrl ? "Autobild ersetzen" : "Autobild hochladen"}
        </button>
        {carImageUrl ? <button type="button" onClick={remove} disabled={busy} className="wizard-secondary-button min-h-11 w-full border-red-500/30 text-red-200 sm:w-auto"><Trash2 size={17} aria-hidden="true" /> Entfernen</button> : null}
      </div>
      <p role="status" aria-live="polite" className={`mt-3 min-h-5 text-sm ${state.tone === "error" ? "text-red-300" : state.tone === "success" ? "text-emerald-300" : "text-slate-400"}`}>{state.message}</p>
    </section>
  );
}
