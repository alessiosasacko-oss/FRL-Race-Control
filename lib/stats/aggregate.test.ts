import assert from "node:assert/strict";
import test from "node:test";
import { aggregateDriverStats, rankDriverStats, RATE_MIN_STARTS, statsSummary, type StatsEntry } from "./aggregate";

function entry(overrides: Partial<StatsEntry>): StatsEntry {
  return {
    driverKey: "n:max", driverId: null, driverName: "Max", league: "F1", season: "Saison 1", seasonOrder: 1, raceKey: "a:1",
    kind: "race", position: 1, status: "FIN", fastestLap: false, points: 25, team: "Ferrari", ...overrides,
  };
}

test("wins, podiums, poles and rates are counted per race started", () => {
  const drivers = aggregateDriverStats([
    entry({ raceKey: "a:1", position: 1, fastestLap: true }),
    entry({ raceKey: "a:2", position: 3, points: 15 }),
    entry({ raceKey: "a:3", position: null, status: "DNF", points: 0 }),
    entry({ raceKey: "a:4", position: null, status: "DNS", points: 0 }),
    entry({ raceKey: "a:1", kind: "pole", points: 0 }),
    entry({ raceKey: "l:9", kind: "sprint", position: 1, points: 8 }),
  ]);
  const max = drivers[0];
  assert.equal(max.starts, 3);
  assert.equal(max.wins, 1);
  assert.equal(max.podiums, 2);
  assert.equal(max.poles, 1);
  assert.equal(max.fastestLaps, 1);
  assert.equal(max.dnfs, 1);
  assert.equal(max.points, 48);
  assert.equal(max.bestFinish, 1);
  assert.equal(max.averageFinish, 2);
  assert.equal(max.winRate, 1 / 3);
});

test("a disqualified win does not count", () => {
  const [driver] = aggregateDriverStats([entry({ position: 1, status: "DSQ", fastestLap: true })]);
  assert.equal(driver.starts, 1);
  assert.equal(driver.wins, 0);
  assert.equal(driver.fastestLaps, 0);
});

test("ranking sorts by the category and only ranks quotes from enough races", () => {
  const many = Array.from({ length: RATE_MIN_STARTS }, (_, index) => entry({ driverKey: "n:anna", driverName: "Anna", raceKey: `a:${index}`, position: index === 0 ? 1 : 4 }));
  const drivers = aggregateDriverStats([...many, entry({ raceKey: "a:99", position: 1 })]);
  assert.deepEqual(rankDriverStats(drivers, "wins").map((driver) => driver.driverName), ["Anna", "Max"]);
  assert.deepEqual(rankDriverStats(drivers, "winRate").map((driver) => driver.driverName), ["Anna"]);
  assert.deepEqual(rankDriverStats(drivers, "poles"), []);
});

test("the newest spelling of a former driver's name is shown, app drivers keep their key", () => {
  const drivers = aggregateDriverStats([
    entry({ seasonOrder: 1, driverName: "maxi" }),
    entry({ seasonOrder: 3, season: "Saison 3", driverName: "Max Pro", raceKey: "a:2" }),
    entry({ driverKey: "d:7", driverId: 7, driverName: "Tom", raceKey: "a:2", position: 2 }),
  ]);
  assert.equal(drivers.find((driver) => driver.driverKey === "n:max")?.driverName, "Max Pro");
  assert.equal(drivers.find((driver) => driver.driverKey === "n:max")?.seasons, 2);
  const summary = statsSummary([entry({}), entry({ raceKey: "a:2" }), entry({ raceKey: "a:2", driverKey: "n:b" })], drivers);
  assert.equal(summary.races, 2);
});
