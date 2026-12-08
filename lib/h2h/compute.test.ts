import assert from "node:assert/strict";
import { test } from "node:test";
import { barShares, driverStats, duel, type H2HResultRow } from "./compute";

const row = (raceId: number, session: H2HResultRow["session"], position: number | null, extra: Partial<H2HResultRow> = {}): H2HResultRow => ({
  raceId, raceName: `R${raceId}`, round: raceId, session, position, status: "FINISHED", points: 0, fastestLap: false, pole: false, ...extra,
});

const a = [
  row(1, "QUALIFYING", 1, { pole: true }), row(1, "RACE", 1, { points: 25, fastestLap: true }),
  row(2, "QUALIFYING", 4), row(2, "RACE", 7, { status: "DNF" }),
  row(3, "QUALIFYING", 2), row(3, "RACE", 3, { points: 15 }),
];
const b = [
  row(1, "QUALIFYING", 3), row(1, "RACE", 2, { points: 18 }),
  row(2, "QUALIFYING", 2), row(2, "RACE", 5, { points: 10 }),
  row(4, "RACE", 1, { points: 25 }),
];

test("driverStats counts wins, podiums, poles, DNFs and average", () => {
  const stats = driverStats(a);
  assert.deepEqual(stats, { points: 40, races: 3, wins: 1, podiums: 2, poles: 1, fastestLaps: 1, dnfs: 1, avgFinish: 2 });
  assert.equal(driverStats([]).avgFinish, null);
});

test("duel only counts shared races; DNF loses", () => {
  const race = duel(a, b, "RACE");
  assert.equal(race.a, 1);
  assert.equal(race.b, 1);
  assert.deepEqual(race.races.map((r) => r.winner), ["a", "b"]);
  const quali = duel(a, b, "QUALIFYING");
  assert.deepEqual([quali.a, quali.b], [1, 1]);
});

test("barShares", () => {
  assert.deepEqual(barShares(40, 20), [100, 50]);
  assert.deepEqual(barShares(2, 4, true), [100, 50]);
  assert.deepEqual(barShares(0, 0), [0, 0]);
  assert.deepEqual(barShares(null, 3, true), [0, 100]);
});
