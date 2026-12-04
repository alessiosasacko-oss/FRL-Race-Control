import assert from "node:assert/strict";
import { test } from "node:test";
import { computeDriverWrapped, wrappedDriverIds, type WrappedRow } from "./compute";

function row(input: Partial<WrappedRow> & Pick<WrappedRow, "driverId" | "raceId" | "session">): WrappedRow {
  return {
    round: input.raceId,
    raceName: `Rennen ${input.raceId}`,
    countryCode: null,
    leagueCode: "F2",
    driverName: `Fahrer ${input.driverId}`,
    teamId: input.driverId <= 2 ? 10 : 20,
    teamName: input.driverId <= 2 ? "Ferrari" : "McLaren",
    teamColor: input.driverId <= 2 ? "#dc0000" : "#ff8000",
    position: null,
    startingPosition: null,
    status: "FIN",
    fastestLap: false,
    pole: false,
    points: 0,
    penaltySeconds: 0,
    licensePoints: 0,
    ...input,
  };
}

// Two races, four drivers. Driver 1 and 2 are teammates (Ferrari).
const rows: WrappedRow[] = [
  // Race 1: quali 1-4, finish 2,1,3,4 (driver 1 starts P4 though: grid penalty)
  row({ driverId: 1, raceId: 1, session: "QUALIFYING", position: 4 }),
  row({ driverId: 2, raceId: 1, session: "QUALIFYING", position: 1 }),
  row({ driverId: 3, raceId: 1, session: "QUALIFYING", position: 2 }),
  row({ driverId: 4, raceId: 1, session: "QUALIFYING", position: 3 }),
  row({ driverId: 1, raceId: 1, session: "RACE", position: 1, points: 25, fastestLap: true }),
  row({ driverId: 2, raceId: 1, session: "RACE", position: 2, points: 18 }),
  row({ driverId: 3, raceId: 1, session: "RACE", position: 3, points: 15 }),
  row({ driverId: 4, raceId: 1, session: "RACE", position: 4, points: 12 }),
  // Race 2: driver 1 DNF with a penalty, driver 2 wins from pole
  row({ driverId: 1, raceId: 2, session: "QUALIFYING", position: 2 }),
  row({ driverId: 2, raceId: 2, session: "QUALIFYING", position: 1 }),
  row({ driverId: 3, raceId: 2, session: "QUALIFYING", position: 3 }),
  row({ driverId: 1, raceId: 2, session: "RACE", position: null, status: "DNF", penaltySeconds: 5, licensePoints: 2 }),
  row({ driverId: 2, raceId: 2, session: "RACE", position: 1, points: 25 }),
  row({ driverId: 3, raceId: 2, session: "RACE", position: 2, points: 18 }),
  row({ driverId: 4, raceId: 2, session: "RACE", position: null, status: "DNS" }),
];

const standings = [
  { driverId: 2, leagueCode: "F2", position: 1, points: 43 },
  { driverId: 3, leagueCode: "F2", position: 2, points: 33 },
  { driverId: 1, leagueCode: "F2", position: 3, points: 25 },
  { driverId: 4, leagueCode: "F2", position: 4, points: 12 },
];

test("counts races, points, wins and standing", () => {
  const wrapped = computeDriverWrapped(rows, 1, standings);
  assert.ok(wrapped);
  assert.equal(wrapped.races, 2);
  assert.equal(wrapped.points, 25);
  assert.equal(wrapped.wins, 1);
  assert.equal(wrapped.podiums, 1);
  assert.equal(wrapped.dnfs, 1);
  assert.equal(wrapped.fastestLaps, 1);
  assert.deepEqual(wrapped.standing, { position: 3, of: 4 });
  assert.equal(wrapped.betterThanPercent, 33);
  assert.equal(wrapped.team.name, "Ferrari");
});

test("biggest climb uses the qualifying position as start", () => {
  const wrapped = computeDriverWrapped(rows, 1, standings);
  assert.deepEqual(wrapped?.biggestClimb, { gained: 3, from: 4, to: 1, raceName: "Rennen 1", countryCode: null });
  assert.equal(wrapped?.positionsGained, 3);
});

test("teammate duel counts races and qualifying", () => {
  const wrapped = computeDriverWrapped(rows, 1, standings);
  assert.deepEqual(wrapped?.teammate, { name: "Fahrer 2", raceAhead: 1, raceBehind: 1, qualiAhead: 0, qualiBehind: 2 });
});

test("penalties are summed", () => {
  const wrapped = computeDriverWrapped(rows, 1, standings);
  assert.deepEqual(wrapped?.penalties, { count: 1, seconds: 5, licensePoints: 2 });
});

test("poles count qualifying P1 once per race", () => {
  assert.equal(computeDriverWrapped(rows, 2, standings)?.poles, 2);
});

test("the champion gets the champion persona", () => {
  assert.equal(computeDriverWrapped(rows, 2, standings)?.persona.title, "Der Champion");
});

test("rival needs at least two direct battles", () => {
  // Driver 3 finished next to driver 2 in both races.
  assert.deepEqual(computeDriverWrapped(rows, 3, standings)?.rival, { name: "Fahrer 2", battles: 2 });
  assert.equal(computeDriverWrapped(rows, 4, standings)?.rival, null);
});

test("drivers without a started race get no wrapped", () => {
  assert.equal(computeDriverWrapped(rows, 99, standings), null);
  assert.deepEqual(wrappedDriverIds(rows).sort(), [1, 2, 3, 4]);
});
