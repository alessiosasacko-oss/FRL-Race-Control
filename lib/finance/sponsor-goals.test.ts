import assert from "node:assert/strict";
import test from "node:test";
import { sponsorGoalProgress } from "./sponsor-goals";
import type { SponsorCondition } from "./sponsors";

const zero = BigInt(0);
const goal = (kind: SponsorCondition["kind"], maxPosition: number | null = null): SponsorCondition => ({ id: "a", kind, amountEuro: BigInt(5_000_000), maxPosition, leagueId: null });
const input = (condition: SponsorCondition, extra: Partial<Parameters<typeof sponsorGoalProgress>[0]> = {}) => ({
  condition,
  paidCount: 0,
  paidEuro: zero,
  dueCount: 0,
  dueEuro: zero,
  currentPosition: null,
  ...extra,
});

test("base amount: open until paid", () => {
  assert.equal(sponsorGoalProgress(input(goal("BASE"))).status, "open");
  assert.equal(sponsorGoalProgress(input(goal("BASE"), { paidCount: 1, paidEuro: BigInt(5) })).status, "reached");
});

test("per-race goals count paid and due hits", () => {
  const result = sponsorGoalProgress(input(goal("RACE_FINISH", 3), { paidCount: 2, paidEuro: BigInt(10), dueCount: 1, dueEuro: BigInt(5) }));
  assert.equal(result.status, "running");
  assert.equal(result.text, "3× erreicht");
  assert.equal(result.earnedEuro, BigInt(15));
  assert.equal(result.progress, null);
});

test("season-end goal: on track, off track, reached", () => {
  assert.equal(sponsorGoalProgress(input(goal("GLOBAL_TEAM_CHAMPIONSHIP", 4), { currentPosition: 2 })).status, "on-track");
  const off = sponsorGoalProgress(input(goal("GLOBAL_TEAM_CHAMPIONSHIP", 2), { currentPosition: 4 }));
  assert.equal(off.status, "off-track");
  assert.equal(off.text, "Aktuell P4 · Ziel P2");
  assert.equal(off.progress, 0.5);
  assert.equal(sponsorGoalProgress(input(goal("TEAM_CHAMPIONSHIP", 1), { paidCount: 1 })).status, "reached");
  assert.equal(sponsorGoalProgress(input(goal("DRIVER_CHAMPIONSHIP", 1))).status, "open");
});
