import assert from "node:assert/strict";
import test from "node:test";
import { describeSponsorTarget, parseSponsorTarget, serializeSponsorTarget, sponsorTargetProgress, type TargetSeason } from "./sponsor-targets";

const target = (value: object) => parseSponsorTarget({ budgetEuro: "100000000", penaltyEuro: "30000000", text: "", ...value })!;

const season: TargetSeason = {
  raceResults: [
    { raceId: 1, leagueId: 1, session: "RACE", driverId: 1, organizationId: 5, finalPosition: 1, startingPosition: 12 },
    { raceId: 1, leagueId: 1, session: "RACE", driverId: 2, organizationId: 5, finalPosition: 2, startingPosition: 3 },
    { raceId: 1, leagueId: 1, session: "SPRINT", driverId: 1, organizationId: 5, finalPosition: 1, startingPosition: 1 },
    { raceId: 2, leagueId: 2, session: "RACE", driverId: 3, organizationId: 5, finalPosition: 3, startingPosition: null },
  ],
  driverStandings: [{ leagueId: 1, position: 1, organizationId: 5 }],
  teamStandings: [{ leagueId: 1, organizationId: 5, position: 2, points: 120 }, { leagueId: 2, organizationId: 5, position: 5, points: 40 }],
  globalStandings: [{ organizationId: 5, position: 3, points: 900 }, { organizationId: 6, position: 4, points: 800 }],
  sponsorTeams: new Map([["schnitzery", 6]]),
  finished: false,
};

test("parse and serialize keep the target", () => {
  const parsed = target({ kind: "TCWM_POSITION", position: 4, text: "Top 4 TCWM" });
  assert.equal(parsed.budgetEuro, BigInt(100_000_000));
  assert.deepEqual(parseSponsorTarget(serializeSponsorTarget(parsed)), parsed);
  assert.equal(parseSponsorTarget({ kind: "NOPE" }), null);
  assert.equal(describeSponsorTarget(target({ kind: "TOP_FINISHES", count: 70, position: 3 })), "70 Podien insgesamt");
});

test("TCWM position: on track or how many places are missing", () => {
  assert.equal(sponsorTargetProgress(target({ kind: "TCWM_POSITION", position: 4 }), 5, season).status, "on-track");
  const behind = sponsorTargetProgress(target({ kind: "TCWM_POSITION", position: 2 }), 5, season);
  assert.equal(behind.status, "off-track");
  assert.match(behind.text, /1 Platz zu weit hinten/);
  assert.equal(sponsorTargetProgress(target({ kind: "TCWM_POSITION", position: 2 }), 5, { ...season, finished: true }).status, "missed");
});

test("counts: podiums (main race only), double wins, win from behind", () => {
  const podiums = sponsorTargetProgress(target({ kind: "TOP_FINISHES", count: 70, position: 3 }), 5, season);
  assert.match(podiums.text, /3 \/ 70 Podien – fehlen noch 67/);
  assert.equal(sponsorTargetProgress(target({ kind: "DOUBLE_WINS", count: 1 }), 5, season).status, "reached");
  assert.equal(sponsorTargetProgress(target({ kind: "WIN_FROM_BEHIND", count: 1, position: 10 }), 5, season).status, "reached");
  assert.equal(sponsorTargetProgress(target({ kind: "TCWM_POINTS", count: 1000 }), 5, season).text, "900 / 1000 TCWM-Punkte – fehlen noch 100");
});

test("rival, every-league and manual targets", () => {
  assert.equal(sponsorTargetProgress(target({ kind: "TCWM_AHEAD_OF", rival: "Schnitzery" }), 5, season).status, "on-track");
  assert.equal(sponsorTargetProgress(target({ kind: "TCWM_AHEAD_OF", rival: "Unbekannt" }), 5, season).status, "manual");
  assert.equal(sponsorTargetProgress(target({ kind: "KWM_TOP_EVERY", position: 4 }), 5, season).status, "off-track");
  assert.equal(sponsorTargetProgress(target({ kind: "KWM_POINTS_EVERY", count: 50 }), 5, season).status, "open");
  assert.equal(sponsorTargetProgress(target({ kind: "MANUAL" }), 5, season).status, "manual");
  assert.equal(sponsorTargetProgress(target({ kind: "MANUAL", manual: "reached" }), 5, season).status, "reached");
  const losses = sponsorTargetProgress(target({ kind: "NO_SPONSOR_LOSSES" }), 5, season, [target({ kind: "TCWM_POSITION", position: 2 })]);
  assert.equal(losses.status, "off-track");
});
