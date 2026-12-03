"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import type { GuideStep } from "@/lib/onboarding/guide";
import { guideIcons } from "./guide-icons";

/** Fired by "Anleitung starten" buttons to replay the tour. */
export const OPEN_GUIDE_EVENT = "frl:open-guide";

type WelcomeTourProps = {
  userId: number;
  firstName: string;
  steps: GuideStep[];
};

function seenKey(userId: number) {
  return `frl-guide-seen:${userId}`;
}

function hasSeen(userId: number): boolean {
  try {
    return window.localStorage.getItem(seenKey(userId)) === "1";
  } catch {
    // Storage blocked: never force the tour on every visit.
    return true;
  }
}

function markSeen(userId: number) {
  try {
    window.localStorage.setItem(seenKey(userId), "1");
  } catch {
    // ignore
  }
}

/**
 * Short welcome tour. Opens by itself the first time someone uses the app
 * on a device, and again whenever OPEN_GUIDE_EVENT is dispatched.
 */
export default function WelcomeTour({ userId, firstName, steps }: WelcomeTourProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    markSeen(userId);
    setOpen(false);
  }, [userId]);

  useEffect(() => {
    // Let the splash screen and the page settle first.
    const timer = hasSeen(userId) ? null : window.setTimeout(() => setOpen(true), 900);
    const replay = () => {
      setIndex(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_GUIDE_EVENT, replay);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(OPEN_GUIDE_EVENT, replay);
    };
  }, [userId]);

  const last = index === steps.length - 1;
  const next = useCallback(() => {
    if (last) close();
    else setIndex((value) => Math.min(value + 1, steps.length - 1));
  }, [close, last, steps.length]);
  const back = useCallback(() => setIndex((value) => Math.max(value - 1, 0)), []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, next, back]);

  useEffect(() => {
    if (open) primaryRef.current?.focus({ preventScroll: true });
  }, [open, index]);

  if (!open || steps.length === 0) return null;

  const step = steps[index];
  const Icon = guideIcons[step.icon];
  const title = step.id === "welcome" && firstName ? `Hey ${firstName}!` : step.title;
  const text = step.id === "welcome" && firstName ? `${step.title}. ${step.text}` : step.text;

  return (
    <div className="fixed inset-0 z-[105] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Anleitung schließen"
        tabIndex={-1}
        onClick={close}
        className="guide-backdrop absolute inset-0 bg-black/70"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        className="guide-sheet relative flex max-h-[min(100svh,46rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[var(--color-card)] text-white shadow-2xl sm:max-w-[34rem] sm:rounded-3xl"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 size-64 rounded-full bg-[color-mix(in_srgb,var(--color-primary)_22%,transparent)] blur-3xl"
        />

        <div className="relative flex items-center gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
          <ol className="flex flex-1 gap-1.5" aria-label={`Schritt ${index + 1} von ${steps.length}`}>
            {steps.map((item, position) => (
              <li
                key={item.id}
                className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                  position <= index ? "bg-[var(--color-primary)]" : "bg-white/12"
                }`}
              />
            ))}
          </ol>
          <span className="shrink-0 text-xs font-bold tabular-nums text-slate-400">
            {index + 1}/{steps.length}
          </span>
          <button
            type="button"
            onClick={close}
            aria-label="Anleitung schließen"
            className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div key={step.id} className="guide-step relative overflow-y-auto px-5 pb-2 pt-6 sm:px-7 sm:pt-7">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-primary)_18%,transparent)] text-[var(--color-primary)] ring-1 ring-[color-mix(in_srgb,var(--color-primary)_35%,transparent)]">
            <Icon size={26} strokeWidth={2.2} />
          </span>
          <h2 id="guide-title" className="mt-5 text-2xl font-black leading-tight tracking-[-0.01em] sm:text-[1.75rem]">
            {title}
          </h2>
          <p className="mt-2.5 text-[0.95rem] leading-6 text-slate-300">{text}</p>
          {step.points.length > 0 ? (
            <ul className="mt-5 space-y-2.5">
              {step.points.map((point) => (
                <li key={point} className="flex gap-3 text-sm leading-6 text-slate-200">
                  <span aria-hidden="true" className="mt-[0.6rem] h-0.5 w-3 shrink-0 rounded-full bg-[var(--color-primary)]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="relative mt-4 flex items-center gap-2 border-t border-white/8 px-5 pb-[max(1.1rem,env(safe-area-inset-bottom))] pt-4 sm:px-7 sm:pb-6">
          {last ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={close}
              className="min-h-11 rounded-xl px-3 text-sm font-semibold text-slate-400 transition hover:text-white"
            >
              Überspringen
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {index > 0 ? (
              <button
                type="button"
                onClick={back}
                aria-label="Zurück"
                className="flex size-12 items-center justify-center rounded-xl border border-white/12 text-slate-200 transition hover:bg-white/8"
              >
                <ArrowLeft size={18} />
              </button>
            ) : null}
            <button
              ref={primaryRef}
              type="button"
              onClick={next}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 text-sm font-bold text-white shadow-[0_10px_30px_-12px_var(--color-primary)] transition hover:brightness-110"
            >
              {last ? "Los geht's" : index === 0 ? "Zeig mir alles" : "Weiter"}
              {last ? null : <ArrowRight size={17} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
