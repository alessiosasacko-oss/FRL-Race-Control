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

test("sign-up opens Wednesday 15:00 German time, at least a day before the race", async () => {
  const { signupOpensAt, signupPhase } = await import("./view");
  // Tuesday 22.12. 20:00 (winter, UTC+1) → Wednesday 16.12. 15:00 = 14:00 UTC
  assert.equal(signupOpensAt("2026-12-22T19:00:00.000Z").toISOString(), "2026-12-16T14:00:00.000Z");
  // Race on a Wednesday evening: same-day 15:00 is too late → the Wednesday before
  assert.equal(signupOpensAt("2026-12-23T19:00:00.000Z").toISOString(), "2026-12-16T14:00:00.000Z");
  // Thursday → the Wednesday right before (29 h earlier)
  assert.equal(signupOpensAt("2026-12-24T19:00:00.000Z").toISOString(), "2026-12-23T14:00:00.000Z");
  // Summer time (UTC+2): Tuesday 08.06.2027 20:00 → Wednesday 02.06. 15:00 = 13:00 UTC
  assert.equal(signupOpensAt("2027-06-08T18:00:00.000Z").toISOString(), "2027-06-02T13:00:00.000Z");
  // Across the DST switch (28.03.2027): Tuesday 30.03. 20:00 summer → Wednesday 24.03. 15:00 winter = 14:00 UTC
  assert.equal(signupOpensAt("2027-03-30T18:00:00.000Z").toISOString(), "2027-03-24T14:00:00.000Z");

  const race = "2026-12-22T19:00:00.000Z";
  assert.equal(signupPhase(race, new Date("2026-12-16T13:59:00.000Z")), "upcoming");
  assert.equal(signupPhase(race, new Date("2026-12-16T14:00:00.000Z")), "open");
  assert.equal(signupPhase(race, new Date("2026-12-22T19:00:00.000Z")), "closed");
});

test("a race weekend opens for all leagues on the Wednesday before its earliest race", async () => {
  const { signupPhase, signupOpensAt, eventStartOf } = await import("./view");
  // Baku: F1 Tuesday 22.12. 20:00, F2 Sunday 27.12. 19:00
  const f1 = "2026-12-22T19:00:00.000Z";
  const f2 = "2026-12-27T18:00:00.000Z";
  const event = eventStartOf([f2, f1], f2);
  assert.equal(event.toISOString(), f1);
  assert.equal(signupOpensAt(event).toISOString(), "2026-12-16T14:00:00.000Z");
  const now = new Date("2026-12-16T20:46:00.000Z");
  assert.equal(signupPhase(f2, now, event), "open", "F2 opens together with F1");
  assert.equal(signupPhase(f2, now), "upcoming", "on its own F2 would open on the 23rd");
  // After F1 started, F2 stays open until its own start
  assert.equal(signupPhase(f2, new Date("2026-12-23T10:00:00.000Z"), event), "open");
  assert.equal(signupPhase(f1, new Date("2026-12-23T10:00:00.000Z"), event), "closed");
});
