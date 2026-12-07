"use client";

import { useActionState } from "react";
import { saveDriverTwitchAction, type TwitchActionState } from "@/lib/twitch/actions";

const initial: TwitchActionState = { status: "idle", message: "" };

export default function TwitchChannelForm({ driverId, initialLogin, own = true }: { driverId: number; initialLogin: string | null; own?: boolean }) {
  const [state, action, pending] = useActionState(saveDriverTwitchAction.bind(null, driverId), initial);
  const login = state.status === "success" ? state.login ?? null : initialLogin;
  return (
    <form action={action} className="rounded-xl border border-[var(--color-border)] bg-slate-950/35 p-4">
      <label htmlFor={`twitch-${driverId}`} className="block text-sm font-bold text-white">Twitch-Kanal</label>
      <p className="mt-1 text-xs leading-5 text-slate-400">
        {own ? "Wenn du deine Rennen streamst, sehen alle dein Onboard auf der Live-Seite." : "Erscheint auf der Live-Seite, sobald der Fahrer streamt."}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id={`twitch-${driverId}`}
          name="twitch"
          defaultValue={initialLogin ?? ""}
          placeholder="z. B. twitch.tv/deinname"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          className="form-control min-h-11 flex-1"
        />
        <button type="submit" disabled={pending} className="wizard-primary-button min-h-11 justify-center px-5">
          {pending ? "Speichert …" : "Speichern"}
        </button>
      </div>
      {state.message ? (
        <p role="status" className={`mt-2 text-sm ${state.status === "error" ? "text-red-300" : "text-emerald-300"}`}>{state.message}</p>
      ) : login ? (
        <p className="mt-2 text-sm text-slate-400">Aktuell: <a href={`https://www.twitch.tv/${login}`} target="_blank" rel="noreferrer" className="font-semibold text-violet-300 underline-offset-2 hover:underline">twitch.tv/{login}</a></p>
      ) : null}
    </form>
  );
}
