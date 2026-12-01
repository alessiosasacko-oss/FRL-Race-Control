import assert from "node:assert/strict";
import test from "node:test";
import { sponsorAssignSchema, sponsorSchema, teamTransferSchema } from "./schemas";
import {
  describeSponsorCondition,
  parseSponsorConditions,
  planSponsorPayouts,
  serializeSponsorConditions,
  type SponsorPlanInput,
} from "./sponsors";

const FERRARI = 1;
const MCLAREN = 2;
const F1 = 10;
const F2 = 20;

function input(overrides: Partial<SponsorPlanInput> = {}): SponsorPlanInput {
  return {
    contracts: [{
      id: 7,
      sponsorName: "Shell",
      organizationId: FERRARI,
      conditions: parseSponsorConditions([
        { id: "base", kind: "BASE", amountEuro: "5000000" },
        { id: "win", kind: "RACE_FINISH", amountEuro: "1000000", maxPosition: 1 },
        { id: "pod", kind: "RACE_FINISH", amountEuro: "250000", maxPosition: 3, leagueId: F1 },
        { id: "pole", kind: "POLE", amountEuro: "100000" },
        { id: "wm", kind: "DRIVER_CHAMPIONSHIP", amountEuro: "3000000", maxPosition: 1 },
        { id: "team", kind: "TEAM_CHAMPIONSHIP", amountEuro: "2000000", maxPosition: 3 },
        { id: "tcwm", kind: "GLOBAL_TEAM_CHAMPIONSHIP", amountEuro: "4000000", maxPosition: 3 },
      ]),
    }],
    raceResults: [
      { raceId: 100, raceLabel: "Runde 1", leagueId: F1, session: "RACE", driverId: 1, driverName: "Leclerc", organizationId: FERRARI, teamId: 11, finalPosition: 1, fastestLap: false, polePosition: false },
      { raceId: 100, raceLabel: "Runde 1", leagueId: F1, session: "RACE", driverId: 2, driverName: "Hamilton", organizationId: FERRARI, teamId: 11, finalPosition: 3, fastestLap: true, polePosition: false },
      { raceId: 100, raceLabel: "Runde 1", leagueId: F1, session: "RACE", driverId: 3, driverName: "Norris", organizationId: MCLAREN, teamId: 12, finalPosition: 2, fastestLap: false, polePosition: false },
      { raceId: 101, raceLabel: "Runde 1", leagueId: F2, session: "RACE", driverId: 4, driverName: "Bearman", organizationId: FERRARI, teamId: 21, finalPosition: 2, fastestLap: false, polePosition: false },
      { raceId: 100, raceLabel: "Runde 1", leagueId: F1, session: "QUALIFYING", driverId: 1, driverName: "Leclerc", organizationId: FERRARI, teamId: 11, finalPosition: 1, fastestLap: false, polePosition: true },
    ],
    driverStandings: [
      { leagueId: F1, driverId: 1, driverName: "Leclerc", position: 1, organizationId: FERRARI, teamId: 11 },
      { leagueId: F2, driverId: 4, driverName: "Bearman", position: 2, organizationId: FERRARI, teamId: 21 },
    ],
    teamStandings: [
      { leagueId: F1, organizationId: FERRARI, teamId: 11, position: 2 },
      { leagueId: F2, organizationId: FERRARI, teamId: 21, position: 5 },
    ],
    globalStandings: [{ organizationId: FERRARI, position: 1 }, { organizationId: MCLAREN, position: 2 }],
    leagueCodes: new Map([[F1, "F1"], [F2, "F2"]]),
    includeSeasonEnd: false,
    ...overrides,
  };
}

test("race conditions pay per driver and race, podium only in its league", () => {
  const keys = planSponsorPayouts(input()).map((payout) => payout.key).sort();
  assert.deepEqual(keys, [
    "sponsor:c7:kbase:season",
    "sponsor:c7:kpod:race100:d1",
    "sponsor:c7:kpod:race100:d2",
    "sponsor:c7:kpole:race100:d1",
    "sponsor:c7:kwin:race100:d1",
  ]);
});

test("other teams' results never pay this team's sponsor", () => {
  const payouts = planSponsorPayouts(input());
  assert.ok(payouts.every((payout) => payout.organizationId === FERRARI));
  assert.ok(!payouts.some((payout) => payout.driverId === 3));
});

test("season-end conditions are only paid when the season is closed", () => {
  const closed = planSponsorPayouts(input({ includeSeasonEnd: true })).filter((payout) => payout.seasonEnd);
  assert.deepEqual(closed.map((payout) => payout.key).sort(), [
    "sponsor:c7:ktcwm:global",
    "sponsor:c7:kteam:league10",
    "sponsor:c7:kwm:league10:d1",
  ]);
  assert.equal(closed.reduce((sum, payout) => sum + payout.amountEuro, BigInt(0)), BigInt(9_000_000));
});

test("zero-euro conditions are skipped", () => {
  const plan = planSponsorPayouts(input({ contracts: [{ id: 1, sponsorName: "X", organizationId: FERRARI, conditions: parseSponsorConditions([{ id: "a", kind: "BASE", amountEuro: "0" }]) }] }));
  assert.equal(plan.length, 0);
});

test("stored conditions survive a round trip and junk is dropped", () => {
  const parsed = parseSponsorConditions([
    { id: "a", kind: "RACE_FINISH", amountEuro: "100", maxPosition: 3, leagueId: 20 },
    { id: "b", kind: "BASE", amountEuro: "5", maxPosition: 4, leagueId: 20 },
    { id: "c", kind: "NOPE", amountEuro: "5" },
    { id: "d", kind: "POLE", amountEuro: "-5" },
    { id: "a", kind: "POLE", amountEuro: "1" },
  ]);
  assert.deepEqual(parsed.map((condition) => condition.id), ["a", "b", "ax"]);
  assert.equal(parsed[1]?.maxPosition, null);
  assert.equal(parsed[1]?.leagueId, null);
  assert.deepEqual(parseSponsorConditions(serializeSponsorConditions(parsed)), parsed);
});

test("conditions read like the league rules", () => {
  const codes = new Map([[F1, "F1"]]);
  const [win, podium, wm, tcwm] = parseSponsorConditions([
    { id: "a", kind: "RACE_FINISH", amountEuro: "1", maxPosition: 1 },
    { id: "b", kind: "RACE_FINISH", amountEuro: "1", maxPosition: 3, leagueId: F1 },
    { id: "c", kind: "DRIVER_CHAMPIONSHIP", amountEuro: "1", maxPosition: 1 },
    { id: "d", kind: "GLOBAL_TEAM_CHAMPIONSHIP", amountEuro: "1", maxPosition: 3 },
  ]);
  assert.equal(describeSponsorCondition(win!, codes), "Rennsieg");
  assert.equal(describeSponsorCondition(podium!, codes), "Podium · F1");
  assert.equal(describeSponsorCondition(wm!, codes), "Fahrer-WM P1");
  assert.equal(describeSponsorCondition(tcwm!, codes), "TCWM P3");
  const [kwm] = parseSponsorConditions([{ id: "e", kind: "TEAM_CHAMPIONSHIP", amountEuro: "30000000", maxPosition: 2 }]);
  assert.equal(describeSponsorCondition(kwm!, codes), "KWM P2");
});

test("transfer form: release fee needs a receiving team, teams must differ", () => {
  const base = { leagueId: "1", seasonId: "1", kind: "PURCHASE", payerOrganizationId: "3", receiverOrganizationId: "", driverId: "", amountEuro: "2500000", note: "" };
  const purchase = teamTransferSchema.parse(base);
  assert.equal(purchase.receiverOrganizationId, null);
  assert.equal(purchase.driverId, null);
  assert.equal(teamTransferSchema.safeParse({ ...base, kind: "RELEASE_FEE" }).success, false);
  assert.equal(teamTransferSchema.safeParse({ ...base, kind: "RELEASE_FEE", receiverOrganizationId: "4" }).success, true);
  assert.equal(teamTransferSchema.safeParse({ ...base, receiverOrganizationId: "3" }).success, false);
  assert.equal(teamTransferSchema.safeParse({ ...base, amountEuro: "0" }).success, false);
});

test("sponsor form needs a name and at least one goal, but no team", () => {
  const parsed = sponsorSchema.parse({
    sponsorId: "", name: " META ", tier: "MAIN", notes: "",
    goals: [
      { id: "abc", kind: "TEAM_CHAMPIONSHIP", amountMillions: "30", maxPosition: "2", leagueId: "" },
      { id: "def", kind: "BASE", amountMillions: "2,5", maxPosition: "", leagueId: "" },
    ],
  });
  assert.equal(parsed.sponsorId, null);
  assert.equal(parsed.name, "META");
  assert.equal(parsed.notes, null);
  assert.deepEqual(parsed.goals.map((goal) => [goal.kind, goal.maxPosition]), [["TEAM_CHAMPIONSHIP", 2], ["BASE", null]]);
  assert.equal(sponsorSchema.safeParse({ ...parsed, sponsorId: "", notes: "", goals: [] }).success, false);
  assert.equal(sponsorSchema.safeParse({ ...parsed, sponsorId: "", notes: "", name: "M" }).success, false);
});

test("assigning a team is optional – empty frees the sponsor", () => {
  assert.equal(sponsorAssignSchema.parse({ sponsorId: "1", seasonId: "8", organizationId: "3" }).organizationId, 3);
  assert.equal(sponsorAssignSchema.parse({ sponsorId: "1", seasonId: "8", organizationId: "" }).organizationId, null);
});
