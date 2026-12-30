"use client";

import { useEffect, useState } from "react";

export type LiveSummary = { liveCount: number; leagues: { code: string; count: number }[]; names: string[] };

const POLL_MS = 180_000;
let current: LiveSummary | null = null;
let lastFetch = 0;
let timer: number | null = null;
const listeners = new Set<(value: LiveSummary | null) => void>();

async function load() {
  if (document.visibilityState !== "visible" || Date.now() - lastFetch < 60_000) return;
  lastFetch = Date.now();
  try {
    const response = await fetch("/api/twitch/live", { cache: "no-store" });
    if (!response.ok) return;
    current = (await response.json()) as LiveSummary;
    listeners.forEach((listener) => listener(current));
  } catch {
    // offline – keep the last answer
  }
}

function onVisible() {
  if (document.visibilityState === "visible") void load();
}

/** One shared poll for every LIVE badge on the page (top bar, menu). */
export function useLiveSummary(): LiveSummary | null {
  const [value, setValue] = useState<LiveSummary | null>(current);
  useEffect(() => {
    listeners.add(setValue);
    if (listeners.size === 1) {
      void load();
      timer = window.setInterval(() => void load(), POLL_MS);
      document.addEventListener("visibilitychange", onVisible);
    } else if (current) {
      setValue(current);
    }
    return () => {
      listeners.delete(setValue);
      if (listeners.size === 0) {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
        document.removeEventListener("visibilitychange", onVisible);
      }
    };
  }, []);
  return value;
}
