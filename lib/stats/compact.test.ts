import assert from "node:assert/strict";
import test from "node:test";
import type { StatsEntry } from "./aggregate";
import { compactStats, expandStats } from "./compact";

const entry = (over: Partial<StatsEntry> = {}): StatsEntry => ({
  driverKey: "d:1",
  driverId: 1,
  driverName: "Lennart von Hof",
  league: "F1",
  season: "Saison 7",
  seasonOrder: 7,
  raceKey: "a:12",
  kind: "race",
  position: 1,
  status: "FIN",
  fastestLap: true,
  points: 25.5,
  team: "McLaren",
  countryCode: "DE",
  ...over,
});

test("compact form round-trips every field, including nulls", () => {
  const entries = [
    entry(),
    entry({ driverKey: "n:max", driverId: null, driverName: "Max", kind: "sprint", position: null, status: "DNF", fastestLap: false, points: 0, team: null, countryCode: null }),
    entry({ kind: "pole", position: 1, points: 0 }),
  ];
  assert.deepEqual(expandStats(compactStats(entries)), entries);
});

test("repeated strings are stored once and the result is much smaller", () => {
  const entries = Array.from({ length: 5000 }, (_, i) => entry({ raceKey: `a:${i % 70}`, driverKey: `n:driver${i % 400}`, driverName: `Driver ${i % 400}` }));
  const compact = compactStats(entries);
  assert.ok(compact.strings.length < 1000);
  const plain = JSON.stringify(entries).length;
  const small = JSON.stringify(compact).length;
  assert.ok(small < plain / 3, `${small} vs ${plain}`);
  assert.ok(small < 2_000_000);
});
