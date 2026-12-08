"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiveSummary } from "./useLiveSummary";

/** LIVE button in the top bar: grey while nobody streams, red with the count as soon as someone is live. */
export default function LiveIndicator() {
  const summary = useLiveSummary();
  const pathname = usePathname();
  const count = summary?.liveCount ?? 0;
  const live = count > 0;
  const leagues = summary?.leagues.map((league) => `${league.code} (${league.count})`).join(", ") ?? "";
  const label = live
    ? `${count} ${count === 1 ? "Fahrer streamt" : "Fahrer streamen"} gerade: ${leagues}`
    : "Gerade streamt niemand";
  return (
    <Link
      href="/live"
      aria-label={`${label}. Live-Seite öffnen`}
      title={live && summary ? `${label}\n${summary.names.join(", ")}` : label}
      aria-current={pathname === "/live" ? "page" : undefined}
      // Phones: a 44 px square (dot over "LIVE", count as a badge) so the page title keeps its room.
      className={`relative flex size-11 shrink-0 flex-col items-center justify-center gap-1 rounded-md border text-[9px] font-black uppercase tracking-wide transition sm:size-auto sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-xs ${
        live
          ? "border-red-500/60 bg-red-600/20 text-red-50 hover:border-red-400 hover:bg-red-600/30"
          : "topbar-action text-slate-400 hover:text-slate-200"
      }`}
    >
      <span aria-hidden="true" className="relative flex size-2.5">
        {live ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" /> : null}
        <span className={`relative inline-flex size-2.5 rounded-full ${live ? "bg-red-500" : "bg-slate-500"}`} />
      </span>
      <span className="leading-none">Live</span>
      {live ? (
        <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-sm bg-red-600 px-1 text-[10px] leading-none text-white sm:static sm:min-h-0 sm:min-w-0 sm:py-0.5">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
