import assert from "node:assert/strict";
import test from "node:test";
import { teamStandings, type SeasonArchiveStanding } from "./season-view";

const driver = (key: string, team: string | null, points: number, wins = 0, podiums = 0): SeasonArchiveStanding => ({
  key, name: key, team, points, wins, podiums, races: 10, poles: 0, fastestLaps: 0, driverId: null, imageUrl: null,
});

test("team table adds up drivers and sorts by points, then wins", () => {
  const table = teamStandings([driver("a", "Mercedes", 100, 2, 4), driver("b", "Mercedes", 50), driver("c", "Ferrari", 150, 1), driver("d", null, 80), driver("e", "McLaren", 150, 3)]);
  assert.deepEqual(table.map((row) => [row.team, row.points, row.drivers]), [["McLaren", 150, 1], ["Mercedes", 150, 2], ["Ferrari", 150, 1]]);
});
