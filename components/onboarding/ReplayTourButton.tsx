"use client";

import { PlayCircle } from "lucide-react";
import { OPEN_GUIDE_EVENT } from "./WelcomeTour";

type ReplayTourButtonProps = {
  label?: string;
  variant?: "primary" | "secondary";
};

const styles = {
  primary:
    "flex min-h-12 items-center justify-center gap-2 rounded-md bg-[var(--color-primary)] px-5 text-sm font-bold uppercase tracking-[0.08em] text-white transition hover:brightness-110",
  secondary: "wizard-secondary-button",
} as const;

/** Replays the welcome tour (components/onboarding/WelcomeTour.tsx). */
export default function ReplayTourButton({ label = "Tour starten", variant = "primary" }: ReplayTourButtonProps) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_GUIDE_EVENT))} className={styles[variant]}>
      <PlayCircle size={18} />
      {label}
    </button>
  );
}
