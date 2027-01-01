import assert from "node:assert/strict";
import { test } from "node:test";

import { driverNameSimilarity, looksLikeSameDriver, normalizeDriverName } from "./name-similarity";

test("normalizes case, accents and league suffixes", () => {
  assert.equal(normalizeDriverName("Thierry Méndes F2"), "thierry mendes");
  assert.equal(normalizeDriverName("Jannik Fränzel F1 CoTC"), "jannik franzel");
});

test("spots typo duplicates", () => {
  assert.ok(looksLikeSameDriver("Finn Sinnclair", "Finn Sinclair"));
  assert.ok(looksLikeSameDriver("Luca Rohling", "Luca Rohling F1"));
  assert.ok(!looksLikeSameDriver("Luca Rohling", "Luca Kleinwächter F1"));
  assert.ok(!looksLikeSameDriver("Alessio Losacco F2", "Elias Hamley F2"));
  assert.ok(!looksLikeSameDriver("Toni Meyer F6", "Toni Weber"));
  assert.ok(!looksLikeSameDriver("Dome Schneiders", "Timo Schneiders"));
  assert.ok(looksLikeSameDriver("Lois Kaiser", "Louis Kaiser F6"));
  assert.equal(driverNameSimilarity("", "x"), 0);
});
