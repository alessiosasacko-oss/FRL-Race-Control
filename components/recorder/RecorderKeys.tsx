"use client";

import { Check, KeyRound, Loader2, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { createRecorderKeyAction, revokeRecorderKeyAction } from "@/lib/recorder/actions";

type Key = { id: number; label: string; prefix: string; createdAt: string; lastUsedAt: string | null };

const dateTime = (value: string) => new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(value));

/** Keys of the signed-in user: create one per device (shown once), block old ones. */
export default function RecorderKeys({ keys }: { keys: Key[] }) {
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<{ key: string; label: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const create = () => startTransition(async () => {
    setMessage("");
    setCopied(false);
    const result = await createRecorderKeyAction(label);
    if (result.status === "success") {
      setCreated({ key: result.key, label: result.label });
      setLabel("");
    } else setMessage(result.message);
  });
  const revoke = (id: number) => startTransition(async () => {
    const result = await revokeRecorderKeyAction(id);
    setMessage(result.message);
  });
  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied(true);
    } catch {
      setMessage("Kopieren ging nicht – bitte den Schlüssel markieren und kopieren.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="master-label min-w-0 flex-1">
          Gerät (z. B. „Gaming-PC“)
          <input value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} placeholder="Gaming-PC" className="form-control mt-2 min-h-12 w-full" />
        </label>
        <button type="button" onClick={create} disabled={pending} className="wizard-primary-button min-h-12 justify-center">
          {pending ? <Loader2 size={17} className="animate-spin" /> : <KeyRound size={17} />}
          Schlüssel erstellen
        </button>
      </div>

      {created ? (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
          <p className="text-sm font-semibold text-emerald-200">Schlüssel für „{created.label}“ – wird nur jetzt angezeigt:</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 select-all break-all rounded-xl bg-black/40 px-3 py-3 font-mono text-sm text-white">{created.key}</code>
            <button type="button" onClick={() => void copy()} className="wizard-secondary-button min-h-12 justify-center">
              {copied ? <Check size={17} /> : <KeyRound size={17} />}
              {copied ? "Kopiert" : "Kopieren"}
            </button>
          </div>
          <p className="mt-2 text-xs text-emerald-100/80">Im FRL Recorder unter „Schlüssel“ einfügen. Nicht weitergeben – wer ihn hat, kann Aufnahmen in deinem Namen senden.</p>
        </div>
      ) : null}

      {message ? <p role="status" className="text-sm text-slate-300">{message}</p> : null}

      {keys.length ? (
        <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">{key.label}</p>
                <p className="truncate text-xs text-slate-400">
                  <span className="font-mono">{key.prefix}…</span> · erstellt {dateTime(key.createdAt)}
                  {key.lastUsedAt ? ` · zuletzt aktiv ${dateTime(key.lastUsedAt)}` : " · noch nie benutzt"}
                </p>
              </div>
              <button type="button" onClick={() => revoke(key.id)} disabled={pending} aria-label={`Schlüssel ${key.label} sperren`} className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:border-red-400/60 hover:text-red-200">
                <Trash2 size={17} />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-400">Noch kein Schlüssel – erstelle einen für das Gerät, auf dem der Recorder läuft.</p>}
    </div>
  );
}
