"use client";

import { PlayCircle } from "lucide-react";
import { OPEN_GUIDE_EVENT } from "./WelcomeTour";

export default function ReplayTourButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_GUIDE_EVENT))}
      className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-[var(--color-primary)] px-5 text-sm font-bold uppercase tracking-[0.08em] text-white transition hover:brightness-110"
    >
      <PlayCircle size={18} />
      Tour starten
    </button>
  );
}
