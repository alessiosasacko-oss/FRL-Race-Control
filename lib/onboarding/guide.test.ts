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

test("every driver step except welcome and done points at a menu entry", () => {
  for (const step of buildGuide([Role.Driver])) {
    if (step.id === "welcome" || step.id === "done") assert.equal(step.href, undefined);
    else assert.match(step.href ?? "", /^\//);
  }
});

test("team principals still get the driver tour", () => {
  assert.deepEqual(ids([Role.TeamPrincipal]), ids([Role.Driver]));
});

test("Tabellen get the results walkthrough but no administration stops", () => {
  const steps = ids([Role.TableEditor]);
  for (const id of ["enter-results", "results-event", "results-sessions", "results-screenshots", "results-table", "results-publish", "archive"]) {
    assert.ok(steps.includes(id), id);
  }
  assert.ok(!steps.some((id) => id.startsWith("admin-")));
});

test("Inhaber, Co-Inhaber and Race-Control Staff also get the administration stops", () => {
  for (const role of [Role.Admin, Role.CoOwner, Role.SuperAdmin]) {
    const steps = ids([role]);
    assert.ok(steps.includes("results-publish"));
    assert.ok(steps.includes("admin-races"));
    assert.ok(steps.includes("admin-users"));
    assert.equal(steps.at(-1), "done");
  }
});

test("staff steps on a page open that page first", () => {
  for (const step of buildGuide([Role.SuperAdmin])) {
    if (step.target) assert.match(step.route ?? "", /^\//, step.id);
  }
});
