"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, X } from "lucide-react";
import SignupButtons from "./SignupButtons";
import type { SignupPrompt as Prompt } from "@/lib/attendance/queries";

const when = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

/**
 * Pops up from Wednesday 15:00 until the driver answered. "Später" hides it for this app session only,
 * so it comes back the next time the app is opened.
 */
export default function SignupPrompt({ prompt }: { prompt: Prompt }) {
  const storageKey = `frl-signup-later-${prompt.scheduleId}`;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let later = false;
    try {
      later = sessionStorage.getItem(storageKey) === "1";
    } catch {
      // Private mode – just show it.
    }
    setVisible(!later);
  }, [storageKey]);

  const close = useCallback(() => setVisible(false), []);
  const later = useCallback(() => {
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // ignore
    }
    setVisible(false);
  }, [storageKey]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") later();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, later]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/60 p-3 backdrop-blur-sm sm:place-items-center" role="presentation" onClick={later}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="signup-prompt-title"
        onClick={(event) => event.stopPropagation()}
        className="signup-prompt w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-[var(--color-card)] p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--color-primary)]/15 text-[var(--color-primary)]">
            <CalendarCheck size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[var(--color-text-muted)]">Anmeldung offen · {prompt.leagueCode}{prompt.teamName ? ` · ${prompt.teamName}` : ""}</p>
            <h2 id="signup-prompt-title" className="mt-0.5 text-xl font-black leading-tight">
              R{prompt.round} {prompt.trackName} – bist du dabei?
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{when.format(new Date(prompt.scheduledAt))} Uhr</p>
          </div>
          <button type="button" onClick={later} aria-label="Später" className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--color-text-muted)] hover:text-[var(--color-text)]">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4">
          <SignupButtons scheduleId={prompt.scheduleId} status="NO_RESPONSE" reason={null} phase="open" opensAt={prompt.scheduledAt} onDone={close} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={later} className="min-h-11 text-sm font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text)]">
            Später
          </button>
          {prompt.teamId ? (
            <Link href={`/teamchannel/${prompt.teamId}`} onClick={later} className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--color-primary)]">
              Zum Team-Channel
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
