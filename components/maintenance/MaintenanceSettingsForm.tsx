"use client";

import { useActionState, useRef, useState } from "react";
import { Construction, ImagePlus, Power, Save, Trash2, UserRoundCheck } from "lucide-react";
import { saveMaintenanceContentAction, startPreviewTestAction, toggleMaintenanceAction, toggleProfilePreviewAction, type MaintenanceActionState } from "@/lib/maintenance/actions";
import { MAINTENANCE_DEFAULTS, MAINTENANCE_LIMITS, type MaintenanceSettings } from "@/lib/maintenance/content";
import MaintenanceView from "./MaintenanceView";

const initialState: MaintenanceActionState = { status: "idle", message: "" };

function Message({ state }: { state: MaintenanceActionState }) {
  if (state.status === "idle") return null;
  return <p role="status" className={`text-sm font-semibold ${state.status === "error" ? "text-rose-300" : "text-emerald-300"}`}>{state.message}</p>;
}

export default function MaintenanceSettingsForm({ settings }: { settings: MaintenanceSettings }) {
  const [toggleState, toggle, toggling] = useActionState(toggleMaintenanceAction, initialState);
  const [saveState, save, saving] = useActionState(saveMaintenanceContentAction, initialState);
  const [previewState, togglePreview, togglingPreview] = useActionState(toggleProfilePreviewAction, initialState);
  const [title, setTitle] = useState(settings.title);
  const [message, setMessage] = useState(settings.message);
  const [backgroundUrl, setBackgroundUrl] = useState(settings.backgroundUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setUploading(true);
    setUploadError("");
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch("/api/admin/maintenance/background", { method: "POST", body });
      const data = (await response.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!response.ok || !data.url) throw new Error(data.message ?? "Upload fehlgeschlagen.");
      setBackgroundUrl(data.url);
    } catch (error: unknown) {
      setUploadError(error instanceof Error ? error.message : "Upload fehlgeschlagen.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 space-y-6">
        <section className={`master-card min-w-0 border ${settings.enabled ? "border-amber-500/50" : "border-transparent"}`}>
          <div className="flex items-start gap-3">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${settings.enabled ? "bg-amber-500/20 text-amber-200" : "bg-slate-800 text-slate-300"}`}><Construction size={22} /></span>
            <div>
              <h2 className="text-lg font-black text-white">{settings.enabled ? "Wartungsmodus ist AN" : "Wartungsmodus ist aus"}</h2>
              <p className="mt-1 text-sm text-slate-400">
                {settings.enabled
                  ? "Alle außer Inhaber, Co-Inhaber und Head of FRL Race Control sehen gerade die Update-Seite rechts."
                  : "Ist er an, sehen alle außer Inhaber, Co-Inhaber und Head of FRL Race Control nur noch die Update-Seite. Ihr könnt in Ruhe testen."}
              </p>
            </div>
          </div>
          <form action={toggle} className="mt-4 space-y-2">
            <input type="hidden" name="enabled" value={settings.enabled ? "false" : "true"} />
            <button disabled={toggling} className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-black text-white disabled:opacity-60 ${settings.enabled ? "bg-emerald-600 hover:bg-emerald-500" : "bg-amber-600 hover:bg-amber-500"}`}>
              <Power size={18} />{toggling ? "Einen Moment …" : settings.enabled ? "Wartungsmodus beenden" : "Wartungsmodus starten"}
            </button>
            <Message state={toggleState} />
          </form>
        </section>

        <section className={`master-card min-w-0 border ${settings.profilePreview ? "border-blue-500/50" : "border-transparent"}`}>
          <div className="flex items-start gap-3">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${settings.profilePreview ? "bg-blue-500/20 text-blue-200" : "bg-slate-800 text-slate-300"}`}><UserRoundCheck size={22} /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-black text-white">{settings.profilePreview ? "Profil-Vorschau ist AN" : "Profil-Vorschau ist aus"}</h2>
              <p className="mt-1 text-sm text-slate-400">
                Ist sie an, sehen alle außer Inhaber, Co-Inhaber und Head of FRL Race Control nur ihr <strong className="text-slate-200">eigenes Profil</strong> (Rennen, Siege, Podien …) und die <strong className="text-slate-200">Einstellungen</strong>, z. B. um Twitch zu verbinden – mit oder ohne Wartungsmodus. Paddock, Ergebnisse, Teams und alles andere bleiben gesperrt.
              </p>
            </div>
          </div>
          <form action={togglePreview} className="mt-4 space-y-2">
            <input type="hidden" name="profilePreview" value={settings.profilePreview ? "false" : "true"} />
            <button disabled={togglingPreview} className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-black text-white disabled:opacity-60 ${settings.profilePreview ? "bg-slate-700 hover:bg-slate-600" : "bg-blue-600 hover:bg-blue-500"}`}>
              <UserRoundCheck size={18} />{togglingPreview ? "Einen Moment …" : settings.profilePreview ? "Profil-Vorschau ausschalten" : "Profil-Vorschau einschalten"}
            </button>
            <Message state={previewState} />
          </form>
          <form action={startPreviewTestAction} className="mt-2">
            <button className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-4 font-bold text-slate-200 hover:bg-white/5">
              Als Fahrer ansehen (Test)
            </button>
          </form>
        </section>

        <form action={save} className="master-card min-w-0 space-y-5">
          <h2 className="text-lg font-black text-white">Text & Hintergrund</h2>
          <label className="master-label block">Überschrift
            <input name="title" value={title} maxLength={MAINTENANCE_LIMITS.title} onChange={(event) => setTitle(event.target.value)} placeholder={MAINTENANCE_DEFAULTS.title} className="form-control mt-2 min-h-11 w-full" />
          </label>
          <label className="master-label block">Text
            <textarea name="message" value={message} maxLength={MAINTENANCE_LIMITS.message} rows={5} onChange={(event) => setMessage(event.target.value)} placeholder={MAINTENANCE_DEFAULTS.message} className="form-control mt-2 w-full normal-case tracking-normal" />
            <span className="mt-1 block text-right text-xs normal-case tracking-normal text-slate-500">{message.length} / {MAINTENANCE_LIMITS.message}</span>
          </label>

          <div className="space-y-2">
            <p className="master-label">Hintergrundbild</p>
            <input type="hidden" name="backgroundUrl" value={backgroundUrl} />
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-500/40 px-4 text-sm font-bold text-blue-200 hover:bg-blue-500/10 disabled:opacity-60">
                <ImagePlus size={16} />{uploading ? "Lädt hoch …" : backgroundUrl ? "Anderes Bild hochladen" : "Bild hochladen"}
              </button>
              {backgroundUrl ? (
                <button type="button" onClick={() => setBackgroundUrl("")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-bold text-slate-300 hover:border-rose-500/50 hover:text-rose-300">
                  <Trash2 size={16} />Bild entfernen
                </button>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">JPG, PNG oder WebP bis 10 MB. Ohne Bild gibt es den dunklen Standard-Hintergrund.</p>
            {uploadError ? <p className="text-sm text-rose-300">{uploadError}</p> : null}
          </div>

          <Message state={saveState} />
          <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
            <button type="button" onClick={() => { setTitle(MAINTENANCE_DEFAULTS.title); setMessage(MAINTENANCE_DEFAULTS.message); setBackgroundUrl(""); }} className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-bold text-slate-300 hover:bg-slate-800">Standard</button>
            <button disabled={saving || uploading} className="wizard-primary-button min-h-11 w-full"><Save size={17} />{saving ? "Speichert …" : "Speichern"}</button>
          </div>
        </form>
      </div>

      <section className="min-w-0 space-y-2">
        <p className="master-label">Vorschau – so sehen es alle anderen</p>
        <MaintenanceView title={title.trim() || MAINTENANCE_DEFAULTS.title} message={message.trim() || MAINTENANCE_DEFAULTS.message} backgroundUrl={backgroundUrl || null} displayName="Max" preview />
      </section>
    </div>
  );
}
