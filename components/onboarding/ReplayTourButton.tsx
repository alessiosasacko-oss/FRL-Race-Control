"use client";

import { PlayCircle } from "lucide-react";
import { OPEN_GUIDE_EVENT } from "./WelcomeTour";

/** Small "Tour starten" button (profile) – replays the welcome tour. */
export default function ReplayTourButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_GUIDE_EVENT))}
      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white"
    >
      <PlayCircle size={15} />
      Tour starten
    </button>
  );
}
