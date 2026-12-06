import assert from "node:assert/strict";
import { test } from "node:test";
import { graphicDisplayName, splitName } from "./templates/broadcast";

test("league and role tags are left off driver names on graphics", () => {
  assert.equal(graphicDisplayName("Alessio Losacco F2"), "Alessio Losacco");
  assert.equal(graphicDisplayName("Max Goozle F4 CoTC"), "Max Goozle");
  assert.equal(graphicDisplayName("[F6] Pasi Muster"), "Pasi Muster");
  assert.equal(graphicDisplayName("Thierry Méndes (F2)"), "Thierry Méndes");
  assert.deepEqual(splitName("Alessio Losacco F2"), { first: "Alessio", last: "Losacco" });
});

test("names stay whole when a tag is all that would be left", () => {
  assert.equal(graphicDisplayName("Haas F1"), "Haas F1");
  assert.equal(graphicDisplayName("PASI_FTS"), "PASI_FTS");
  assert.equal(graphicDisplayName("Lennart Von Hof"), "Lennart Von Hof");
  assert.equal(graphicDisplayName("Scuderia Ferrari"), "Scuderia Ferrari");
});
