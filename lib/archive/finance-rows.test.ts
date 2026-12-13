import assert from "node:assert/strict";
import { test } from "node:test";
import { financeArchiveKind, financeArchiveTeam, parseEuro, parseFinanceArchiveTable } from "./finance-rows";

test("parseEuro liest die Schreibweisen aus Discord", () => {
  assert.equal(parseEuro("182.348.000€"), "182348000");
  assert.equal(parseEuro("-30,165,000 €"), "-30165000");
  assert.equal(parseEuro("+2.259.000"), "2259000");
  assert.equal(parseEuro("- 500.000€"), "-500000");
  assert.equal(parseEuro("1,5 Mio"), "1500000");
  assert.equal(parseEuro("25 Mio."), "25000000");
  assert.equal(parseEuro("0"), "0");
  assert.equal(parseEuro("9.927.200€"), "9927200");
  assert.equal(parseEuro("97,830,173€"), "97830173");
  assert.equal(parseEuro(""), null);
  assert.equal(parseEuro("viel"), null);
});

test("Teams und Arten werden vereinheitlicht", () => {
  assert.equal(financeArchiveTeam("@McLaren Xiaomi F1 Team"), "McLaren");
  assert.equal(financeArchiveTeam("Nintendo Red Bull Racing"), "Red Bull Racing");
  assert.equal(financeArchiveTeam("LEGO Racing Bulls"), "Racing Bulls");
  assert.equal(financeArchiveTeam("VCARB"), "Racing Bulls");
  assert.equal(financeArchiveTeam("Scuderia Ferrari Emirates"), "Ferrari");
  assert.equal(financeArchiveTeam("Kick Sauber"), "Audi");
  assert.equal(financeArchiveKind("Gewinn/Verlust"), "BILANZ");
  assert.equal(financeArchiveKind("Hauptsponsor"), "HAUPTSPONSOR");
  assert.equal(financeArchiveKind("quatsch"), null);
});

test("Tabelle wird gelesen und Fehler werden je Zeile gemeldet", () => {
  const { records, errors, seasons } = parseFinanceArchiveTable(
    [
      "Saison;Art;Datum;Team;Liga;Fahrer;Titel;Betrag;Details",
      "7;Kontostand;03.11.2026;McLaren;;;nach Singapur;182.348.000€;",
      "7;Gewinn/Verlust;2026-11-03;Mercedes;F6;;Singapur;-13.312.000€;",
      "7;Hauptsponsor;;Ferrari;;;Emirates;125 Mio;Top 2 TCWM",
      "7;Marktwert;;;F1;Mo Lunar;;20 Mio;",
      "6;Kontostand;;McLaren;;;Ende;;",
      "x;Kontostand;;McLaren;;;Ende;1;",
    ].join("\n"),
  );
  assert.equal(records.length, 4);
  assert.deepEqual(seasons, [7]);
  assert.equal(records[0].date, "2026-11-03");
  assert.equal(records[0].amount, "182348000");
  assert.equal(records[1].league, "F6");
  assert.equal(records[2].kind, "HAUPTSPONSOR");
  assert.equal(records[2].detail, "Top 2 TCWM");
  assert.equal(records[3].driver, "Mo Lunar");
  assert.deepEqual(errors.map((error) => error.row), [6, 7]);
});
