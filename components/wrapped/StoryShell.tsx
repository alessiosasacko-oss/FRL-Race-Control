"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Confetti } from "./effects";

export type StoryCard = {
  key: string;
  tone: "team" | "dark" | "ink";
  body: ReactNode;
  /** Confetti burst – titles, wins and other big moments. */
  celebrate?: boolean;
};

type StoryShellProps = {
  cards: StoryCard[];
  /** Last card with its own buttons (restart / close). */
  summary: (restart: () => void) => ReactNode;
  color: string | null;
  seasonName: string;
  label: string;
  preview: boolean;
  closeHref: string;
};

/** Story-style recap: tap right/left (or swipe, or arrow keys) to move between cards. */
export default function StoryShell({ cards, summary, color, seasonName, label, preview, closeHref }: StoryShellProps) {
  const total = cards.length + 1; // + summary
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const touchX = useRef<number | null>(null);
  const isSummary = index === cards.length;

  const next = useCallback(() => {
    setDirection("forward");
    setIndex((value) => Math.min(value + 1, total - 1));
  }, [total]);
  const back = useCallback(() => {
    setDirection("back");
    setIndex((value) => Math.max(value - 1, 0));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " ") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [next, back]);

  const card = cards[index];
  // The summary is the finale, so it always gets a burst.
  const celebrate = isSummary || Boolean(card?.celebrate);
  const tone = isSummary ? "dark" : card.tone;
  const teamColor = color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#2563eb";
  // Light team colours (yellow, white …) get darkened more so white text stays readable.
  const luminance = (() => {
    const [r, g, b] = [1, 3, 5].map((offset) => parseInt(teamColor.slice(offset, offset + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  })();
  const strength = luminance > 0.6 ? "45%" : luminance > 0.4 ? "65%" : "85%";

  return (
    <div
      lang="de"
      className="fixed inset-0 z-[90] flex items-stretch justify-center bg-black [overflow-wrap:normal] sm:items-center sm:p-6"
      style={{ "--wrapped-color": teamColor, "--wrapped-strength": strength } as React.CSSProperties}
    >
      <section
        aria-roledescription="Story"
        aria-label={label}
        className={`wrapped-card wrapped-tone-${tone} relative flex h-[100svh] w-full max-w-[28rem] flex-col overflow-hidden text-white sm:h-[min(100svh-3rem,52rem)] sm:rounded-[2rem]`}
        onTouchStart={(event) => {
          touchX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchX.current;
          const end = event.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start === null || end === undefined || Math.abs(end - start) < 40) return;
          if (end < start) next();
          else back();
        }}
      >
        {/* Slow drifting glow in the team colour behind every card. */}
        <div className="wrapped-aura" aria-hidden="true">
          <span />
          <span />
        </div>
        {/* A light streak sweeps across on every card change. */}
        <span key={`sweep-${index}`} className="wrapped-sweep" aria-hidden="true" />
        {celebrate ? <Confetti key={`confetti-${index}`} seed={index + 1} /> : null}

        <div className="relative z-20 px-4 pt-[max(0.9rem,env(safe-area-inset-top))]">
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: total }, (_, position) => (
              <span key={position} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                <span
                  key={position === index ? `active-${index}` : "idle"}
                  className={`block h-full origin-left rounded-full bg-white ${position === index ? "wrapped-progress" : ""}`}
                  style={{ transform: position <= index ? undefined : "scaleX(0)" }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-white/75">
              {preview ? "Vorschau – nur für das Team sichtbar" : `FRL Wrapped · ${seasonName}`}
            </p>
            <Link href={closeHref} aria-label="Schließen" className="-mr-2 flex size-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
              <X size={20} />
            </Link>
          </div>
        </div>

        <div
          key={index}
          className={`wrapped-step wrapped-step-${direction} relative z-10 flex flex-1 flex-col px-7 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 ${
            isSummary ? "" : "pointer-events-none"
          }`}
        >
          {isSummary ? (
            summary(() => {
              setDirection("back");
              setIndex(0);
            })
          ) : (
            <div className="wrapped-body my-auto">{card.body}</div>
          )}
        </div>

        {/* Tap zones: left third back, the rest forward (not on the summary, it has its own buttons). */}
        {!isSummary ? (
          <>
            <button type="button" aria-label="Zurück" onClick={back} className="absolute bottom-0 left-0 top-24 z-0 w-1/3" />
            <button type="button" aria-label="Weiter" onClick={next} className="absolute bottom-0 right-0 top-24 z-0 w-2/3" />
          </>
        ) : null}
      </section>
    </div>
  );
}
