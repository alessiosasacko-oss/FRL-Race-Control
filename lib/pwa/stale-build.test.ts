import assert from "node:assert/strict";
import { test } from "node:test";

import { isStaleBuildError } from "./stale-build";

test("recognises errors caused by an app update", () => {
  const chunk = new Error("Loading chunk 8123 failed.\n(error: https://frl-racecontrol.de/_next/static/chunks/8123.js)");
  chunk.name = "ChunkLoadError";
  assert.ok(isStaleBuildError(chunk));
  assert.ok(isStaleBuildError(new TypeError("Failed to fetch dynamically imported module: https://x/_next/a.js")));
  assert.ok(isStaleBuildError(new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.')));
});

test("ordinary errors are left alone", () => {
  assert.ok(!isStaleBuildError(new Error("Cannot read properties of undefined")));
  assert.ok(!isStaleBuildError(null));
});
