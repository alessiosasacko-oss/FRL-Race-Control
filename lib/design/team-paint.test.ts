import assert from "node:assert/strict";
import { test } from "node:test";

import { NEUTRAL_TEAM, paintColor, podiumColor, teamGlow, teamWash } from "./team-paint";

test("paintColor keeps valid colours and falls back otherwise", () => {
  assert.equal(paintColor("#DC0000"), "#DC0000");
  assert.equal(paintColor("red"), NEUTRAL_TEAM);
  assert.equal(paintColor(null, "#1460FF"), "#1460FF");
});

test("podium colours only for places 1 to 3", () => {
  assert.equal(podiumColor(1), "#FFB020");
  assert.equal(podiumColor(3), "#D08A4E");
  assert.equal(podiumColor(4), null);
  assert.equal(podiumColor(0), null);
  assert.equal(podiumColor(null), null);
});

test("washes and glows contain the team colour", () => {
  assert.match(teamWash("#FF8000"), /#FF8000 26%/);
  assert.match(teamWash("#FF8000", 40), /#FF8000 10%/);
  assert.match(teamGlow("#FF8000", "bottom-right"), /at 100% 100%/);
});
