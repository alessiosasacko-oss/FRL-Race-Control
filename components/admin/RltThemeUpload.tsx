"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FileArchive, RotateCcw, Upload } from "lucide-react";

type Status = { kind: "idle" | "busy" | "done" | "error"; message: string };

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/rlt-theme", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Das hat nicht geklappt.");
  return data;
}

/** Uploads a theme zip straight to private storage (no size limit of the app server), then activates it. */
export default function RltThemeUpload({ hasUploadedTheme }: { hasUploadedTheme: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle", message: "" });
  const busy = status.kind === "busy";

  async function upload(file: File) {
    if (!/\.zip$/i.test(file.name)) return setStatus({ kind: "error", message: "Bitte die Theme-Zip auswählen." });
    if (file.size > 50 * 1024 * 1024) return setStatus({ kind: "error", message: "Die Zip ist größer als 50 MB." });
    try {
      setStatus({ kind: "busy", message: "Upload wird vorbereitet …" });
      const target = await post({ action: "upload-url" }) as { objectPath: string; signedUrl: string };
      setStatus({ kind: "busy", message: `Lade ${(file.size / 1024 / 1024).toFixed(1)} MB hoch …` });
      const response = await fetch(target.signedUrl, { method: "PUT", headers: { "content-type": "application/zip", "x-upsert": "true" }, body: file });
      if (!response.ok) throw new Error("Der Upload ist fehlgeschlagen. Bitte erneut versuchen.");
      setStatus({ kind: "busy", message: "Theme wird geprüft …" });
      const result = await post({ action: "activate", objectPath: target.objectPath }) as { theme: { name: string; version: string } };
      setStatus({ kind: "done", message: `„${result.theme.name}“ ${result.theme.version} ist jetzt aktiv.` });
      router.refresh();
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Das hat nicht geklappt." });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function reset() {
    try {
      setStatus({ kind: "busy", message: "Wird zurückgesetzt …" });
      await post({ action: "deactivate" });
      setStatus({ kind: "done", message: "Das mitgelieferte F1-2024-Theme ist wieder aktiv." });
      router.refresh();
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Das hat nicht geklappt." });
    }
  }

  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept=".zip,application/zip" className="sr-only" id="rlt-theme-file" disabled={busy}
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label htmlFor="rlt-theme-file" aria-disabled={busy}
          className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 font-black text-white hover:bg-blue-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <Upload size={18} /> Theme-Zip hochladen
        </label>
        {hasUploadedTheme && (
          <button type="button" onClick={() => void reset()} disabled={busy}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-60">
            <RotateCcw size={18} /> Auf F1-2024 zurücksetzen
          </button>
        )}
      </div>
      {status.message && (
        <p role="status" className={`flex items-start gap-2 text-sm font-semibold ${status.kind === "error" ? "text-rose-300" : status.kind === "done" ? "text-emerald-300" : "text-slate-300"}`}>
          <FileArchive size={16} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{status.message}</span>
        </p>
      )}
    </div>
  );
}
