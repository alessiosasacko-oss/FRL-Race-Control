import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, normalizeEmail, passwordProblem, verifyPassword } from "./password";

test("hash and verify", async () => {
  const hash = await hashPassword("Lights-out-2026");
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword("Lights-out-2026", hash), true);
  assert.equal(await verifyPassword("lights-out-2026", hash), false);
  assert.equal(await verifyPassword("Lights-out-2026", null), false);
  assert.equal(await verifyPassword("x", "kaputt"), false);
  assert.notEqual(await hashPassword("Lights-out-2026"), hash, "every hash has its own salt");
});

test("password rules", () => {
  assert.match(passwordProblem("kurz") ?? "", /mindestens 8/);
  assert.match(passwordProblem("aaaaaaaaaa") ?? "", /zu einfach/);
  assert.match(passwordProblem("max@frl.de", "max@frl.de") ?? "", /E-Mail/);
  assert.match(passwordProblem(" leerzeichen1") ?? "", /Leerzeichen/);
  assert.equal(passwordProblem("Monza-Parabolica-7"), null);
});

test("normalizeEmail", () => {
  assert.equal(normalizeEmail("  Max.Mustermann@FRL.de "), "max.mustermann@frl.de");
  assert.equal(normalizeEmail("kein-at.de"), null);
  assert.equal(normalizeEmail("a@b"), null);
  assert.equal(normalizeEmail(42), null);
});
