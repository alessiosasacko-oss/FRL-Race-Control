"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { checkTwitchChannelAction, saveDriverTwitchAction, type TwitchActionState, type TwitchCheckResult } from "@/lib/twitch/actions";

const initial: TwitchActionState = { status: "idle", message: "" };

export default function TwitchChannelForm({ driverId, initialLogin, own = true, verified = false }: { driverId: number; initialLogin: string | null; own?: boolean; verified?: boolean }) {
  const [state, action, pending] = useActionState(saveDriverTwitchAction.bind(null, driverId), initial);
  const [value, setValue] = useState(initialLogin ?? "");
  const [check, setCheck] = useState<TwitchCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const request = useRef(0);

  // Ask Twitch shortly after typing stops, so a typo shows up before saving.
  useEffect(() => {
    const id = ++request.current;
    if (!value.trim()) {
      setCheck({ state: "empty" });
      setChecking(false);
      return;
    }
    setChecking(true);
    const timer = window.setTimeout(async () => {
      const result = await checkTwitchChannelAction(value).catch((): TwitchCheckResult => ({ state: "unavailable" }));
      if (id !== request.current) return;
      setCheck(result);
      setChecking(false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [value]);

  const blocked = check?.state === "invalid" || check?.state === "missing";
  return (
    <form action={action} className="rounded-xl border border-[var(--color-border)] bg-slate-950/35 p-4">
      <label htmlFor={`twitch-${driverId}`} className="block text-sm font-bold text-white">Twitch-Kanal</label>
      <p className="mt-1 text-xs leading-5 text-slate-400">
        {own ? "Wenn du deine Rennen streamst, sehen alle dein Onboard auf der Live-Seite." : "Erscheint auf der Live-Seite, sobald der Fahrer streamt."}
        {own && !verified ? " Noch einfacher: unter Einstellungen → Anmeldung Twitch verbinden – dann wird der Kanal automatisch eingetragen." : ""}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id={`twitch-${driverId}`}
          name="twitch"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="z. B. twitch.tv/deinname"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          aria-describedby={`twitch-check-${driverId}`}
          className="form-control min-h-11 flex-1"
        />
        <button type="submit" disabled={pending || checking || blocked} className="wizard-primary-button min-h-11 justify-center px-5 disabled:opacity-50">
          {pending ? "Speichert …" : value.trim() ? "Speichern" : "Entfernen"}
        </button>
      </div>

      <div id={`twitch-check-${driverId}`} aria-live="polite" className="mt-3">
        {checking ? (
          <p className="flex items-center gap-2 text-sm text-slate-400"><LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> Prüfe bei Twitch …</p>
        ) : check?.state === "found" ? (
          <div className="flex items-center gap-3 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2.5">
            {check.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={check.imageUrl} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full object-cover ring-2 ring-violet-500/60" />
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-white">{check.displayName}</span>
              <a href={`https://www.twitch.tv/${check.login}`} target="_blank" rel="noreferrer" className="block truncate text-xs text-violet-300 underline-offset-2 hover:underline">twitch.tv/{check.login}</a>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-300">
              <CircleCheck size={15} aria-hidden="true" /> {verified && check.login === initialLogin ? "Über Twitch bestätigt" : "Gefunden"}
            </span>
          </div>
        ) : check?.state === "missing" ? (
          <p className="flex items-start gap-2 text-sm text-red-300"><CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> Einen Twitch-Account „{check.login}“ gibt es nicht. Vertippt?</p>
        ) : check?.state === "invalid" ? (
          <p className="flex items-start gap-2 text-sm text-red-300"><CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> Twitch-Namen haben nur Buchstaben, Zahlen und _ (4–25 Zeichen).</p>
        ) : check?.state === "unavailable" ? (
          <p className="text-sm text-slate-400">Twitch konnte gerade nicht geprüft werden – speichern geht trotzdem.</p>
        ) : null}
      </div>

      {state.message ? (
        <p role="status" className={`mt-2 text-sm ${state.status === "error" ? "text-red-300" : "text-emerald-300"}`}>{state.message}</p>
      ) : null}
    </form>
  );
}
