import assert from "node:assert/strict";
import { test } from "node:test";
import type { WrappedRow } from "./compute";
import { computeSeasonWrapped } from "./season";

const row = (part: Partial<WrappedRow>): WrappedRow => ({
  raceId: 1, round: 1, raceName: "Bahrain", countryCode: "BH", leagueCode: "F1", session: "RACE", driverId: 1, driverName: "A",
  teamId: 1, teamName: "McLaren", teamColor: null, position: 1, startingPosition: null, status: "FIN", fastestLap: false, pole: false,
  points: 25, penaltySeconds: 0, licensePoints: 0, ...part,
});

test("Saison-Wrapped: Champions, engstes Titelrennen, Rekorde, Team der Saison", () => {
  const rows = [
    row({ raceId: 1, driverId: 1, driverName: "Anna", position: 1, points: 25, pole: true }),
    row({ raceId: 1, driverId: 2, driverName: "Ben", teamName: "Ferrari", position: 2, points: 18 }),
    row({ raceId: 2, round: 2, driverId: 1, driverName: "Anna", position: 2, points: 18 }),
    row({ raceId: 2, round: 2, driverId: 2, driverName: "Ben", teamName: "Ferrari", position: 1, points: 25, fastestLap: true }),
    row({ raceId: 3, leagueCode: "F2", driverId: 3, driverName: "Cem", teamName: "Ferrari", position: 1, points: 25 }),
    row({ raceId: 3, leagueCode: "F2", driverId: 4, driverName: "Dan", teamName: "Haas", position: null, status: "DNF", points: 0 }),
  ];
  const standings = [
    { driverId: 1, leagueCode: "F1", position: 1, points: 43 },
    { driverId: 2, leagueCode: "F1", position: 2, points: 43 },
    { driverId: 3, leagueCode: "F2", position: 1, points: 25 },
    { driverId: 4, leagueCode: "F2", position: 2, points: 0 },
  ];
  const season = computeSeasonWrapped(rows, standings);
  assert.ok(season);
  assert.equal(season.races, 3);
  assert.deepEqual(season.leagues, ["F1", "F2"]);
  assert.equal(season.champions[0].name, "Anna");
  assert.equal(season.closest?.league, "F1");
  assert.equal(season.closest?.gap, 0);
  assert.equal(season.dominant?.league, "F2");
  assert.equal(season.teams[0].name, "Ferrari");
  assert.equal(season.dnfs, 1);
  assert.equal(season.mostDnfs?.name, "Dan");
  assert.equal(season.mostPoles?.name, "Anna");
});
