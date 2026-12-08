"use client";

import { useEffect } from "react";

/** Remembers the rival in this browser, so the start page shows the same duel. */
export default function SaveOpponent({ driverId }: { driverId: number }) {
  useEffect(() => {
    document.cookie = `frl-h2h=${driverId}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [driverId]);
  return null;
}
