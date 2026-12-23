import assert from "node:assert/strict";
import test from "node:test";
import { ResultSession } from "@/domain";
import {
  aggregateGlobalContributions,
  applyGlobalJokers,
  countedLeagueCount,
  globalWeekendBlockReason,
  isGlobalWeekendComplete,
  rankGlobalStandings,
} from "./team-principal-policy";

const completeWeekend = {
  activeLeagueIds: [1, 2],
  requiredSessions: [ResultSession.Race],
  publishedSessionKeys: new Set([
    `1:${ResultSession.Race}`,
    `2:${ResultSession.Race}`,
  ]),
  unmappedTeamIds: [] as number[],
};

test("global weekend requires at least one active league", () => {
  assert.equal(
    globalWeekendBlockReason({
      ...completeWeekend,
      activeLeagueIds: [],
    }),
    "NO_ACTIVE_LEAGUES",
  );
});

test("one published league result already counts live", () => {
  const partial = {
    ...completeWeekend,
    publishedSessionKeys: new Set([`1:${ResultSession.Race}`]),
  };
  assert.equal(globalWeekendBlockReason(partial), null);
  assert.equal(isGlobalWeekendComplete(partial), false);
  assert.equal(countedLeagueCount(partial), 1);
});

test("qualifying alone gives nothing to count yet", () => {
  assert.equal(
    globalWeekendBlockReason({
      ...completeWeekend,
      publishedSessionKeys: new Set([`1:${ResultSession.Qualifying}`]),
    }),
    "RESULTS_INCOMPLETE",
  );
});

test("sprint weekends are complete only with sprint and race per league", () => {
  const sprintWeekend = {
    ...completeWeekend,
    requiredSessions: [ResultSession.Sprint, ResultSession.Race],
  };
  assert.equal(globalWeekendBlockReason(sprintWeekend), null);
  assert.equal(isGlobalWeekendComplete(sprintWeekend), false);
});

test("teams without stable organizations block aggregation", () => {
  assert.equal(
    globalWeekendBlockReason({
      ...completeWeekend,
      unmappedTeamIds: [42],
    }),
    "TEAM_ORGANIZATION_MISSING",
  );
});

test("complete league results finalize safely", () => {
  assert.equal(globalWeekendBlockReason(completeWeekend), null);
  assert.equal(isGlobalWeekendComplete(completeWeekend), true);
  assert.equal(countedLeagueCount(completeWeekend), 2);
});

test("organization points aggregate across leagues", () => {
  assert.deepEqual(
    aggregateGlobalContributions([
      {
        organizationId: 10,
        leagueId: 1,
        session: ResultSession.Race,
        points: 25,
      },
      {
        organizationId: 10,
        leagueId: 2,
        session: ResultSession.Race,
        points: 18,
      },
    ]),
    [
      {
        organizationId: 10,
        leagueId: 1,
        racePoints: 25,
        sprintPoints: 0,
        points: 25,
      },
      {
        organizationId: 10,
        leagueId: 2,
        racePoints: 18,
        sprintPoints: 0,
        points: 18,
      },
    ],
  );
});

test("sprint and race points remain separately auditable", () => {
  assert.deepEqual(
    aggregateGlobalContributions([
      {
        organizationId: 10,
        leagueId: 1,
        session: ResultSession.Sprint,
        points: 8,
      },
      {
        organizationId: 10,
        leagueId: 1,
        session: ResultSession.Race,
        points: 25,
      },
    ])[0],
    {
      organizationId: 10,
      leagueId: 1,
      racePoints: 25,
      sprintPoints: 8,
      points: 33,
    },
  );
});

test("standings rank deterministically by points and race points", () => {
  const standings = rankGlobalStandings([
    {
      organizationId: 2,
      organizationName: "Beta",
      racePoints: 30,
      sprintPoints: 5,
      points: 35,
      leagueIds: new Set([1]),
      raceIds: new Set([1]),
    },
    {
      organizationId: 1,
      organizationName: "Alpha",
      racePoints: 35,
      sprintPoints: 0,
      points: 35,
      leagueIds: new Set([1]),
      raceIds: new Set([1]),
    },
  ]);
  assert.deepEqual(
    standings.map(({ organizationId, position }) => ({
      organizationId,
      position,
    })),
    [
      { organizationId: 1, position: 1 },
      { organizationId: 2, position: 2 },
    ],
  );
});

test("joker doubles a team's main-race points of that weekend only", () => {
  const rows = [
    { raceId: 1, organizationId: 7, racePoints: 50, sprintPoints: 8, points: 58 },
    { raceId: 2, organizationId: 7, racePoints: 40, sprintPoints: 0, points: 40 },
    { raceId: 1, organizationId: 8, racePoints: 30, sprintPoints: 0, points: 30 },
  ];
  const result = applyGlobalJokers(rows, [{ raceId: 1, organizationId: 7 }]);
  assert.deepEqual(result.map((row) => row.points), [108, 40, 30]);
  assert.equal(result[0].racePoints, 100);
  assert.equal(result[0].sprintPoints, 8);
  assert.equal(rows[0].points, 58);
});
