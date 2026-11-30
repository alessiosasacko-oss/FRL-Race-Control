"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, Link2, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import {
  setupConditionLabels,
  setupConditions,
  setupFieldGroups,
  setupSessionLabels,
  setupSessionTypes,
  videoLabelSuggestions,
} from "@/lib/teams/setup-fields";
import { MAX_SETUP_IMAGES, MAX_SETUP_VIDEOS } from "@/lib/teams/setup-input";
import {
  saveTeamSetupAction,
  type TeamSetupActionState,
} from "@/lib/teams/setup-actions";

type Track = { id: number; name: string; countryCode: string };

type SetupDefaults = {
  id: number;
  trackId: number;
  title: string;
  sessionType: string;
  conditions: string;
  values: Record<string, string>;
  notes: string | null;
  images: Array<{ path: string; url: string | null }>;
  videoLinks: Array<{ label: string; url: string }>;
};

const initialState: TeamSetupActionState = { status: "idle", message: "" };
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Shrinks big game screenshots in the browser so every upload stays below 4 MB. */
async function compressScreenshot(file: File): Promise<File> {
  if (file.size <= 1.5 * 1024 * 1024 && file.type === "image/webp") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.88, 0.78, 0.66]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality),
      );
      if (blob && blob.type === "image/webp" && blob.size <= MAX_UPLOAD_BYTES) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
      }
      if (blob && blob.type !== "image/webp") {
        // Browser without WebP encoding: fall back to JPEG.
        const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (jpeg && jpeg.size <= MAX_UPLOAD_BYTES) {
          return new File([jpeg], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
        }
      }
    }
  } catch {
    // fall through to the original file; the server validates it
  }
  return file;
}

export default function TeamSetupForm({
  organizationId,
  tracks,
  defaults,
  defaultTrackId,
}: {
  organizationId: number;
  tracks: Track[];
  defaults?: SetupDefaults;
  defaultTrackId?: number;
}) {
  const [state, action, pending] = useActionState(saveTeamSetupAction, initialState);
  const [images, setImages] = useState(defaults?.images ?? []);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState("");
  const [videos, setVideos] = useState(
    defaults?.videoLinks.length ? defaults.videoLinks : [{ label: "", url: "" }],
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const errors = state.fieldErrors ?? {};

  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploadError("");
    const room = MAX_SETUP_IMAGES - images.length;
    const selected = [...files].slice(0, Math.max(room, 0));
    if (selected.length < files.length) {
      setUploadError(`Höchstens ${MAX_SETUP_IMAGES} Screenshots pro Setup.`);
    }
    for (const original of selected) {
      setUploading((count) => count + 1);
      try {
        const file = await compressScreenshot(original);
        const body = new FormData();
        body.append("image", file);
        const response = await fetch(`/api/teams/${organizationId}/setup-images`, {
          method: "POST",
          body,
        });
        const result = (await response.json().catch(() => null)) as
          | { path?: string; url?: string | null; message?: string }
          | null;
        if (!response.ok || !result?.path) {
          throw new Error(result?.message ?? "Upload fehlgeschlagen.");
        }
        setImages((current) => [...current, { path: result.path!, url: result.url ?? null }]);
      } catch (error: unknown) {
        setUploadError(error instanceof Error ? error.message : "Upload fehlgeschlagen.");
      } finally {
        setUploading((count) => count - 1);
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="organizationId" value={organizationId} />
      {defaults ? <input type="hidden" name="setupId" value={defaults.id} /> : null}
      <input type="hidden" name="imagePaths" value={JSON.stringify(images.map((image) => image.path))} />

      <section className="surface-panel grid gap-4 p-4 sm:p-5 md:grid-cols-2">
        <label className="master-label md:col-span-2">
          Titel
          <input
            name="title"
            required
            minLength={2}
            maxLength={120}
            defaultValue={defaults?.title}
            placeholder="z. B. Monza – Low Downforce Rennen"
            className="form-control mt-2"
          />
          <FieldError messages={errors.title} />
        </label>
        <label className="master-label">
          Strecke
          <select
            name="trackId"
            required
            defaultValue={defaults?.trackId ?? defaultTrackId ?? ""}
            className="form-control mt-2"
          >
            <option value="" disabled>Strecke wählen …</option>
            {tracks.map((track) => (
              <option key={track.id} value={track.id}>{track.name}</option>
            ))}
          </select>
          <FieldError messages={errors.trackId} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="master-label">
            Session
            <select name="sessionType" defaultValue={defaults?.sessionType ?? "RACE"} className="form-control mt-2">
              {setupSessionTypes.map((type) => (
                <option key={type} value={type}>{setupSessionLabels[type]}</option>
              ))}
            </select>
          </label>
          <label className="master-label">
            Bedingungen
            <select name="conditions" defaultValue={defaults?.conditions ?? "DRY"} className="form-control mt-2">
              {setupConditions.map((condition) => (
                <option key={condition} value={condition}>{setupConditionLabels[condition]}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <p className="text-sm text-slate-400">
        Fülle aus, was du hast: <strong className="text-white">feste Setup-Werte</strong>,{" "}
        <strong className="text-white">Freitext</strong>, <strong className="text-white">Screenshots</strong> oder{" "}
        <strong className="text-white">Video-Links</strong> – jede Kombination ist möglich.
      </p>
      <FieldError messages={errors.content} />

      <section className="surface-panel overflow-hidden">
        <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-black uppercase tracking-[0.06em] text-white sm:px-5">
          Setup-Werte
        </h2>
        <div className="divide-y divide-slate-800">
          {setupFieldGroups.map((group) => {
            const filled = group.fields.filter((field) => defaults?.values[field.key]).length;
            return (
              <details key={group.key} className="group" open={!defaults || filled > 0}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-slate-200 sm:px-5 [&::-webkit-details-marker]:hidden">
                  {group.label}
                  <span className="text-xs font-semibold text-slate-500">
                    {filled > 0 ? `${filled} ausgefüllt` : "optional"}
                  </span>
                </summary>
                <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-4">
                  {group.fields.map((field) => (
                    <label key={field.key} className={`master-label ${field.long ? "sm:col-span-2 lg:col-span-4" : ""}`}>
                      {field.label}
                      {field.long ? (
                        <textarea
                          name={`value.${field.key}`}
                          rows={2}
                          maxLength={500}
                          defaultValue={defaults?.values[field.key]}
                          placeholder={field.hint}
                          className="form-control mt-2"
                        />
                      ) : (
                        <input
                          name={`value.${field.key}`}
                          maxLength={40}
                          inputMode="text"
                          defaultValue={defaults?.values[field.key]}
                          placeholder={field.hint}
                          className="form-control mt-2"
                        />
                      )}
                      <FieldError messages={errors[`value.${field.key}`]} />
                    </label>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <section className="surface-panel p-4 sm:p-5">
        <label className="master-label">
          Notizen / Freitext
          <textarea
            name="notes"
            rows={6}
            maxLength={10000}
            defaultValue={defaults?.notes ?? ""}
            placeholder="z. B. Bremspunkte, Lift & Coast, Reifenschonung, was in Kurve 1 wichtig ist …"
            className="form-control mt-2"
          />
          <FieldError messages={errors.notes} />
        </label>
      </section>

      <section className="surface-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-black uppercase tracking-[0.06em] text-white">
            Screenshots <span className="font-semibold normal-case tracking-normal text-slate-500">({images.length}/{MAX_SETUP_IMAGES})</span>
          </h2>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={images.length >= MAX_SETUP_IMAGES || uploading > 0}
            className="wizard-secondary-button"
          >
            {uploading > 0 ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
            {uploading > 0 ? "Wird hochgeladen …" : "Screenshots hinzufügen"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(event) => void uploadFiles(event.target.files)}
          />
        </div>
        {uploadError ? <p role="alert" className="mt-3 text-sm text-red-300">{uploadError}</p> : null}
        <FieldError messages={errors.imagePaths} />
        {images.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((image) => (
              <div key={image.path} className="relative overflow-hidden rounded-md border border-slate-800 bg-black/40">
                {image.url ? (
                  <Image src={image.url} alt="Setup-Screenshot" width={640} height={360} unoptimized className="aspect-video w-full object-cover" />
                ) : (
                  <div className="flex aspect-video items-center justify-center text-xs text-slate-500">Vorschau nicht verfügbar</div>
                )}
                <button
                  type="button"
                  aria-label="Screenshot entfernen"
                  onClick={() => setImages((current) => current.filter((item) => item.path !== image.path))}
                  className="absolute right-1.5 top-1.5 flex size-11 items-center justify-center rounded-md bg-black/70 text-white transition hover:bg-red-600"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Lade Screenshots der Setup-Seiten aus dem Spiel hoch (PNG/JPG, werden automatisch verkleinert).</p>
        )}
      </section>

      <section className="surface-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-black uppercase tracking-[0.06em] text-white">Video-Links</h2>
          <button
            type="button"
            onClick={() => setVideos((current) => [...current, { label: "", url: "" }])}
            disabled={videos.length >= MAX_SETUP_VIDEOS}
            className="wizard-secondary-button"
          >
            <Plus size={16} /> Video hinzufügen
          </button>
        </div>
        <datalist id="video-label-suggestions">
          {videoLabelSuggestions.map((label) => <option key={label} value={label} />)}
        </datalist>
        <FieldError messages={errors.videoLinks} />
        <div className="mt-4 space-y-2">
          {videos.map((video, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
              <input
                name="videoLabel"
                list="video-label-suggestions"
                maxLength={60}
                defaultValue={video.label}
                placeholder="z. B. Hotlap, ERS-Plan"
                aria-label={`Bezeichnung Video ${index + 1}`}
                className="form-control"
              />
              <span className="relative block">
                <Link2 size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" />
                <input
                  name="videoUrl"
                  type="url"
                  inputMode="url"
                  defaultValue={video.url}
                  placeholder="https://youtube.com/… oder medal.tv/…"
                  aria-label={`Link Video ${index + 1}`}
                  className="form-control pl-9"
                />
              </span>
              <button
                type="button"
                aria-label={`Video ${index + 1} entfernen`}
                onClick={() => setVideos((current) => current.length === 1 ? [{ label: "", url: "" }] : current.filter((_, position) => position !== index))}
                className="flex min-h-11 items-center justify-center rounded-md border border-slate-800 px-3 text-slate-400 transition hover:border-red-500/50 hover:text-red-300"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-3 rounded-[var(--radius-card)] border border-slate-800 bg-[var(--color-card)]/95 p-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-4">
        <FormMessage state={{ ...state, fieldErrors: undefined }} />
        <button type="submit" disabled={pending || uploading > 0} className="wizard-primary-button sm:ml-auto">
          {pending ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
          {defaults ? "Änderungen speichern" : "Setup speichern"}
        </button>
      </div>
    </form>
  );
}

function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return <span className="mt-1.5 block text-xs font-semibold text-red-300">{messages.join(" ")}</span>;
}
