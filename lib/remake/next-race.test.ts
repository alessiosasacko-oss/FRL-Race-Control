import assert from "node:assert/strict";
import { test } from "node:test";

test("nextRemakeRace picks the next upcoming, skips cancelled and finished", async () => {
  const { nextRemakeRace } = await import("./next-race");
  const base = { round: 1, name: "", circuit: null, countryCode: null, sprint: false, doublePoints: false, revealed: true, hero: null, layoutUrl: null, lengthKm: null, lapCount: null, winner: null };
  const now = Date.parse("2026-12-08T12:00:00Z");
  const races = [
    { ...base, id: 1, scheduledAt: "2026-12-01T19:00:00Z", status: "COMPLETED" as const },
    { ...base, id: 2, scheduledAt: "2026-12-10T19:00:00Z", status: "CANCELLED" as const },
    { ...base, id: 3, scheduledAt: "2026-12-20T19:00:00Z", status: "SCHEDULED" as const },
    { ...base, id: 4, scheduledAt: "2026-12-13T19:00:00Z", status: "SCHEDULED" as const },
  ];
  assert.equal(nextRemakeRace(races, now)?.id, 4);
  assert.equal(nextRemakeRace([], now), null);
});
