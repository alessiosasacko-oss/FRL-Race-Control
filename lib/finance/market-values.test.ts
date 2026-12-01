import assert from "node:assert/strict";
import test from "node:test";
import { checkLeagueMarketValues, formatMarketRange, formatMarketValue, isWithinRange, parseMillions, toMillionsInput } from "./market-values";

const M = (value: number) => BigInt(Math.round(value * 1_000_000));

test("millions are parsed exactly, with comma or dot", () => {
  assert.equal(parseMillions("8"), M(8));
  assert.equal(parseMillions("9,5"), M(9.5));
  assert.equal(parseMillions(" 10.25 Mio. € "), M(10.25));
  assert.equal(parseMillions("0,001"), BigInt(1_000));
  assert.equal(parseMillions(""), null);
  assert.equal(parseMillions("-3"), "invalid");
  assert.equal(parseMillions("acht"), "invalid");
  assert.equal(parseMillions("99999999"), "invalid");
});

test("euro values are shown in millions without trailing zeros", () => {
  assert.equal(toMillionsInput(M(12)), "12");
  assert.equal(toMillionsInput(M(9.5)), "9,5");
  assert.equal(toMillionsInput("10250000"), "10,25");
  assert.equal(toMillionsInput(null), "");
  assert.equal(formatMarketValue(M(8)), "8 Mio. €");
  assert.equal(formatMarketRange(M(8), M(12)), "8–12 Mio. €");
  assert.equal(formatMarketRange(null, null), "keine Spanne");
});

test("range check includes both limits", () => {
  assert.equal(isWithinRange(M(8), M(8), M(12)), true);
  assert.equal(isWithinRange(M(12), M(8), M(12)), true);
  assert.equal(isWithinRange(M(12.1), M(8), M(12)), false);
  assert.equal(isWithinRange(M(50), null, null), true);
});

test("league form: values inside the range are saved, empty means no value", () => {
  const result = checkLeagueMarketValues("8", "12", [
    { driverId: 1, name: "Leclerc", value: "12" },
    { driverId: 2, name: "Hamilton", value: "9,5" },
    { driverId: 3, name: "Rookie", value: "" },
  ]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.minEuro, M(8));
    assert.deepEqual(result.values.map((value) => value.valueEuro), [M(12), M(9.5), null]);
  }
});

test("league form names the drivers outside the range and rejects a reversed range", () => {
  const outside = checkLeagueMarketValues("8", "12", [{ driverId: 1, name: "Leclerc", value: "13" }, { driverId: 2, name: "Hamilton", value: "7" }]);
  assert.equal(outside.ok, false);
  if (!outside.ok) assert.match(outside.message, /Leclerc, Hamilton/);
  assert.equal(checkLeagueMarketValues("12", "8", []).ok, false);
  assert.equal(checkLeagueMarketValues("8", "12", [{ driverId: 1, name: "X", value: "zehn" }]).ok, false);
});
