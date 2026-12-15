import assert from "node:assert/strict";
import test from "node:test";
import {
  archiveDriverKey,
  archiveLeagueCode,
  archiveSeasonName,
  emptyArchiveRow,
  parseArchivePosition,
  parseArchiveTable,
  validateArchiveRows,
} from "./rows";

const row = (overrides: Parameters<typeof emptyArchiveRow>[0] = {}) =>
  emptyArchiveRow({ season: "Saison 3", league: "F1", round: "1", race: "Bahrain", position: "1", driver: "Max Muster", ...overrides });

test("names, leagues and seasons are normalised so spellings do not split a driver or season", () => {
  assert.equal(archiveDriverKey("  Jöhn   DOE "), "john doe");
  assert.equal(archiveLeagueCode("FRL-F2"), "F2");
  assert.equal(archiveLeagueCode("f 3"), "F3");
  assert.equal(archiveSeasonName("3"), "Saison 3");
  assert.equal(archiveSeasonName("s7"), "Saison 7");
  assert.equal(archiveSeasonName("Saison 4"), "Saison 4");
});

test("positions accept numbers and the usual retirement words", () => {
  assert.deepEqual(parseArchivePosition("P3"), { position: 3, status: "FIN" });
  assert.deepEqual(parseArchivePosition("12."), { position: 12, status: "FIN" });
  assert.deepEqual(parseArchivePosition("Ausfall"), { position: null, status: "DNF" });
  assert.deepEqual(parseArchivePosition("dsq"), { position: null, status: "DSQ" });
  assert.equal(parseArchivePosition("0"), null);
  assert.equal(parseArchivePosition("abc"), null);
});

test("rows are grouped into races with standard points when none are given", () => {
  const { races, errors, rowCount } = validateArchiveRows([
    row({ position: "2", driver: "Anna" }),
    row(),
    row({ position: "DNF", driver: "Ben", points: "" }),
    row({ round: "2", race: "Imola", position: "1", driver: "Anna", points: "26" }),
    emptyArchiveRow(),
  ]);
  assert.deepEqual(errors, []);
  assert.equal(rowCount, 4);
  assert.equal(races.length, 2);
  assert.deepEqual(races[0].results.map((result) => [result.driverName, result.position, result.points]), [
    ["Max Muster", 1, 25],
    ["Anna", 2, 18],
    ["Ben", null, 0],
  ]);
  assert.equal(races[1].results[0].points, 26);
  assert.equal(races[1].results[0].pointsCalculated, false);
});

test("duplicates and missing values are reported with their row number", () => {
  const { errors } = validateArchiveRows([
    row(),
    row({ driver: "max  muster", position: "2" }),
    row({ driver: "Other", position: "1" }),
    row({ round: "x", driver: "" }),
  ]);
  assert.equal(errors.length, 3);
  assert.match(errors[0].message, /doppelt/);
  assert.equal(errors[0].row, 2);
  assert.match(errors[1].message, /Platz 1/);
  assert.match(errors[2].message, /Runde muss eine Zahl sein · Fahrer fehlt/);
});

test("only one pole and one fastest lap per race", () => {
  const { errors } = validateArchiveRows([row({ pole: true }), row({ driver: "B", position: "2", pole: true })]);
  assert.match(errors[0].message, /mehr als eine Pole/);
});

test("pasted spreadsheet tables (tabs) and CSV (semicolon) are read via the header", () => {
  const tabs = parseArchiveTable("Runde\tRennen\tPlatz\tFahrer\tTeam\tSR\n1\tBahrain\t1\tMax\tFerrari\tx\n1\tBahrain\t2\tAnna\tMcLaren\t", { season: "Saison 2", league: "F3" });
  assert.equal(tabs.error, null);
  assert.equal(tabs.rows.length, 2);
  assert.equal(tabs.rows[0].season, "Saison 2");
  assert.equal(tabs.rows[0].fastestLap, true);
  assert.equal(tabs.rows[1].team, "McLaren");

  const csv = parseArchiveTable("Saison;Liga;Runde;Platz;Fahrer;Punkte\nSaison 1;F2;3;1;Max;25,5");
  assert.equal(csv.rows[0].league, "F2");
  assert.equal(csv.rows[0].points, "25,5");
  assert.equal(validateArchiveRows(csv.rows).races[0].results[0].points, 25.5);

  assert.match(parseArchiveTable("Runde;Team\n1;Ferrari").error ?? "", /Platz/);
});

test("app driver names match the archive without league and role tags", async () => {
  const { archiveDriverKeyWithoutTags } = await import("./rows");
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco F2"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("[F2] Alessio Losacco"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco | FRL-F3 Reserve"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco (F1/F2)"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco - F4"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco-F2"), "alessio losacco");
  assert.equal(archiveDriverKeyWithoutTags("Jannik Fränzel F5 Ersatzfahrer"), "jannik franzel");
  assert.equal(archiveDriverKeyWithoutTags("Hope Priime F3 TC"), "hope priime");
  assert.equal(archiveDriverKeyWithoutTags("Max Goozle [F4/CoTC]"), "max goozle");
  assert.equal(archiveDriverKeyWithoutTags("Nicolas Kuli F3/TC"), "nicolas kuli");
  assert.equal(archiveDriverKeyWithoutTags("Bakery Jatta F4 Co-TC"), "bakery jatta");
  // Nothing to remove, or only tags: no extra key.
  assert.equal(archiveDriverKeyWithoutTags("Alessio Losacco"), null);
  assert.equal(archiveDriverKeyWithoutTags("F2"), null);
  // Real names that only look similar stay untouched.
  assert.equal(archiveDriverKeyWithoutTags("Finn Finnbo"), null);
  assert.equal(archiveDriverKeyWithoutTags("Fabio Costa"), null);
});

test("archive dates: ISO and German formats, optional column", async () => {
  const { parseArchiveDate, parseArchiveTable, validateArchiveRows } = await import("./rows");
  assert.equal(parseArchiveDate("2026-10-07"), "2026-10-07");
  assert.equal(parseArchiveDate("07.10.2026"), "2026-10-07");
  assert.equal(parseArchiveDate("7.3.25"), "2025-03-07");
  assert.equal(parseArchiveDate("31.02.2025"), null);
  assert.equal(parseArchiveDate(""), null);
  const { rows } = parseArchiveTable("Saison;Liga;Runde;Rennen;Datum;Platz;Fahrer;Punkte\nSaison 7;F1;1;Australien;07.10.2026;1;A;30\nSaison 7;F1;1;Australien;07.10.2026;2;B;24");
  const { races, errors } = validateArchiveRows(rows);
  assert.equal(errors.length, 0);
  assert.equal(races[0].date, "2026-10-07");
  const bad = validateArchiveRows(parseArchiveTable("Saison;Liga;Runde;Datum;Platz;Fahrer\nSaison 7;F1;1;gestern;1;A").rows);
  assert.equal(bad.errors.length, 1);
});

test("display names drop league and role tags but keep the spelling", async () => {
  const { displayDriverName } = await import("./rows");
  assert.equal(displayDriverName("Lennart von Hof F1"), "Lennart von Hof");
  assert.equal(displayDriverName("Jonas Black F1 TC"), "Jonas Black");
  assert.equal(displayDriverName("[F2] Alessio Losacco"), "Alessio Losacco");
  assert.equal(displayDriverName("Amil Savić F6 CoTC"), "Amil Savić");
  assert.equal(displayDriverName("Steffen Tigges | F2 Reserve"), "Steffen Tigges");
  assert.equal(displayDriverName("Max Verstappen"), "Max Verstappen");
  assert.equal(displayDriverName("F1"), "F1");
});
