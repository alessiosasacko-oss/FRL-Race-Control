import assert from "node:assert/strict";
import test from "node:test";
import { QualifyingFormat, ResultSession, ResultStatus } from "@/domain";
import {
  buildScreenshotDraft,
  matchScreenshotDriver,
  matchScreenshotTeam,
  mergeScreenshotRows,
  parseScreenshotReading,
  screenshotGap,
  type ScreenshotRow,
} from "./screenshot-format";

const drivers = [
  { id: 1, name: "Max Verstappen", number: 1, discordName: "maxv33", teamId: 10 },
  { id: 2, name: "Lando Norris", number: 4, discordName: null, teamId: 11 },
  { id: 3, name: "Alex Albon", number: 23, discordName: "albono", teamId: null },
  { id: 4, name: "Alex Albrecht", number: 5, discordName: null, teamId: 12 },
];
const teams = [{ id: 10, name: "Red Bull Racing", shortName: "RBR" }, { id: 11, name: "McLaren", shortName: "MCL" }, { id: 12, name: "Williams", shortName: "WIL" }];
const row = (overrides: Partial<ScreenshotRow>): ScreenshotRow => ({ position: "1", driver: "Max Verstappen", team: "", time: "", gap: "", bestLap: "", q1: "", q2: "", q3: "", uncertain: false, ...overrides });

test("gamertags are matched by name, Discord name, contained text or close spelling", () => {
  assert.equal(matchScreenshotDriver("MAX VERSTAPPEN", drivers)?.id, 1);
  assert.equal(matchScreenshotDriver("maxv33", drivers)?.id, 1);
  assert.equal(matchScreenshotDriver("Lando_Norris_04", drivers)?.id, 2);
  assert.equal(matchScreenshotDriver("Lando Noris", drivers)?.id, 2);
  assert.equal(matchScreenshotDriver("Alex", drivers), null, "ambiguous stays unmatched");
  assert.equal(matchScreenshotDriver("Somebody Else", drivers), null);
  assert.equal(matchScreenshotTeam("mclaren", teams)?.id, 11);
  assert.equal(matchScreenshotTeam("RBR", teams)?.id, 10);
});

test("answers are validated and statuses recognised", () => {
  assert.equal(parseScreenshotReading(null), null);
  const reading = parseScreenshotReading({ kind: "qualifying", rows: [{ position: 1, driver: " Max ", uncertain: false }, { position: "x", driver: "B" }, { driver: "" }] });
  assert.equal(reading?.kind, "qualifying");
  assert.equal(reading?.rows.length, 2);
  assert.equal(reading?.rows[0].position, "1");
  assert.equal(reading?.rows[1].uncertain, true);
  assert.equal(parseScreenshotReading({ kind: "nonsense", rows: [] })?.kind, "race");
});

test("gaps are normalised for the editor", () => {
  assert.equal(screenshotGap("45:12.345", true), "Sieger");
  assert.equal(screenshotGap("+5,123", false), "+5.123");
  assert.equal(screenshotGap("12.5", false), "+12.5");
  assert.equal(screenshotGap("+1 Lap", false), "+1 Runde");
  assert.equal(screenshotGap("2L", false), "+2 Runden");
  assert.equal(screenshotGap("???", false), "");
});

test("split screenshots of one session are merged in position order", () => {
  const merged = mergeScreenshotRows([[row({ position: "11", driver: "K" }), row({ position: "DNF", driver: "Z" })], [row({ position: "1", driver: "A" }), row({ position: "11", driver: "k" })]]);
  assert.deepEqual(merged.rows.map((entry) => entry.driver), ["A", "K", "Z"]);
});

test("a race draft keeps every row, uses the grid and keeps unknown names in the notes", () => {
  const draft = buildScreenshotDraft({
    session: ResultSession.Race,
    rows: [
      row({ position: "1", driver: "maxv33", time: "45:01.200", bestLap: "1:31.002" }),
      row({ position: "2", driver: "Unbekannt99", team: "Williams", gap: "+3,5", bestLap: "bad" }),
      row({ position: "DNF", driver: "Lando Norris", bestLap: "1:33.000" }),
    ],
    drivers,
    teams,
    grid: new Map([[1, 2], [2, 1]]),
  });
  assert.equal(draft.qualifyingFormat, null);
  assert.equal(draft.matched, 2);
  assert.deepEqual(draft.unmatched, ["Unbekannt99"]);
  assert.deepEqual(draft.rows.map((entry) => [entry.driverId, entry.position, entry.status, entry.gapInput, entry.fastestLapInput, entry.startingPosition, entry.representedTeamId]), [
    [1, 1, ResultStatus.Finished, "Sieger", "1:31.002", 2, 10],
    [null, 2, ResultStatus.Finished, "+3.5", "", null, 12],
    [2, 3, ResultStatus.Dnf, "", "1:33.000", 1, 11],
  ]);
  assert.match(draft.rows[1].notes ?? "", /Unbekannt99/);
});

test("qualifying picks the format from the columns and marks drivers without time", () => {
  const short = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ time: "1:29.100" }), row({ position: "2", driver: "Lando Norris", time: "" })], drivers, teams });
  assert.equal(short.warnings.length, 0);
  assert.equal(short.qualifyingFormat, QualifyingFormat.Short);
  assert.equal(short.rows[0].qualifyingTimeInput, "1:29.100");
  assert.equal(short.rows[1].status, ResultStatus.Dnf);
  const full = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ q1: "1:30.0", q2: "1:29.5", q3: "1:29.1" })], drivers, teams });
  assert.equal(full.qualifyingFormat, QualifyingFormat.Full);
  assert.deepEqual([full.rows[0].q1TimeInput, full.rows[0].q2TimeInput, full.rows[0].q3TimeInput], ["1:30.0", "1:29.5", "1:29.1"]);
  const kept = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ time: "1:29.1" })], drivers, teams, qualifyingFormat: QualifyingFormat.Full });
  assert.equal(kept.rows[0].q1TimeInput, "1:29.1");
});

test("the same driver is never used twice", () => {
  const draft = buildScreenshotDraft({ session: ResultSession.Race, rows: [row({}), row({ position: "2", driver: "Max Verstappen" })], drivers, teams });
  assert.deepEqual(draft.rows.map((entry) => entry.driverId), [1, null]);
});

test("unknown gamertags are kept in a note the editor can read back", async () => {
  const { screenshotGamertag, screenshotNote } = await import("./screenshot-format");
  assert.equal(screenshotGamertag(screenshotNote("Ski-Axel3")), "Ski-Axel3");
  assert.equal(screenshotGamertag("Eigene Notiz"), null);
  assert.equal(screenshotGamertag(null), null);
  const draft = buildScreenshotDraft({ session: ResultSession.Race, rows: [row({ driver: "GammelMaster343" })], drivers, teams });
  assert.equal(screenshotGamertag(draft.rows[0].notes), "GammelMaster343");
});

test("a second picture (P15 onwards) is appended to the list, not replacing it", async () => {
  const { appendScreenshotRows, continuesList, screenshotNote } = await import("./screenshot-format");
  assert.equal(continuesList([1, 2, 3]), false);
  assert.equal(continuesList([15, 16, null]), true);
  assert.equal(continuesList([null]), true);
  const existing = [
    { position: 1, driverId: 1, notes: null },
    { position: 2, driverId: null, notes: screenshotNote("Ski-Axel3") },
    { position: 15, driverId: null, notes: screenshotNote("Old15") },
  ];
  const added = [
    { position: 1, driverId: null, notes: screenshotNote("Neu15") },
    { position: 2, driverId: 2, notes: null },
    { position: 3, driverId: null, notes: screenshotNote("ski-axel3") },
  ];
  const merged = appendScreenshotRows(existing, added, [15, 16, null]);
  assert.deepEqual(merged.map((row) => [row.position, row.driverId, row.notes?.slice(12, 20) ?? null]), [
    [1, 1, null],
    [2, null, "Neu15 – "],
    [3, 2, null],
    [4, null, "ski-axel"],
  ]);
});

test("similar drivers are ranked for a gamertag that matched nobody", async () => {
  const { driverSimilarity } = await import("./screenshot-format");
  const ranked = [...drivers].sort((a, b) => driverSimilarity("Albono_99", a) - driverSimilarity("Albono_99", b));
  assert.equal(ranked[0].id, 3);
  assert.equal(driverSimilarity("", drivers[0]), 0);
});

test("the test case: two pictures, gaps instead of times, 0/O mix-up → one clean list", () => {
  const first = [
    row({ position: "1", driver: "Ski-Axel3", time: "1:32.835" }),
    row({ position: "2", driver: "Magic_Mahomes15", time: "1:32.968" }),
    row({ position: "3", driver: "XxLenny0xX", time: "1:33.895" }),
  ];
  const second = [
    row({ position: "3", driver: "XxLennyOxX", gap: "+1.060" }),
    row({ position: "4", driver: "Bela11263", time: "+1.109" }),
  ];
  const merged = mergeScreenshotRows([first, second]);
  assert.deepEqual(merged.rows.map((entry) => entry.driver), ["Ski-Axel3", "Magic_Mahomes15", "XxLenny0xX", "Bela11263"]);
  assert.deepEqual(merged.merged, ["XxLenny0xX = XxLennyOxX"]);
  assert.equal(merged.rows[2].time, "1:33.895", "absolute time wins over the gap");
  assert.equal(merged.rows[2].gap, "+1.060", "both are kept");

  const draft = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: merged.rows, drivers, teams, qualifyingFormat: QualifyingFormat.Short });
  assert.deepEqual(draft.rows.map((entry) => entry.qualifyingTimeInput), ["1:32.835", "1:32.968", "1:33.895", "1:33.944"]);
  assert.equal(draft.warnings.length, 0);
});

test("lap times are never filled with gaps and implausible lists are flagged", () => {
  const noPole = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ position: "5", driver: "A", gap: "+0.545" }), row({ position: "7", driver: "B", time: "+0.718" })], drivers, teams, qualifyingFormat: QualifyingFormat.Short });
  assert.deepEqual(noPole.rows.map((entry) => entry.qualifyingTimeInput), ["", ""]);
  assert.ok(noPole.warnings.some((warning) => /Platz 6 fehlt/.test(warning)));
  assert.ok(noPole.warnings.some((warning) => /Pole-Zeit/.test(warning)));

  const slower = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ position: "1", driver: "A", time: "1:30.000" }), row({ position: "2", driver: "B", time: "1:29.000" }), row({ position: "2", driver: "C", time: "1:31.000" })], drivers, teams, qualifyingFormat: QualifyingFormat.Short });
  assert.ok(slower.warnings.some((warning) => /schneller als A/.test(warning)));
  assert.ok(slower.warnings.some((warning) => /Platz 2 steht mehrfach/.test(warning)));
});

test("race gaps come from the gap column or from total times", () => {
  const draft = buildScreenshotDraft({
    session: ResultSession.Race,
    rows: [row({ position: "1", driver: "A", time: "45:00.000" }), row({ position: "2", driver: "B", time: "45:05.250" }), row({ position: "3", driver: "C", gap: "+1 Lap" })],
    drivers,
    teams,
  });
  assert.deepEqual(draft.rows.map((entry) => entry.gapInput), ["Sieger", "+5.250", "+1 Runde"]);
});

test("the last safety net removes any remaining duplicate", async () => {
  const { dedupeDraftRows, screenshotNote } = await import("./screenshot-format");
  const result = dedupeDraftRows([
    { position: 1, driverId: 1, notes: null },
    { position: 2, driverId: null, notes: screenshotNote("XxLenny0xX") },
    { position: 3, driverId: null, notes: screenshotNote("XxLennyOxX") },
    { position: 4, driverId: 1, notes: null },
  ]);
  assert.deepEqual(result.rows.map((entry) => entry.position), [1, 2]);
  assert.deepEqual(result.removed, ["XxLennyOxX", "Fahrer #1"]);
});

test("a later picture with only gaps uses the pole time already in the draft", () => {
  const draft = buildScreenshotDraft({ session: ResultSession.Qualifying, rows: [row({ position: "15", driver: "Dizzell_", gap: "+1.806" })], drivers, teams, qualifyingFormat: QualifyingFormat.Short, poleTime: "1:32.835" });
  assert.equal(draft.rows[0].qualifyingTimeInput, "1:34.641");
});

test("matches a gamertag through the EA name from the Discord list", () => {
  const drivers = [
    { id: 1, name: "Niklas Bärmen [F2]", number: 8, discordName: null, eaName: "Garrovin", teamId: null },
    { id: 2, name: "Louis Senna [F2]", number: 13, discordName: null, eaName: "soulix013", teamId: null },
  ];
  assert.equal(matchScreenshotDriver("Garrovin", drivers)?.id, 1);
  assert.equal(matchScreenshotDriver("SOULIX013", drivers)?.id, 2);
});

test("Teamschmiede: the team on the screenshot wins over the driver's own team", () => {
  const draft = buildScreenshotDraft({ session: ResultSession.Race, rows: [row({ team: "Williams", time: "45:00.000" }), row({ position: "2", driver: "Lando Norris", team: "", gap: "+1.000" })], drivers, teams });
  assert.equal(draft.rows[0].representedTeamId, 12);
  assert.ok(draft.warnings.some((warning) => warning.includes("Max Verstappen fährt laut Bild für Williams (in der App: Red Bull Racing)")));
  // No team readable → the driver's own team.
  assert.equal(draft.rows[1].representedTeamId, 11);
});

test("same team on the screenshot gives no Teamschmiede hint", () => {
  const draft = buildScreenshotDraft({ session: ResultSession.Race, rows: [row({ team: "Red Bull Racing", time: "45:00.000" })], drivers, teams });
  assert.equal(draft.rows[0].representedTeamId, 10);
  assert.ok(!draft.warnings.some((warning) => warning.includes("fährt laut Bild")));
});
