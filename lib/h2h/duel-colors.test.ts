import assert from "node:assert/strict";
import { test } from "node:test";

import { colorDistance, duelColors, lighten } from "./duel-colors";

test("each side gets its team colour", () => {
  assert.deepEqual(duelColors("#dc0000", "#ff8000"), { a: "#DC0000", b: "#FF8000" });
  assert.deepEqual(duelColors("#f00", "#00f"), { a: "#FF0000", b: "#0000FF" });
});

test("missing or broken colours fall back to FRL blue and light grey", () => {
  assert.deepEqual(duelColors(null, undefined), { a: "#1460FF", b: "#D9DEE7" });
  assert.deepEqual(duelColors("red", ""), { a: "#1460FF", b: "#D9DEE7" });
});

test("teammates (same colour) stay apart", () => {
  const { a, b } = duelColors("#DC0000", "#DC0000");
  assert.equal(a, "#DC0000");
  assert.notEqual(b, a);
  assert.ok(colorDistance(a, b) >= 60);
  const white = duelColors("#FFFFFF", "#FAFAFA");
  assert.ok(colorDistance(white.a, white.b) >= 60);
});

test("lighten", () => {
  assert.equal(lighten("#000000", 0.5), "#808080");
  assert.equal(lighten("#FF0000", 1), "#FFFFFF");
});
