import assert from "node:assert/strict";
import test from "node:test";
import { leagueAccentColor, leagueShortLabel } from "./league-colors";

test("FRL series colors are fixed per league", () => {
  assert.equal(leagueAccentColor({ code: "F1" }), "#00DDFF");
  assert.equal(leagueAccentColor({ code: "FRL-F2" }), "#FF9C00");
  assert.equal(leagueAccentColor({ code: "FRL-F3" }), "#0FFF00");
  assert.equal(leagueAccentColor({ code: "F4" }), "#FFCC00");
  assert.equal(leagueAccentColor({ code: "F5" }), "#FF2222");
  assert.equal(leagueAccentColor({ code: "f6" }), "#FF00FF");
});

test("series colors win over a stored color; other leagues use the stored color", () => {
  assert.equal(leagueAccentColor({ code: "F1", color: "#123456" }), "#00DDFF");
  assert.equal(leagueAccentColor({ code: "GT3", color: "#123456" }), "#123456");
  assert.equal(leagueAccentColor({ code: "GT3", color: "red" }), "#00DDFF");
});

test("unknown codes fall back by position", () => {
  assert.equal(leagueAccentColor({ code: "GT3" }, 1), "#FF9C00");
});

test("short labels keep the series", () => {
  assert.equal(leagueShortLabel("FRL F2"), "F2");
  assert.equal(leagueShortLabel("GT3"), "GT3");
});
