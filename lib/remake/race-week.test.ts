import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRaceWeek, posterRound, raceWeek } from "./race-week";

test("race week spans every league start, else the base time", () => {
  const base = new Date("2026-12-22T19:00:00Z");
  assert.equal(formatRaceWeek(raceWeek(base, [])), "22.12.");
  const week = raceWeek(base, [new Date("2026-12-24T19:00:00Z"), new Date("2026-12-21T19:00:00Z"), new Date("2026-12-22T19:00:00Z")]);
  assert.equal(formatRaceWeek(week), "21.12.–24.12.");
  // Berlin time decides the day: 23:30 UTC is already the next day.
  assert.equal(formatRaceWeek(raceWeek(base, [new Date("2026-12-22T23:30:00Z")])), "23.12.");
});

test("poster round uses the slashed zero", () => {
  assert.equal(posterRound(1), "RØ1");
  assert.equal(posterRound(10), "R1Ø");
  assert.equal(posterRound(12), "R12");
});
