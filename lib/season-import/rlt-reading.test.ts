import assert from "node:assert/strict";
import { test } from "node:test";
import { displayName, driverKey, parseClock, parseRltReading, teamKey } from "./rlt-reading";

test("times and names", () => {
  assert.equal(parseClock("49:04.773"), 2_944_773);
  assert.equal(parseClock("1:12.420"), 72_420);
  assert.equal(parseClock("+0.443"), 443);
  assert.equal(parseClock("1:05:12.300"), 3_912_300);
  assert.equal(displayName("Karl-Heinz SPORTACUS"), "Karl-Heinz Sportacus");
  assert.equal(displayName("Baran VAN ZANTVOORT"), "Baran Van Zantvoort");
  assert.equal(driverKey("Fatih Sultan Mehmet F2"), driverKey("Fatih Sultan MEHMET"));
  assert.equal(driverKey("Joel Schwarzvogel F2 TC"), "joel schwarzvogel");
  assert.equal(teamKey("LEGO RACING BULLS"), "racing bulls");
  assert.equal(teamKey("Nintendo Red Bull Racing"), "red bull");
  assert.equal(teamKey("Audi Lufthansa F1 Team"), "audi");
});

test("race rows with gaps, laps behind, DNF and penalties", () => {
  const reading = parseRltReading({ kind: "race", rows: [
    { position: "1", driver: "Fatih Sultan MEHMET", team: "AMD MERCEDES F1 TEAM", time: "15:30.160", best: "1:41.763", points: "+12", laps: "9", grid: "3" },
    { position: "4", driver: "Thomas TOM", team: "AMD Mercedes", time: "+11.609", penalty: "+3 SEC", best: "1:41.975", grid: "2" },
    { position: "12", driver: "Steffen TIGGES", team: "Red Bull", time: "DNF", best: "1:41.915", laps: "8", grid: "5" },
    { position: "15", driver: "Levi KARSTEN", team: "Alpine", time: "+1 LAP" },
  ] }, "race")!;
  assert.equal(reading.rows[0].timeMs, 930_160);
  assert.equal(reading.rows[0].grid, 3);
  assert.equal(reading.rows[1].gapMs, 11_609);
  assert.equal(reading.rows[1].penaltySeconds, 3);
  assert.equal(reading.rows[2].status, "DNF");
  assert.equal(reading.rows[3].lapsBehind, 1);
  assert.equal(parseRltReading({ kind: "other", rows: [] }, "race"), null);
});
