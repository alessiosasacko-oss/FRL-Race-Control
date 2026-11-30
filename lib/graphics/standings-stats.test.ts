import assert from "node:assert/strict";
import test from "node:test";
import { computeStandingStats, driverStatValues, positionChanges, type StatResult } from "./standings-stats";

const result = (round: number, key: string, position: number | null, extra: Partial<StatResult> = {}): StatResult => ({
  raceId: round, round, session: "RACE", key, position, status: "FINISHED", fastestLap: false, polePosition: false, points: 0, licensePoints: 0, ...extra,
});

test("counts podiums, tops, averages, poles and retirements per driver", () => {
  const stats = computeStandingStats([
    result(1, "a", 1, { fastestLap: true, points: 25 }),
    result(2, "a", 3, { points: 15, licensePoints: 2 }),
    result(3, "a", null, { status: "DNF" }),
    result(1, "a", 1, { session: "QUALIFYING" }),
    result(2, "a", 4, { session: "QUALIFYING" }),
    result(1, "b", 2, { points: 18 }),
    result(2, "b", 12, { points: 0 }),
    result(3, "b", null, { status: "DSQ" }),
  ]);
  const a = stats.get("a")!;
  assert.deepEqual([a.p1, a.p2, a.p3, a.top5, a.top10], [1, 0, 1, 2, 2]);
  assert.equal(a.bestRace, 1);
  assert.equal(a.avgRace, 2);
  assert.equal(a.bestQualifying, 1);
  assert.equal(a.poles, 1);
  assert.equal(a.fastestLaps, 1);
  assert.equal(a.dnf, 1);
  assert.equal(a.licensePoints, 2);
  assert.equal(a.events, 3);
  const b = stats.get("b")!;
  assert.deepEqual([b.p2, b.top10, b.dsq], [1, 1, 1]);
  assert.equal(driverStatValues(a).at(-1), "3");
  assert.equal(driverStatValues(b)[0], "", "zero counts stay empty like on TV graphics");
});

test("position change compares with the standings before the latest round", () => {
  const results = [result(1, "a", 1, { points: 25 }), result(1, "b", 2, { points: 18 }), result(2, "b", 1, { points: 25 }), result(2, "a", 10, { points: 1 })];
  const changes = positionChanges(results, ["b", "a"]);
  assert.equal(changes.get("b"), 1);
  assert.equal(changes.get("a"), -1);
  assert.equal(positionChanges([result(1, "a", 1)], ["a"]).get("a"), 0, "first round: no arrows");
});
