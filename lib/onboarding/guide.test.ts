import assert from "node:assert/strict";
import { test } from "node:test";
import { Role } from "@/domain";
import { buildGuide } from "./guide";

const ids = (roles: Role[]) => buildGuide(roles).map((step) => step.id);

test("new driver gets the short driver tour", () => {
  assert.deepEqual(ids([Role.Driver]), [
    "welcome",
    "dashboard",
    "calendar",
    "championship",
    "results",
    "notifications",
    "profile",
    "done",
  ]);
});

test("every step except welcome and done points at a menu entry", () => {
  for (const step of buildGuide([Role.Driver])) {
    if (step.id === "welcome" || step.id === "done") assert.equal(step.href, undefined);
    else assert.match(step.href ?? "", /^\//);
  }
});

test("staff get the same easy tour (no admin steps)", () => {
  assert.deepEqual(ids([Role.Admin]), ids([Role.Driver]));
});
