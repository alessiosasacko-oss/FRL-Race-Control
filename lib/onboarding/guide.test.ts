import assert from "node:assert/strict";
import { test } from "node:test";
import { Role } from "@/domain";
import { buildGuide } from "./guide";

const ids = (roles: Role[]) => buildGuide(roles).map((step) => step.id);

test("driver sees the basics but no staff tools", () => {
  const steps = ids([Role.Driver]);
  assert.deepEqual(steps.slice(0, 2), ["welcome", "dashboard"]);
  assert.ok(steps.includes("championship"));
  assert.ok(steps.includes("statistics"));
  assert.ok(!steps.includes("results-center"));
  assert.ok(!steps.includes("admin"));
  assert.ok(!steps.includes("finance"));
  assert.equal(steps.at(-1), "done");
});

test("team principal additionally sees the team finances", () => {
  assert.ok(ids([Role.TeamPrincipal]).includes("finance"));
  assert.ok(ids([Role.CoTeamPrincipal]).includes("finance"));
});

test("table editor sees the results center, not the administration", () => {
  const steps = ids([Role.TableEditor]);
  assert.ok(steps.includes("results-center"));
  assert.ok(!steps.includes("admin"));
});

test("owner sees results center and administration but not the team-finance step", () => {
  const steps = ids([Role.Admin]);
  assert.ok(steps.includes("results-center"));
  assert.ok(steps.includes("admin"));
  assert.ok(!steps.includes("finance"));
});

test("welcome step names the roles", () => {
  const welcome = buildGuide([Role.Driver, Role.TeamPrincipal])[0];
  assert.match(welcome.points[0], /Fahrer, Teamchef/);
});
