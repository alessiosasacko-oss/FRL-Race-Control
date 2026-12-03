"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Thin progress bar at the top as soon as an internal link is tapped, until the
 * next page is there. Without it a tap on a phone looks "swallowed" while the
 * server prepares the page, and people tap again or press and hold.
 */
export default function NavigationFeedback() {
  const pathname = usePathname();
  const [pendingFor, setPendingFor] = useState<string | null>(null);

  // Arrived on the new page: hide the bar.
  useEffect(() => {
    const done = window.setTimeout(() => setPendingFor(null), 0);
    return () => window.clearTimeout(done);
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Same page (only a #hash or the same address): nothing loads.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      setPendingFor(url.pathname);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Safety net: never leave the bar hanging (e.g. a redirect back to the same page).
  useEffect(() => {
    if (!pendingFor) return;
    const timeout = window.setTimeout(() => setPendingFor(null), 12_000);
    return () => window.clearTimeout(timeout);
  }, [pendingFor]);

  if (!pendingFor) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-[120] h-[3px] overflow-hidden bg-[color-mix(in_srgb,var(--color-primary)_25%,transparent)]">
      <div className="h-full w-1/3 animate-[maintenance-bar_1s_ease-in-out_infinite] bg-[var(--color-primary)]" />
    </div>
  );
}
