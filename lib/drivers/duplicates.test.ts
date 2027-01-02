import assert from "node:assert/strict";
import { test } from "node:test";

import { findDuplicatePairs } from "./duplicates";

const driver = (id: number, name: string, number: number, extra: Partial<{ userId: number | null; leagueId: number | null; active: boolean }> = {}) => ({
  id,
  name,
  number,
  userId: null,
  leagueId: null,
  active: true,
  ...extra,
});

test("keeps the real entry and removes the import placeholder", () => {
  const pairs = findDuplicatePairs([driver(181, "Finn Sinnclair", 904), driver(46, "Finn Sinclair F1", 46, { leagueId: 1, userId: 9 }), driver(1, "Alessio Losacco F2", 57, { userId: 1 })]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep.id, 46);
  assert.equal(pairs[0].remove.id, 181);
});

test("same name twice: the older entry stays unless the other one is clearly real", () => {
  const [pair] = findDuplicatePairs([driver(20, "Emil Utz F6", 10), driver(12, "Emil Utz F6", 6)]);
  assert.equal(pair.keep.id, 12);
  const [withAccount] = findDuplicatePairs([driver(20, "Emil Utz F6", 10, { userId: 5 }), driver(12, "Emil Utz F6", 6)]);
  assert.equal(withAccount.keep.id, 20);
});

test("different people are not paired", () => {
  assert.deepEqual(findDuplicatePairs([driver(1, "Toni Meyer F6", 40), driver(2, "Toni Weber", 908)]), []);
});
