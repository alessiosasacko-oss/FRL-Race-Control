"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiveSummary } from "./useLiveSummary";

/** Red "LIVE 3" button in the top bar – only there while someone streams. */
export default function LiveIndicator() {
  const summary = useLiveSummary();
  const pathname = usePathname();
  if (!summary || summary.liveCount === 0) return null;
  const leagues = summary.leagues.map((league) => `${league.code} (${league.count})`).join(", ");
  const label = `${summary.liveCount} ${summary.liveCount === 1 ? "Fahrer streamt" : "Fahrer streamen"} gerade: ${leagues}`;
  return (
    <Link
      href="/live"
      aria-label={`${label}. Live-Seite öffnen`}
      title={`${label}\n${summary.names.join(", ")}`}
      aria-current={pathname === "/live" ? "page" : undefined}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-red-500/50 bg-red-600/15 px-2.5 text-xs font-black uppercase tracking-wide text-red-100 transition hover:border-red-400 hover:bg-red-600/25 sm:px-3"
    >
      <span aria-hidden="true" className="relative flex size-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" />
        <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
      </span>
      Live
      <span className="rounded-sm bg-red-600 px-1.5 py-0.5 text-[10px] leading-none text-white">{summary.liveCount}</span>
    </Link>
  );
}
