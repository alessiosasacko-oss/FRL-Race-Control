import assert from "node:assert/strict";
import test from "node:test";
import { buildTeamAttendance, signupOpen, type LineupDriver } from "./view";

const driver = (driverId: number, name: string, leagueId: number, reserve = false): LineupDriver => ({
  driverId, name, number: driverId, imageUrl: null, leagueId, leagueCode: `F${leagueId}`, reserve,
});

const schedules = [
  { scheduleId: 10, leagueId: 1, leagueCode: "F1", scheduledAt: "2027-01-10T19:00:00.000Z" },
  { scheduleId: 11, leagueId: 2, leagueCode: "F2", scheduledAt: "2027-01-11T19:00:00.000Z" },
  { scheduleId: 12, leagueId: 3, leagueCode: "F3", scheduledAt: "2027-01-12T19:00:00.000Z" },
];
const lineup = [driver(1, "Anna", 1), driver(2, "Ben", 1), driver(3, "Cem", 1, true), driver(4, "Dora", 2)];

test("groups per league, counts and puts what needs action first", () => {
  const view = buildTeamAttendance(schedules, lineup, [
    { driverId: 1, status: "REGISTERED", reason: null, changedAt: "2027-01-01T10:00:00.000Z", source: "DRIVER" },
    { driverId: 2, status: "DECLINED", reason: "Urlaub", changedAt: "2027-01-02T10:00:00.000Z", source: "DRIVER" },
  ]);
  assert.equal(view.length, 2, "leagues without drivers of the team are left out");
  const [f1, f2] = view;
  assert.deepEqual(f1.drivers.map((row) => [row.name, row.status]), [["Ben", "DECLINED"], ["Anna", "REGISTERED"], ["Cem", "NO_RESPONSE"]]);
  assert.deepEqual(f1.counts, { registered: 1, declined: 1, open: 1 });
  assert.equal(f1.regularIn, 1);
  assert.equal(f1.drivers[0].reason, "Urlaub");
  assert.deepEqual(f2.counts, { registered: 0, declined: 0, open: 1 });
});

test("sign-up closes when the league's race starts", () => {
  const now = new Date("2027-01-10T18:59:00.000Z");
  assert.equal(signupOpen("2027-01-10T19:00:00.000Z", now), true);
  assert.equal(signupOpen("2027-01-10T18:59:00.000Z", now), false);
});
