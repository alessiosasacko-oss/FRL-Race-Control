// How far a team is with each sponsor goal (pure, testable).
import { sponsorConditionInfo, type SponsorCondition } from "./sponsors";

export type GoalStatus = "reached" | "running" | "on-track" | "off-track" | "open";

export type GoalProgress = {
  status: GoalStatus;
  /** Short German text for the chip, e.g. "3× erreicht" or "aktuell P3 · Ziel P2" */
  text: string;
  /** 0–1 for a progress bar, null when a bar makes no sense (open-ended per-race goals). */
  progress: number | null;
  /** Money already earned with this goal (booked + due). */
  earnedEuro: bigint;
};

export type GoalInput = {
  condition: SponsorCondition;
  paidCount: number;
  paidEuro: bigint;
  dueCount: number;
  dueEuro: bigint;
  /** Current best table position for season-end goals. */
  currentPosition: number | null;
};

export function sponsorGoalProgress({ condition, paidCount, paidEuro, dueCount, dueEuro, currentPosition }: GoalInput): GoalProgress {
  const earnedEuro = paidEuro + dueEuro;
  const count = paidCount + dueCount;
  const info = sponsorConditionInfo[condition.kind];

  if (condition.kind === "BASE") {
    return count > 0
      ? { status: "reached", text: "Erhalten", progress: 1, earnedEuro }
      : { status: "open", text: "Kommt mit Vertragsstart", progress: 0, earnedEuro };
  }

  if (info.seasonEnd) {
    const target = condition.maxPosition ?? 1;
    if (count > 0) return { status: "reached", text: "Ziel erreicht", progress: 1, earnedEuro };
    if (currentPosition === null) return { status: "open", text: `Ziel P${target} · noch keine Tabelle`, progress: 0, earnedEuro };
    const onTrack = currentPosition <= target;
    return {
      status: onTrack ? "on-track" : "off-track",
      text: `Aktuell P${currentPosition} · Ziel P${target}`,
      progress: onTrack ? 1 : Math.max(0.05, Math.min(1, target / currentPosition)),
      earnedEuro,
    };
  }

  // Per race (finish, pole, fastest lap): pays every time, so no bar – just the count.
  return count > 0
    ? { status: "running", text: `${count}× erreicht`, progress: null, earnedEuro }
    : { status: "open", text: "Noch nicht erreicht", progress: null, earnedEuro };
}

export const goalStatusLabels: Record<GoalStatus, string> = {
  reached: "Erreicht",
  running: "Läuft",
  "on-track": "Auf Kurs",
  "off-track": "Nicht auf Kurs",
  open: "Offen",
};
