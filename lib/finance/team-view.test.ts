import assert from "node:assert/strict";
import test from "node:test";
import { buildTeamFinanceView, chartPoints, type TeamBooking } from "./team-view";

const race = (id: number, day: string) => ({ id, name: `Rennen ${id}`, round: id, scheduledAt: `2027-01-${day}T19:00:00.000Z` });
const booking = (id: number, amount: number, type: string, createdAt: string, raceId?: number, driver?: string): TeamBooking => ({
  id,
  amount,
  type,
  description: type,
  createdAt,
  race: raceId ? race(raceId, raceId === 1 ? "05" : "12") : null,
  driver: driver ?? null,
});

const bookings: TeamBooking[] = [
  booking(1, 100_000_000, "START_BALANCE", "2027-01-01T10:00:00.000Z"),
  booking(2, 5_000_000, "RACE_POSITION_REWARD", "2027-01-05T21:00:00.000Z", 1, "Lennart"),
  booking(3, -2_000_000, "DAMAGE_FEE", "2027-01-05T21:00:01.000Z", 1, "Lennart"),
  booking(4, -500_000, "DAMAGE_FEE", "2027-01-12T21:00:00.000Z", 2, "Alessio"),
  booking(5, 3_000_000, "RACE_POSITION_REWARD", "2027-01-12T21:00:01.000Z", 2, "Alessio"),
  booking(6, -10_000_000, "DRIVER_TRANSFER", "2027-01-08T12:00:00.000Z"),
];

test("start balance is not counted as income", () => {
  const view = buildTeamFinanceView(bookings);
  assert.equal(view.start, 100_000_000);
  assert.equal(view.income, 8_000_000);
  assert.equal(view.expenses, -12_500_000);
});

test("bookings are grouped per race, newest first, without a league split", () => {
  const view = buildTeamFinanceView(bookings);
  assert.deepEqual(view.races.map((group) => group.title), ["Rennen 2", "Rennen 1", "Ohne Rennbezug"]);
  assert.equal(view.races[0].net, 2_500_000);
  assert.equal(view.races[1].net, 3_000_000);
});

test("balance curve includes bookings between races", () => {
  const view = buildTeamFinanceView(bookings);
  assert.deepEqual(view.curve.map((point) => point.value), [100_000_000, 103_000_000, 95_500_000]);
});

test("damages: total, worst and per driver", () => {
  const { damages } = buildTeamFinanceView(bookings);
  assert.equal(damages.count, 2);
  assert.equal(damages.total, -2_500_000);
  assert.equal(damages.worst?.id, 3);
  assert.deepEqual(damages.byDriver.map((entry) => entry.driver), ["Lennart", "Alessio"]);
  assert.equal(damages.list[0].id, 4);
});

test("only a carry-over: flat view", () => {
  const view = buildTeamFinanceView([bookings[0]]);
  assert.equal(view.races.length, 0);
  assert.equal(view.damages.count, 0);
  assert.deepEqual(view.curve, [{ label: "Start", value: 100_000_000 }]);
});

test("chart points stay inside the box and include zero", () => {
  const points = chartPoints([-50, 100], 300, 100);
  assert.equal(points[0].x, 10);
  assert.equal(points[1].x, 290);
  assert.equal(points[1].y, 10);
  assert.equal(points[0].y, 90);
});
