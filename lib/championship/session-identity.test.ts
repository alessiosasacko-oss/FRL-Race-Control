import assert from "node:assert/strict";
import { test } from "node:test";
import { applyIdentityChanges, parseIdentityChanges } from "./session-identity";

test("a driver chosen for a lobby name in qualifying is set in the race too", () => {
  const race = [
    { driverId: null, guestName: "RFO_Heinzi", representedTeamId: null, notes: null },
    { driverId: 7, guestName: null, representedTeamId: 3, notes: null },
  ];
  const changes = parseIdentityChanges([{ from: { driverId: null, name: "rfo_heinzi " }, to: { driverId: 12, teamId: 4, expectedDriverId: null, substitute: false } }]);
  const next = applyIdentityChanges(race, changes) as Array<Record<string, unknown>>;
  assert.equal(next[0].driverId, 12);
  assert.equal(next[0].guestName, null);
  assert.equal(next[0].representedTeamId, 4);
  assert.equal(next[1].driverId, 7);
});

test("screenshot rows are found by their lobby name in the note", () => {
  const rows = [{ driverId: null, guestName: null, notes: "Screenshot: Tiex Masi – bitte Fahrer wählen", representedTeamId: null }];
  const next = applyIdentityChanges(rows, [{ from: { driverId: null, name: "Tiex Masi" }, to: { driverId: 5, teamId: null } }]) as Array<Record<string, unknown>>;
  assert.equal(next[0].driverId, 5);
  assert.equal(next[0].notes, null);
});

test("driver swaps and team changes follow; no double driver; nothing changed gives null", () => {
  const rows = [{ driverId: 1, representedTeamId: 2 }, { driverId: 9, representedTeamId: 2 }];
  assert.equal(applyIdentityChanges(rows, [{ from: { driverId: 1, name: null }, to: { driverId: 9 } }]), null);
  const swapped = applyIdentityChanges(rows, [{ from: { driverId: 1, name: null }, to: { driverId: 3, teamId: 6 } }, { from: { driverId: 9, name: null }, to: { teamId: 8 } }]) as Array<Record<string, unknown>>;
  assert.deepEqual(swapped.map((row) => [row.driverId, row.representedTeamId]), [[3, 6], [9, 8]]);
  assert.equal(applyIdentityChanges(rows, [{ from: { driverId: 4, name: null }, to: { driverId: 5 } }]), null);
  assert.deepEqual(parseIdentityChanges([{ from: {}, to: { driverId: 2 } }, "x", { from: { driverId: 2 }, to: {} }]), []);
});
