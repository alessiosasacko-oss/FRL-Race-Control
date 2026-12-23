"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";

/** Vercel accepts request bodies up to ~4.5 MB; bigger pictures are shrunk in the browser first. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Shrinks very large pictures before upload (keeps transparency as PNG). */
export async function prepareSponsorImage(file: File): Promise<File> {
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".png", { type: "image/png" });
}

/** Uploads a sponsor picture to the server; returns the new URL or throws a German message. */
export async function uploadSponsorImage(sponsorId: number, file: File): Promise<string> {
  const body = new FormData();
  body.append("logo", await prepareSponsorImage(file));
  const response = await fetch(`/api/admin/sponsors/${sponsorId}/logo`, { method: "POST", body });
  const data = (await response.json().catch(() => ({}))) as { logoUrl?: string; message?: string };
  if (!response.ok || !data.logoUrl) throw new Error(data.message ?? "Das Bild konnte nicht gespeichert werden.");
  return data.logoUrl;
}

function pickImage(list: FileList | DataTransferItemList | null | undefined): File | null {
  if (!list) return null;
  for (const item of Array.from(list as ArrayLike<File | DataTransferItem>)) {
    const file = item instanceof File ? item : item.kind === "file" ? item.getAsFile() : null;
    if (file && file.type.startsWith("image/")) return file;
  }
  return null;
}

/**
 * Picture field for a sponsor: tap to choose (iPhone/iPad: Fotos or Dateien),
 * drag & drop or paste. With a sponsorId it saves right away, otherwise it
 * hands the file to the parent (bulk page uploads after creating the sponsor).
 */
export default function SponsorLogoPicker({ sponsorId, logoUrl, name, onFile, file, compact = false }: {
  sponsorId?: number;
  logoUrl?: string | null;
  name: string;
  onFile?: (file: File | null) => void;
  file?: File | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<string | null>(logoUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? saved;

  async function take(next: File | null) {
    setError(null);
    if (!next) return;
    if (!next.type.startsWith("image/")) { setError("Bitte ein Bild wählen."); return; }
    if (!sponsorId) { onFile?.(next); return; }
    setBusy(true);
    try {
      setSaved(await uploadSponsorImage(sponsorId, next));
      router.refresh();
    } catch (problem: unknown) {
      setError(problem instanceof Error ? problem.message : "Das Bild konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setError(null);
    if (!sponsorId) { onFile?.(null); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/sponsors/${sponsorId}/logo`, { method: "DELETE" });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message ?? "Das Bild konnte nicht entfernt werden.");
      setSaved(null);
      router.refresh();
    } catch (problem: unknown) {
      setError(problem instanceof Error ? problem.message : "Das Bild konnte nicht entfernt werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0">
      <div
        role="button"
        tabIndex={0}
        aria-label={shown ? `Bild von ${name || "Sponsor"} ändern` : `Bild für ${name || "Sponsor"} wählen`}
        onClick={() => input.current?.click()}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.current?.click(); } }}
        onPaste={(event) => { const pasted = pickImage(event.clipboardData?.items); if (pasted) { event.preventDefault(); void take(pasted); } }}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); void take(pickImage(event.dataTransfer?.files)); }}
        className={`relative flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition ${compact ? "h-24" : "h-32"} ${dragging ? "border-sky-400 bg-sky-500/10" : shown ? "border-transparent bg-white/90" : "border-slate-700 bg-slate-950/40 hover:border-sky-500/60"}`}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview (blob:) or stored sponsor picture
          <img src={shown} alt={`Logo ${name}`} className="h-full w-full object-contain p-2" />
        ) : (
          <span className="flex flex-col items-center gap-1 px-3 text-center text-xs font-bold text-slate-400"><ImagePlus size={22} className="text-sky-300" />Bild wählen<span className="font-normal text-slate-500">oder hierher ziehen / einfügen</span></span>
        )}
        {busy ? <span className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="animate-spin text-white" /></span> : null}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="sr-only" tabIndex={-1} onChange={(event) => { void take(event.target.files?.[0] ?? null); event.target.value = ""; }} />
      {shown ? (
        <button type="button" onClick={() => void remove()} disabled={busy} className="mt-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-xs font-bold text-slate-400 hover:text-rose-300"><Trash2 size={13} />Bild entfernen</button>
      ) : null}
      {error ? <p className="mt-1 text-xs text-rose-300" role="alert">{error}</p> : null}
    </div>
  );
}
