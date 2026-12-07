"use client";

import { useLiveSummary } from "./useLiveSummary";

/** Count next to "Live" in the menu while someone streams. */
export default function LiveNavBadge() {
  const summary = useLiveSummary();
  if (!summary || summary.liveCount === 0) return null;
  return (
    <span className="ml-auto inline-flex items-center gap-1 rounded-sm bg-red-600 px-1.5 py-0.5 text-[10px] font-black uppercase leading-none text-white" aria-label={`${summary.liveCount} live`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-white" />
      {summary.liveCount}
    </span>
  );
}
