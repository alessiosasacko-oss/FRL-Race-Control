"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts from 0 up to `value` when the card appears (Spotify-Wrapped style). */
export function CountUp({ value, prefix = "", suffix = "", duration = 1100 }: { value: number; prefix?: string; suffix?: string; duration?: number }) {
  // Cards after the first only render after a tap, so reading the media query here is safe.
  const [still] = useState(() => reducedMotion() || value === 0);
  const [shown, setShown] = useState(still ? value : 0);

  useEffect(() => {
    if (still) return;
    let frame = 0;
    const start = performance.now();
    // Starts a beat after the card slides in, so the number lands with the slam.
    const delay = 120;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start - delay) / duration));
      const eased = 1 - Math.pow(1 - progress, 4);
      setShown(Math.round(eased * value));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [still, value, duration]);

  const formatted = new Intl.NumberFormat("de-DE").format(still ? value : shown);
  const final = `${prefix}${new Intl.NumberFormat("de-DE").format(value)}${suffix}`;
  return (
    <>
      <span className="sr-only">{final}</span>
      <span aria-hidden="true" className="tabular-nums">
        {prefix}
        {formatted}
        {suffix}
      </span>
    </>
  );
}

/** Plain text of simple children, or null when they contain elements. */
function textOf(children: unknown): string | null {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children) && children.every((part) => typeof part === "string" || typeof part === "number")) {
    return children.join("");
  }
  return null;
}

/** "12", "P1", "+74", "3×" → animated; everything else stays as it is. */
export function countable(children: unknown): { prefix: string; value: number; suffix: string } | null {
  const text = textOf(children);
  if (text === null) return null;
  const match = /^(P|\+)?(\d{1,4})(×)?$/.exec(text.trim());
  if (!match) return null;
  return { prefix: match[1] ?? "", value: Number(match[2]), suffix: match[3] ?? "" };
}

/** Tiny deterministic random so every card gets the same burst each time. */
function seeded(seed: number) {
  let state = seed % 2147483647 || 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/** Confetti and chequered flags in the team colour, for titles and wins. */
export function Confetti({ seed = 7, pieces = 46 }: { seed?: number; pieces?: number }) {
  const parts = useMemo(() => {
    const random = seeded(seed * 977 + 13);
    return Array.from({ length: pieces }, (_, index) => {
      const kind = index % 7 === 0 ? "flag" : index % 3 === 0 ? "gold" : index % 3 === 1 ? "team" : "white";
      return {
        kind,
        left: random() * 100,
        delay: random() * 0.5,
        duration: 1.9 + random() * 1.4,
        drift: (random() - 0.5) * 140,
        spin: (random() > 0.5 ? 1 : -1) * (360 + random() * 540),
        size: kind === "flag" ? 14 : 6 + random() * 6,
        tall: random() > 0.5,
      };
    });
  }, [seed, pieces]);

  return (
    <div className="wrapped-confetti" aria-hidden="true">
      {parts.map((part, index) => (
        <span
          key={index}
          className={`wrapped-confetti-piece wrapped-confetti-${part.kind}`}
          style={
            {
              left: `${part.left}%`,
              width: `${part.size}px`,
              height: `${part.kind === "flag" ? part.size : part.tall ? part.size * 1.8 : part.size}px`,
              animationDelay: `${part.delay}s`,
              animationDuration: `${part.duration}s`,
              "--drift": `${part.drift}px`,
              "--spin": `${part.spin}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
