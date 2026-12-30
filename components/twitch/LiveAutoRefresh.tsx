"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-checks who is live every 2 minutes while the tab is visible. Open players keep running. */
export default function LiveAutoRefresh({ intervalMs = 120_000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [router, intervalMs]);
  return null;
}
