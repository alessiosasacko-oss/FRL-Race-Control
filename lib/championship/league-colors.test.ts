import assert from "node:assert/strict";
import test from "node:test";
import { leagueAccentColor, leagueShortLabel } from "./league-colors";

test("league switcher colors are stable per series", () => {
  assert.equal(leagueAccentColor({ code: "F1" }), "#E10600");
  assert.equal(leagueAccentColor({ code: "FRL-F3" }), "#00A19B");
  assert.equal(leagueAccentColor({ code: "f6" }), "#EC4899");
});

test("a stored league color always wins", () => {
  assert.equal(leagueAccentColor({ code: "F1", color: "#123456" }), "#123456");
  assert.equal(leagueAccentColor({ code: "F1", color: "red" }), "#E10600");
});

test("unknown codes fall back by position", () => {
  assert.equal(leagueAccentColor({ code: "GT3" }, 1), "#1E88E5");
});

test("short labels keep the series", () => {
  assert.equal(leagueShortLabel("FRL F2"), "F2");
  assert.equal(leagueShortLabel("GT3"), "GT3");
});
