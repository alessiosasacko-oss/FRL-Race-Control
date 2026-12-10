import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isoFromCountryName, readRltDatabase, rltArchiveDrafts, RltFormatError } from "./rlt-import";
import { validateArchiveRows } from "./rows";

const require = createRequire(import.meta.url);
type Db = { exec(sql: string): void; close(): void };
let DatabaseSync: (new (file: string) => Db) | null = null;
try {
  DatabaseSync = (require("node:sqlite") as { DatabaseSync: new (file: string) => Db }).DatabaseSync;
} catch {
  DatabaseSync = null;
}

/** A small league in the RLT layout: round 2 is dated before round 1, round 3 has a sprint, round 4 is not raced yet. */
function rltFile(): Uint8Array {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rlt-")), "F1S7_1.db");
  const db = new DatabaseSync!(file);
  db.exec(`
    CREATE TABLE "LeagueSettings" ("Id" INTEGER PRIMARY KEY, "Name" TEXT, "Type" TEXT, "Value" TEXT);
    INSERT INTO "LeagueSettings" ("Name", "Type", "Value") VALUES ('LeagueName', 'String', 'F1 S7');
    CREATE TABLE "Seasons" ("Id" INTEGER PRIMARY KEY, "ChampionshipId" INTEGER, "Name" TEXT, "FullName" TEXT, "UserStandingsCorrectionsRaw" TEXT, "DriverPointsSpecialRaw" TEXT);
    INSERT INTO "Seasons" VALUES (1, 1, 'Season 7', NULL, NULL, NULL);
    CREATE TABLE "Nationalities" ("Id" INTEGER PRIMARY KEY, "Name" TEXT, "Code" TEXT);
    INSERT INTO "Nationalities" VALUES (83, 'Germany', 'GER'), (14, 'Austria', 'AUT'), (228, 'United Kingdom', 'UKM');
    CREATE TABLE "Drivers" ("Id" INTEGER PRIMARY KEY, "Name" TEXT, "InGameName" TEXT, "NationId" INTEGER);
    INSERT INTO "Drivers" VALUES (1, '[HLR] Lenny', '[HLR] Lennart', 83), (2, 'FST_Jerome', NULL, 14), (3, 'Ka-Cheng999', NULL, 228);
    CREATE TABLE "Teams" ("Id" INTEGER PRIMARY KEY, "Name" TEXT);
    INSERT INTO "Teams" VALUES (7, 'McLaren'), (5, 'Ferrari');
    CREATE TABLE "Tracks" ("Id" INTEGER PRIMARY KEY, "CircuitName" TEXT);
    INSERT INTO "Tracks" VALUES (1, 'Melbourne'), (2, 'Silverstone'), (3, 'Losail'), (4, 'Montreal');
    CREATE TABLE "Events" ("Id" INTEGER PRIMARY KEY, "SeasonId" INTEGER, "Date" TEXT, "TrackId" INTEGER, "Name" TEXT, "FullName" TEXT);
    INSERT INTO "Events" VALUES (10, 1, '2026-10-13 18:00:00', 2, NULL, NULL), (11, 1, '2026-10-06 18:00:00', 1, NULL, NULL), (12, 1, '2026-10-20 18:00:00', 3, NULL, NULL), (13, 1, '2026-10-27 18:00:00', 4, NULL, NULL);
    CREATE TABLE "PointActions" ("Id" INTEGER PRIMARY KEY, "ActionType" INTEGER, "DriverPointsRaw" INTEGER, "SessionType" INTEGER, "RaceType" INTEGER, "ChampionshipId" INTEGER, "ClassUniqueName" TEXT);
    INSERT INTO "PointActions" ("ActionType", "DriverPointsRaw", "SessionType", "RaceType", "ChampionshipId") VALUES (0, 250, 0, NULL, 1), (1, 180, 0, NULL, 1), (2, 150, 0, NULL, 1),
      (0, 300, 0, 1, 1), (1, 240, 0, 1, 1), (2, 200, 0, 1, 1), (0, 120, 0, 2, 1), (1, 100, 0, 2, 1), (2, 80, 0, 2, 1);
    CREATE TABLE "SessionResults" ("Id" INTEGER PRIMARY KEY, "EventId" INTEGER, "SessionType" INTEGER, "RaceType" INTEGER, "SessionPosition" INTEGER, "IsSkip" INTEGER, "TrackId" INTEGER, "TrackNameOrigin" TEXT, "FastestLapDriverId" INTEGER);
    INSERT INTO "SessionResults" VALUES
      (1, 11, 1, 0, 0, 0, NULL, NULL, NULL), (2, 11, 0, 1, 1, 0, NULL, NULL, 3),
      (3, 10, 0, 1, 1, 0, NULL, NULL, NULL),
      (4, 12, 1, 0, 0, 0, NULL, NULL, NULL), (5, 12, 0, 2, 1, 0, NULL, NULL, NULL), (6, 12, 1, 0, 2, 0, NULL, NULL, NULL), (7, 12, 0, 1, 3, 0, NULL, NULL, NULL),
      (8, 13, 0, 1, 1, 0, NULL, NULL, NULL),
      (9, NULL, 0, 0, 0, 0, NULL, NULL, NULL);
    CREATE TABLE "DriverSessions" ("Id" INTEGER PRIMARY KEY, "SessionResultId" INTEGER, "DriverId" INTEGER, "DriverName" TEXT, "DriverNameIngame" TEXT, "TeamId" INTEGER, "TeamName" TEXT, "Position" INTEGER, "ClassificationPosition" INTEGER, "Status" INTEGER, "FastestLapTimeInt" INTEGER);
    INSERT INTO "DriverSessions" ("SessionResultId", "DriverId", "DriverName", "TeamId", "TeamName", "Position", "ClassificationPosition", "Status", "FastestLapTimeInt") VALUES
      (1, 2, 'FST_Jerome', 5, 'Ferrari', 1, 0, 0, 0), (1, 1, '[HLR] Lenny', 7, 'McLaren', 2, 0, 0, 0),
      (2, 3, 'Ka-Cheng999', 5, 'Ferrari', 1, 1, 0, 80000), (2, 1, '[HLR] Lenny', 7, 'McLaren', 2, 0, 0, 79000), (2, 2, 'FST_Jerome', 5, 'Ferrari', 3, -1, 2, 81000), (2, NULL, '', NULL, '', 4, 0, 0, 0),
      (3, 1, '[HLR] Lenny', 7, 'McLaren', 1, 1, 0, 90000), (3, 2, 'FST_Jerome', 5, 'Ferrari', 2, -1, 2, 89000), (3, 3, 'Ka-Cheng999', 5, 'Ferrari', 3, 2, 3, 91000),
      (4, 1, '[HLR] Lenny', 7, 'McLaren', 1, 0, 0, 0),
      (5, 2, 'FST_Jerome', 5, 'Ferrari', 1, 1, 0, 0), (5, 1, '[HLR] Lenny', 7, 'McLaren', 2, 2, 0, 0),
      (6, 2, 'FST_Jerome', 5, 'Ferrari', 1, 0, 0, 0),
      (7, 1, '[HLR] Lenny', 7, 'McLaren', 1, 1, 0, 85000), (7, 3, 'Ka-Cheng999', 5, 'Ferrari', 2, 2, 5, 86000);
  `);
  db.close();
  return new Uint8Array(fs.readFileSync(file));
}

test("RLT season → rounds in date order with points, sprint, pole, fastest lap and nations", { skip: !DatabaseSync }, () => {
  const [season] = readRltDatabase(rltFile());
  assert.equal(season.name, "Season 7");
  assert.equal(season.seasonNumber, 7);
  assert.equal(season.league, "F1");
  assert.equal(season.openRounds, 1);
  assert.deepEqual(season.rounds.map((round) => [round.round, round.race, round.sprint]), [[1, "Melbourne Grand Prix", false], [2, "Silverstone Grand Prix", false], [3, "Losail Grand Prix", true]]);

  const melbourne = season.rounds[0].results;
  // Empty grid slot left out; RLT's unreliable ClassificationPosition is ignored, the finishing order counts.
  assert.deepEqual(melbourne.map((result) => [result.driver, result.position, result.status, result.points]), [["Ka-Cheng999", 1, "FIN", 30], ["[HLR] Lenny", 2, "FIN", 24], ["FST_Jerome", null, "DNF", 0]]);
  assert.equal(melbourne.find((result) => result.pole)?.driver, "FST_Jerome");
  assert.equal(melbourne.find((result) => result.fastestLap)?.driver, "Ka-Cheng999");
  assert.deepEqual(melbourne.map((result) => result.countryCode), ["GB", "DE", "AT"]);

  // DNF ahead of a finisher: the finisher moves up (P2, not P3); fastest lap from the quickest lap.
  const silverstone = season.rounds[1].results;
  assert.deepEqual(silverstone.map((result) => [result.driver, result.position]), [["[HLR] Lenny", 1], ["FST_Jerome", null], ["Ka-Cheng999", 2]]);
  assert.equal(silverstone.find((result) => result.fastestLap)?.driver, "FST_Jerome");
  assert.equal(silverstone.some((result) => result.pole), false);

  // Sprint points join the race row; pole from the qualifying right before the race; sprint-only driver kept as DNS.
  const losail = season.rounds[2].results;
  assert.deepEqual(losail.map((result) => [result.driver, result.position, result.points, result.sprintPoints, result.pole]), [
    ["[HLR] Lenny", 1, 30, 10, false], ["Ka-Cheng999", null, 0, 0, false], ["FST_Jerome", null, 0, 12, false],
  ]);
  assert.equal(losail[2].status, "DNS");
  assert.ok(season.warnings.some((warning) => warning.includes("Unbekannter Status (5)") || warning.includes("(5)")));

  const { rows, countries } = rltArchiveDrafts(season, { season: "Saison 7", league: "F1" });
  const checked = validateArchiveRows(rows);
  assert.deepEqual(checked.errors, []);
  assert.equal(checked.races.length, 3);
  assert.equal(rows.find((row) => row.round === "3" && row.driver === "[HLR] Lenny")?.points, "40");
  assert.equal(countries["FST_Jerome"], "AT");
});

test("pole comes from the last qualifying before the race", { skip: !DatabaseSync }, () => {
  const [season] = readRltDatabase(rltFile());
  // Losail: qualifying (pos 0) P1 Lenny, sprint, qualifying (pos 2) P1 Jerome → Jerome's pole, but he only drove the sprint.
  assert.equal(season.rounds[2].results.find((result) => result.driver === "FST_Jerome")?.pole, false);
  assert.equal(season.rounds[2].results.some((result) => result.pole), false);
});

test("not an RLT file / country names", () => {
  assert.throws(() => readRltDatabase(new TextEncoder().encode("x".repeat(200))), RltFormatError);
  assert.equal(isoFromCountryName("Germany"), "DE");
  assert.equal(isoFromCountryName("United Kingdom"), "GB");
  assert.equal(isoFromCountryName("France"), "FR");
  assert.equal(isoFromCountryName("Turkey"), "TR");
  assert.equal(isoFromCountryName("United States Of America"), "US");
  assert.equal(isoFromCountryName("Atlantis"), null);
});
